import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BASE, Catalogo, consultarPelaRede, DoCatalogo, MAX_PAGINAS, MAX_RESPOSTA } from '../electron/catalogo.ts';
import { Porteiro, Resolvedor } from '../electron/porteiro.ts';
import { lerFavoritos } from '../src/comum/config.ts';
import { temSegredo } from '../src/comum/enderecos.ts';
import { concluirWms, umWmsPorVez, DOMINIOS_VETADOS, lerDetalhe, lerLista, recusaDeEndereco } from '../src/comum/catalogo.ts';
import { erroUrlMapa, lerProjeto } from '../src/comum/projeto.ts';
import { lerCapacidades } from '../src/comum/wms.ts';

const gravada = (id: number) => JSON.parse(readFileSync(`teste/amostras/qms/mapa-${id}.json`, 'utf8'));
const tms = (extra: Record<string, unknown> = {}) => ({ id: 1, type: 'tms', name: 'Mapa', epsg: 3857, url: 'https://t.exemplo.org/{z}/{x}/{y}.png', ...extra });

test('amostras fictícias: TMS com fonte e licença, pronto para o projeto', () => {
  const d = lerDetalhe(gravada(101));
  assert.equal(d.licenca, 'Licença Exemplo 1.0');
  assert.match(d.licencaUrl, /^https:\/\/licencas\.example\.org/);
  assert.match(d.fonte, /Cartografia Exemplo/);
  assert.equal(d.situacao, 'funciona');
  assert.equal(d.motivo, '');
  assert.equal(d.mapa!.nivelMax, 13);
  assert.equal(erroUrlMapa(d.mapa!.url), null);
  const p = lerProjeto({ formato: 'globolivre-projeto', versao: 2, mapas: [d.mapa] });
  assert.equal(p.mapas[0].url, d.mapa!.url);
  assert.equal(p.mapas[0].nome, d.mapa!.nome);
  assert.equal(p.mapas[0].credito, d.mapa!.credito);
  assert.match(lerDetalhe(gravada(102)).mapa!.url, /\{-y\}/);
  assert.ok(lerDetalhe(gravada(103)).mapa, 'endereço com outro dentro');
  assert.deepEqual(lerDetalhe(gravada(103)).area!.map(Math.round), [-10, 30, 5, 44]);
});

test('WMS: a lista do próprio serviço completa o mapa', () => {
  const bruto = lerDetalhe(gravada(104));
  assert.equal(bruto.mapa, null);
  assert.deepEqual(bruto.wms!.camadas, ['oficina:camada_ficticia']);
  const camada = (n: string) => `<Layer><Name>${n}</Name><Title>${n}</Title></Layer>`;
  const xml = (camadas: string[]) => `<WMS_Capabilities version="1.3.0"><Service><Title>S</Title></Service><Capability><Request><GetMap><Format>image/png</Format></GetMap></Request><Layer><CRS>EPSG:3857</CRS>${camadas.map(camada).join('')}</Layer></Capability></WMS_Capabilities>`;
  const concluir = (b: typeof bruto, camadas: string[]) => concluirWms(b, lerCapacidades(xml(camadas), b.wms!.url));
  const d = concluir(bruto, bruto.wms!.camadas);
  assert.equal(erroUrlMapa(d.mapa!.url), null);
  assert.match(d.mapa!.url, /request=GetMap&layers=oficina%3Acamada_ficticia/);
  assert.equal('wms' in d, false);
  const duas = concluir({ ...bruto, wms: { url: bruto.wms!.url, camadas: ['a', 'b'] } }, ['a', 'b']);
  assert.match(duas.mapa!.url, /&layers=a,b&styles=/);
  assert.match(concluir(bruto, ['outra']).motivo, /não oferece a camada/);
});

test('o que o programa não abre vem sem mapa e com o motivo', () => {
  const casos: [Record<string, unknown>, RegExp][] = [
    [{ type: 'wfs' }, /TMS .* WMS/], [{ epsg: 4326 }, /3857/], [{ epsg: null }, /3857/], [{ type: 'wms', epsg: 4326 }, /3857/],
    [{ url: '' }, /não informa o endereço/], [{ url: 'ftp://x.org/{z}/{x}/{y}' }, /http nem https/], [{ url: 'javascript:alert({z}{x}{y})' }, /http nem https/],
    [{ url: 'https://ana:senha@x.org/{z}/{x}/{y}' }, /usuário ou senha/],
    [{ url: 'https://x.org/{z}/{x}/{y}?apikey=abc123' }, /chave/], [{ url: 'https://x.org/{z}/{x}/{y}?token=abc' }, /chave/], [{ url: 'https://x.org/{z}/{x}/{y}?key=abc' }, /chave/],
    [{ url: 'http://192.168.0.1/{z}/{x}/{y}' }, /rede local/], [{ url: 'http://localhost:8080/{z}/{x}/{y}' }, /rede local/], [{ url: 'http://[::1]/{z}/{x}/{y}' }, /rede local/],
    [{ url: 'http://192.168.0.%7Bz%7D/{z}/{x}/{y}' }, /rede local/], [{ url: 'http://nas/{z}/{x}/{y}' }, /rede local/],
    [{ url: 'https://mt{s}.google.com/vt?x={x}&y={y}&z={z}' }, /fica de fora/], [{ url: 'https://ecn.t{s}.tiles.virtualearth.net/{z}/{x}/{y}' }, /fica de fora/],
    [{ url: 'https://core-sat.maps.yandex.net./{z}/{x}/{y}' }, /fica de fora/],
    [{ url: 'https://p.exemplo.org/{z}/{x}/{y}?url=https%3A%2F%2Fkh.google.com%2Fa' }, /fica de fora/],
    [{ url: 'https://x.org/{q}' }, /formato/], [{ url: 'https://x.org/{z}/{x}/{y}?d={date}' }, /formato/], [{ url: `https://x.org/{z}/{x}/{y}?a=${'a'.repeat(2000)}` }, /longo/],
    [{ type: 'wms', url: 'http://10.0.0.1/wms', layers: 'a' }, /rede local/], [{ type: 'wms', url: 'https://x.org/wms' }, /camada/],
  ];
  for (const [extra, motivo] of casos) {
    const d = lerDetalhe(tms(extra));
    assert.equal(d.mapa, null, JSON.stringify(extra));
    assert.equal(d.wms, undefined, JSON.stringify(extra));
    assert.match(d.motivo, motivo, JSON.stringify(extra));
  }
  for (const d of DOMINIOS_VETADOS) assert.match(recusaDeEndereco(`https://a.${d}/{z}/{x}/{y}`), /fica de fora/, d);
  assert.equal(recusaDeEndereco('https://notgoogle.com/{z}/{x}/{y}'), '');
  assert.match(lerDetalhe(tms({ url: 'https://{switch:a,b,c}.x.org/{z}/{x}/{y}' })).mapa!.url, /^https:\/\/a\.x\.org/);
  assert.match(lerDetalhe(tms({ y_origin_top: false })).mapa!.url, /\{-y\}/);
});

test('textos sem marcação, endereços de página conferidos e tamanhos limitados', () => {
  const d = lerDetalhe(tms({
    name: `<img src=x onerror=alert(1)>Nome\u202e\u0000 ${'n'.repeat(5000)}`, desc: '<script>x()</script> a &amp; b', copyright_text: '<a href="javascript:x">Fonte</a>',
    license_url: 'javascript:alert(1)', terms_of_use_url: 'http://192.168.0.1/termos', z_max: 999, extent: 'SRID=4326;POLYGON ((999 999, 1 1, 2 2))',
  }));
  assert.ok(d.nome.startsWith('Nome n') && d.nome.length === 120);
  assert.equal(d.descricao, 'x() a & b');
  assert.equal(d.fonte, 'Fonte');
  assert.deepEqual([d.licencaUrl, d.termosUrl, d.licenca, d.area], ['', '', '', null]);
  assert.equal(d.mapa!.nivelMax, 24);
  for (const v of [null, [], 'x', {}, { id: -1 }, { id: '1' }]) assert.throws(() => lerDetalhe(v), /não entende/);
  assert.throws(() => lerLista({ results: {} }), /não entende/);
  const lista = lerLista({ count: 'muitos', results: [...Array.from({ length: 100 }, (_, i) => ({ id: i + 1, type: 'x', cumulative_status: 'failed' })), null] });
  assert.equal(lista.itens.length, 20);
  assert.deepEqual([lista.total, lista.itens[0].tipo, lista.itens[0].situacao], [20, 'outro', 'com-problema']);
});

test('pedido: sem redirecionamento, com prazo e tamanho; falha com aviso claro', async () => {
  const opcoes: Record<string, unknown>[] = [];
  const com = (corpo: BodyInit, status = 200) => consultarPelaRede(async (_u, o) => { opcoes.push(o); return new Response(corpo, { status }); });
  const sinal = new AbortController().signal;
  assert.deepEqual(await com('{"a":1}')(BASE, sinal), { a: 1 });
  assert.deepEqual([opcoes[0].redirect, opcoes[0].credentials], ['error', 'omit']);
  await assert.rejects(com('<html>')(BASE, sinal), /não entende/);
  await assert.rejects(com('x'.repeat(MAX_RESPOSTA + 1))(BASE, sinal), /não entende/);
  await assert.rejects(com('', 500)(BASE, sinal), /erro 500/);
  await assert.rejects(com('', 404)(BASE, sinal), /não está mais/);
  await assert.rejects(consultarPelaRede(async () => { throw new TypeError('fetch failed'); })(BASE, sinal), /Confira a conexão/);
  const mudo = consultarPelaRede((_u, o) => new Promise<Response>((_ok, erro) => { o.signal.onabort = () => erro(o.signal.reason); }), 20);
  const vivo = setTimeout(() => {}, 1000);
  await assert.rejects(mudo(BASE, sinal), /demorou demais/);
  clearTimeout(vivo);
});

test('só consulta quando pedem, guarda na sessão e cancela a procura anterior', async () => {
  const pedidos: string[] = [];
  const soltar: (() => void)[] = [];
  const c = new Catalogo((url, sinal) => new Promise((ok, erro) => {
    pedidos.push(url);
    sinal.addEventListener('abort', () => erro(new Error('Procura cancelada.')));
    soltar.push(() => ok(url.includes('/geoservices/7/') ? tms({ id: 7 }) : { count: 0, results: [] }));
  }), async (url) => url.includes('t.exemplo.org'));
  assert.equal(pedidos.length, 0);
  const primeira = c.procurar('rel', 'todos', 1), segunda = c.procurar(' relevo & x=1 ', 'wms', 3);
  await assert.rejects(primeira, /cancelada/);
  soltar[1]();
  await segunda;
  assert.equal(pedidos[1], `${BASE}?format=json&search=relevo+%26+x%3D1&limit=20&offset=40&type=wms`);
  await c.procurar('relevo & x=1', 'wms', 3);
  assert.equal(pedidos.length, 2); // guardada
  const d = c.detalhar(7);
  soltar[2]();
  assert.match((await d).motivo, /rede local/); // o nome aponta para a rede local
  assert.equal(pedidos[2], `${BASE}7/?format=json`);
  for (const id of [0, 1.5, '7', '../x', null]) await assert.rejects(c.detalhar(id), /inválido/);
  assert.equal(pedidos.length, 3);
});

test('favorito do catálogo, depois de reabrir o programa, não conta como digitado', async () => {
  const doFavorito = 'https://mapas.exemplo.org/{z}/{x}/{y}.png', colado = 'https://meu.exemplo.org/{z}/{x}/{y}.png';
  const favorito = (url: string, extra: object) => ({ nome: 'M', tipo: 'tms', url, ...extra });
  const favoritos = lerFavoritos([favorito(doFavorito, { id: 7 }), favorito(colado, {})]);
  const doCatalogo = new DoCatalogo(); // execução nova: detalharMapa não foi chamado
  doCatalogo.favoritos(favoritos);
  assert.deepEqual(doCatalogo.digitaveis([doFavorito, colado]), [colado]);
  doCatalogo.favoritos([]); // retirado dos favoritos e posto no projeto em seguida
  assert.deepEqual(doCatalogo.digitaveis([doFavorito]), []);

  // O nome passa a apontar para a rede local: nada é permitido ao gravar, e reabrir o projeto pergunta.
  const porteiro = new Porteiro(new Resolvedor(async () => ['192.168.0.9']), {
    lembrado: async () => false, lembrar: async () => {}, temProxy: async () => false, perguntar: async () => false,
  }, 0);
  const permitidos = new Set<string>(), pendentes = async (u: string[]) => u.filter((x) => !permitidos.has(x));
  await porteiro.abrir('p', [], [], pendentes);
  for (const u of await porteiro.salvou('p', doCatalogo.digitaveis([doFavorito]), [])) permitidos.add(u);
  assert.deepEqual(await porteiro.abrir('p', [doFavorito], [], pendentes), [doFavorito]);
});

test('D-174: endereço longo é recusado antes das trocas, e a área grande não trava', () => {
  const inicio = Date.now();
  const d = lerDetalhe(tms({ url: 'https://x.org/' + '{switch:'.repeat(100_000), extent: `SRID=4326;POLYGON ((${'1'.repeat(99_000)}))`, boundary: `SRID=4326;${'1'.repeat(99_000)}` }));
  assert.match(d.motivo, /longo/);
  assert.equal(d.area, null);
  assert.ok(Date.now() - inicio < 1000, `levou ${Date.now() - inicio} ms`);
});

test('D-174: appid e tk são chave; serviços vetados a mais', () => {
  for (const q of ['appid=abc123', 'appId=abc123', 'APPID=abc123', 'app_id=abc123', 'tk=abc123']) {
    assert.equal(temSegredo(`https://x.org/{z}/{x}/{y}.png?${q}`), true, q);
    assert.match(lerDetalhe(tms({ url: `https://x.org/{z}/{x}/{y}.png?${q}` })).motivo, /chave/, q);
  }
  for (const q of ['tkk=1', 'appname=1', 'mapid=1']) assert.equal(temSegredo(`https://x.org/a?${q}`), false, q);
  for (const h of ['basemaps.arcgis.com', 'tiles.basemaps.arcgis.com', 'wayback.maptiles.arcgis.com', 'www.google.cn', 'mt1.google.cn'])
    assert.match(recusaDeEndereco(`https://${h}/{z}/{x}/{y}`), /fica de fora/, h);
  for (const h of ['arcgis.com', 'services.arcgis.com', 'tile.openstreetmap.org'])
    assert.equal(recusaDeEndereco(`https://${h}/{z}/{x}/{y}`), '', h);
});

test('D-174: mapa do catálogo bloqueado aparece nas barradas, sem ganhar permissão', async () => {
  const url = 'http://mapas.exemplo.org/{z}/{x}/{y}.png', avisos: string[][] = [];
  const porteiro = new Porteiro(new Resolvedor(async () => ['192.168.0.9']), {
    lembrado: async () => false, lembrar: async () => {}, temProxy: async () => false, perguntar: async () => false,
    avisar: (b) => avisos.push(b),
  }, 0);
  await porteiro.abrir('p', [], [], async (u) => u);
  assert.equal(await porteiro.conferir(1, 'http://mapas.exemplo.org/1/1/1.png'), false); // pedido antes da gravação
  const doCatalogo = new DoCatalogo();
  doCatalogo.anotar(url);
  assert.deepEqual(await porteiro.salvou('p', doCatalogo.digitaveis([url]), [], [url]), []);
  assert.deepEqual(porteiro.barradas(), [url]);
  assert.deepEqual(avisos.at(-1), [url]);
  assert.equal(await porteiro.conferir(2, 'http://mapas.exemplo.org/1/1/1.png'), false);
});

test('D-175: taxas e restrições do serviço chegam ao detalhe', () => {
  const bruto = lerDetalhe(gravada(104));
  assert.deepEqual([bruto.taxas, bruto.restricoes, lerDetalhe(gravada(101)).taxas], ['', '', '']);
  const camadas = [{ nome: bruto.wms!.camadas[0], credito: '', area: null }];
  const servico = { camadas, modelo: () => 'https://x.org/wms?bbox={bbox-epsg-3857}', taxas: '<b>Pago</b>', restricoes: 'Citar a fonte' };
  const d = concluirWms(bruto, servico);
  assert.deepEqual([d.taxas, d.restricoes], ['Pago', 'Citar a fonte']);
  assert.equal(concluirWms(bruto, { ...servico, camadas: [] }).restricoes, 'Citar a fonte');
});

test('D-175: um detalhe de WMS por vez; o anterior falha como cancelado', async () => {
  const bruto = lerDetalhe(gravada(104));
  const soltar: (() => void)[] = [];
  const servico = { camadas: [{ nome: bruto.wms!.camadas[0], credito: '', area: null }], modelo: () => 'https://x.org/wms?bbox={bbox-epsg-3857}', taxas: '', restricoes: '' };
  const detalhar = umWmsPorVez(async (id) => (id === 101 ? lerDetalhe(gravada(101)) : bruto), () => new Promise((ok) => soltar.push(() => ok(servico))), String);
  const primeiro = detalhar(104), segundo = detalhar(104);
  const falhou = assert.rejects(primeiro, /Procura cancelada/);
  await new Promise((ok) => setTimeout(ok, 10));
  assert.ok((await detalhar(101)).mapa); // um TMS não cancela nada
  soltar.forEach((f) => f());
  await falhou;
  assert.ok((await segundo).mapa);
  const erro = umWmsPorVez(async () => bruto, async () => { throw 'grande demais'; }, String);
  assert.equal((await erro(1)).motivo, 'grande demais');
});

/** Um catálogo de mentira, com `n` itens de cada tipo. `falhar` diz quais pedidos dão erro. */
function falso(n: { tms: number; wms: number }, falhar: (tipo: string, offset: number) => boolean = () => false) {
  const pedidos: string[] = [];
  let ativos = 0, maximo = 0;
  const c = new Catalogo(async (url) => {
    pedidos.push(url);
    maximo = Math.max(maximo, ++ativos);
    await new Promise((ok) => setTimeout(ok, 2));
    ativos--;
    const q = new URL(url).searchParams, tipo = q.get('type') as 'tms' | 'wms', de = Number(q.get('offset'));
    if (falhar(tipo, de)) throw new Error('Não foi possível consultar o catálogo de mapas. Confira a conexão.');
    const results = Array.from({ length: Math.max(0, Math.min(Number(q.get('limit')), n[tipo] - de)) }, (_, i) => ({ id: (tipo === 'wms' ? 100_000 : 0) + de + i + 1, type: tipo, name: `Mapa ${n[tipo] - de - i}` }));
    return { count: n[tipo], results };
  }, async () => false);
  return { c, pedidos, maximo: () => maximo };
}

test('lista completa: todas as páginas, dois pedidos por vez, em ordem e sem repetir, guardada', async () => {
  const { c, pedidos, maximo } = falso({ tms: 950, wms: 164 });
  assert.equal(pedidos.length, 0); // criar não consulta
  const [a, b] = await Promise.all([c.completo(), c.completo()]);
  assert.equal(a, b);
  assert.deepEqual([pedidos.length, maximo(), a.total, a.itens.length, a.incompleto], [6, 2, 1114, 1114, false]);
  assert.equal(pedidos[0], `${BASE}?format=json&type=tms&limit=200&offset=0`);
  assert.deepEqual(a.itens.slice(0, 3).map((i) => i.nome), ['Mapa 1', 'Mapa 1', 'Mapa 2']);
  assert.equal(a.itens.at(-1)!.nome, 'Mapa 950');
  assert.equal(await c.completo(), a);
  assert.equal(pedidos.length, 6);

  const repetido = new Catalogo(async (url) => ({ count: 1, results: [{ id: 5, type: new URL(url).searchParams.get('type'), name: 'A' }, { id: 5, type: 'tms', name: 'A' }, { id: 6, type: 'wfs', name: 'B' }] }), async () => false);
  assert.deepEqual((await repetido.completo()).itens.map((i) => i.id), [5]);
});

test('lista completa: parte que falha vem como incompleta, tudo que falha é erro, e nada disso fica guardado', async () => {
  let quebrado = true;
  const parcial = falso({ tms: 500, wms: 10 }, (tipo, de) => quebrado && tipo === 'tms' && de === 200);
  const a = await parcial.c.completo();
  assert.deepEqual([a.incompleto, a.total], [true, 310]);
  quebrado = false;
  const b = await parcial.c.completo();
  assert.deepEqual([b.incompleto, b.total], [false, 510]);
  assert.equal(parcial.pedidos.length, 8);

  const semWms = await falso({ tms: 3, wms: 3 }, (tipo) => tipo === 'wms').c.completo();
  assert.deepEqual([semWms.incompleto, semWms.total], [true, 3]);

  let fora = true;
  const nada = falso({ tms: 3, wms: 3 }, () => fora);
  await assert.rejects(nada.c.completo(), /Confira a conexão/);
  fora = false;
  assert.equal((await nada.c.completo()).total, 6);
});

test('lista completa: teto de páginas, e procurar não a cancela', async () => {
  const enorme = falso({ tms: 1_000_000, wms: 0 });
  const lista = enorme.c.completo();
  await enorme.c.procurar('x', 'tms', 1);
  const r = await lista;
  assert.equal(r.incompleto, true);
  assert.equal(r.total, MAX_PAGINAS * 200);
  assert.equal(enorme.pedidos.filter((u) => u.includes('limit=200')).length, MAX_PAGINAS + 1);
});

test('lista completa: prazo total; devolve o que veio, ou o aviso de demora', async () => {
  const pedidos: string[] = [];
  let presas = (_offset: number) => true;
  const c = new Catalogo(async (url) => {
    pedidos.push(url);
    const q = new URL(url).searchParams, de = Number(q.get('offset'));
    if (presas(de)) return new Promise(() => {}); // nem olha o cancelamento
    return { count: 1000, results: [{ id: de + 1, type: q.get('type'), name: 'A' }] };
  }, async () => false, 40);
  await assert.rejects(c.completo(), /demorou demais/);
  assert.equal(pedidos.length, 2); // vencido o prazo, nada mais é pedido
  presas = (de) => de > 0;
  const r = await c.completo();
  assert.deepEqual([r.incompleto, r.total], [true, 1]);
  assert.equal(pedidos.length, 6);
});

test('lista completa: sem itens e com total acima do teto, o erro tem mensagem', async () => {
  const c = new Catalogo(async () => ({ count: 1_000_000, results: [] }), async () => false);
  await assert.rejects(c.completo(), /não entende/);
});
