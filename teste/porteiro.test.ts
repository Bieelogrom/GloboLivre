import assert from 'node:assert/strict';
import test from 'node:test';
import { ipLocal } from '../electron/enderecos.ts';
import { mesmoServidor, Porteiro, Resolvedor, servidores, VALIDADE } from '../electron/porteiro.ts';

const DNS: Record<string, string[]> = {
  'publico.teste': ['93.184.216.34'], 'outro.teste': ['2606:2800:220:1::1'], 'interno.teste': ['192.168.0.7'],
  'seis.teste': ['fd00::7'], 'mapeado.teste': ['::ffff:10.0.0.1'], 'misto.teste': ['8.8.8.8', '127.0.0.1'], 'bloqueado.teste': ['0.0.0.0'],
};
const ips = async (n: string) => { if (DNS[n]) return DNS[n]; if (/^[\d.]+$|:/.test(n)) return [n]; throw new Error('sem DNS'); };

function montar(resposta = false, lembrados: string[] = [], { dns = ips, proxy = false, prazos = { total: 200, cedo: 30, novas: [10, 20] } } = {}) {
  const perguntas: [string, string | null][] = [], guardados: string[] = [], avisos: string[][] = [];
  const porteiro = new Porteiro(new Resolvedor(dns, Date.now, prazos), {
    lembrado: async (_c, n) => lembrados.includes(n), lembrar: async (_c, n) => { guardados.push(n); },
    perguntar: async (d, de) => { perguntas.push([d, de]); return resposta; },
    temProxy: async () => proxy, avisar: (b) => avisos.push(b),
  }, 300);
  let id = 0;
  /** Um pedido, com os redirecionamentos na ordem: devolve se cada salto pode seguir. */
  const pedir = async (...urls: string[]) => { const i = ++id, r: boolean[] = []; for (const u of urls) r.push(await porteiro.conferir(i, u)); porteiro.terminou(i); return r; };
  return { porteiro, pedir, perguntas, guardados, avisos };
}
const nada = async (u: string[]) => u;
const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

test('IP local em IPv4, IPv6 e IPv4 dentro de IPv6', () => {
  for (const ip of ['127.0.0.1', '192.168.1.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1%12', '[::1]',
    '::ffff:192.168.0.1', '::ffff:c0a8:1', '[::ffff:7f00:1]', '64:ff9b::c0a8:1', '2002:c0a8:1::1', '2002:7f00:1::'])
    assert.equal(ipLocal(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:2800:220:1::1', '64:ff9b::808:808', '2002:808:808::1', 'exemplo.org', 'nas'])
    assert.equal(ipLocal(ip), false, ip);
});

test('servidores de um modelo de mapa, sempre com a porta', () => {
  assert.deepEqual(servidores('https://{s}.Exemplo.org/{z}/{x}/{y}.png'), ['a.exemplo.org:443', 'b.exemplo.org:443', 'c.exemplo.org:443']);
  assert.deepEqual(servidores('http://interno.teste:8/%7Bz%7D'), ['interno.teste:8']);
  assert.deepEqual(servidores('http://[::1]/a'), ['[::1]:80']);
  assert.deepEqual(servidores('nada'), []);
  assert.equal(mesmoServidor('http://a.org/1', 'https://a.org/1'), true);
  for (const [a, b] of [['https://a.org/', 'http://a.org/'], ['http://a.org:8080/', 'http://a.org/'], ['http://a.org/', 'https://a.org:8443/']])
    assert.equal(mesmoServidor(a, b), false, `${a} ${b}`);
});

test('redirecionamento ou nome público para a rede local é barrado; o direto digitado passa', async () => {
  const { porteiro, pedir } = montar();
  await porteiro.abrir('a', ['https://publico.teste/{z}'], [], nada);
  assert.deepEqual(await pedir('https://publico.teste/1', 'https://outro.teste/1'), [true, true]);
  for (const destino of ['http://192.168.0.1/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://[64:ff9b::a00:1]/', 'http://localhost/',
    'http://nas/', 'http://interno.teste/', 'http://seis.teste/', 'http://mapeado.teste/', 'http://misto.teste/', 'http://bloqueado.teste/'])
    assert.deepEqual(await pedir('https://publico.teste/1', destino), [true, false], destino);
  assert.deepEqual(await pedir('http://interno.teste/1'), [false]);
  assert.deepEqual(await pedir('http://192.168.0.1/1', 'http://192.168.0.1/2'), [true, true]); // mesmo servidor e porta
  assert.deepEqual(await pedir('http://192.168.0.1:8080/1', 'http://192.168.0.1/2'), [true, false]); // outra porta
  assert.deepEqual(await pedir('http://192.168.0.1/1', 'http://192.168.0.2/2'), [true, false]);
  assert.deepEqual(porteiro.barradas(), ['https://publico.teste/{z}']);
});

/** Um DNS que só responde quando mandam. */
function preso() {
  const soltar: ((ips: string[]) => void)[] = [];
  return { dns: () => new Promise<string[]>((ok) => { soltar.push(ok); }), responder: (ips: string[]) => soltar.splice(0).forEach((f) => f(ips)) };
}

test('DNS lento segura o pedido; só depois do prazo barra, sem guardar a resposta', async () => {
  const { dns, responder } = preso();
  const m = montar(false, [], { dns });
  await m.porteiro.abrir('a', [], [], nada);
  let saiu: boolean[] | null = null;
  const pedido = m.pedir('http://lento.teste/1').then((r) => (saiu = r));
  await pausa(80); // além do ponto em que se olha o proxy
  assert.equal(saiu, null);
  responder(['93.184.216.34']);
  assert.deepEqual(await pedido, [true]);

  assert.deepEqual(await m.pedir('http://mudo.teste/1'), [false]); // passou do prazo total
  assert.equal(m.porteiro.barradas().length, 0);
  const depois = m.pedir('http://mudo.teste/1');
  await pausa(20);
  responder(['93.184.216.34']);
  assert.deepEqual(await depois, [true]);
});

test('DNS que falha e volta não derruba o mapa; que não volta, barra, a não ser com proxy', async () => {
  let faltam = 2;
  const volta = async () => { if (faltam-- > 0) throw new Error('rede mudou'); return ['93.184.216.34']; };
  const m = montar(false, [], { dns: volta });
  assert.deepEqual(await m.pedir('https://publico.teste/1'), [true]);

  let consultas = 0;
  const nunca = montar(false, [], { dns: async () => { consultas++; throw new Error('sem rede'); } });
  assert.deepEqual(await nunca.pedir('https://publico.teste/1'), [false]);
  assert.equal(consultas, 3); // a primeira e as duas novas tentativas
  assert.deepEqual(await nunca.pedir('https://publico.teste/1'), [false]);
  assert.equal(consultas, 6); // nada ficou guardado

  const longo = { total: 2000, cedo: 30, novas: [2000] };
  for (const dns of [preso().dns, async (): Promise<string[]> => { throw new Error('sem DNS'); }]) {
    const comProxy = montar(false, [], { dns, proxy: true, prazos: longo });
    const antes = Date.now();
    assert.deepEqual(await comProxy.pedir('http://qualquer.teste/1'), [true]);
    assert.equal(await comProxy.porteiro.conferirDownload('http://outra.teste/a.kml', null), true);
    assert.ok(Date.now() - antes < 1000, 'com proxy não se espera o prazo');
    comProxy.porteiro.fechar(); // solta o que o teste deixou pendente
  }
});

test('trocar ou fechar o projeto solta os pedidos segurados', async () => {
  const m = montar(false, [], { dns: preso().dns, prazos: { total: 500, cedo: 30, novas: [] } });
  for (const soltar of [() => m.porteiro.fechar(), () => m.porteiro.abrir('b', [], [], nada)]) {
    await m.porteiro.abrir('a', [], [], nada);
    const antes = Date.now();
    const pedidos = [m.pedir('http://mudo.teste/1'), m.porteiro.conferirDownload('http://mudo.teste/a.kml', null)];
    await pausa(10);
    await soltar();
    assert.deepEqual(await Promise.all(pedidos), [[false], false]);
    assert.ok(Date.now() - antes < 300);
  }
});

test('um servidor esperando o DNS não segura o pedido de outro', async () => {
  const lento = preso();
  const m = montar(false, [], { dns: (n?: string) => (n === 'mudo.teste' ? lento.dns() : ips(n!)) });
  let saiu = false;
  const segurado = m.pedir('http://mudo.teste/1').then(() => (saiu = true));
  assert.deepEqual(await m.pedir('https://publico.teste/1'), [true]);
  assert.equal(saiu, false);
  await segurado;
});

test('o mesmo servidor só dispensa a consulta quando já era local e aceito', async () => {
  let ip = '93.184.216.34', agora = 0;
  const perguntas: string[] = [];
  const porteiro = new Porteiro(new Resolvedor(async () => [ip], () => agora), {
    lembrado: async () => false, lembrar: async () => {}, temProxy: async () => false,
    perguntar: async (d) => { perguntas.push(d); return false; },
  }, 0);
  await porteiro.abrir('a', [], [], nada);
  assert.equal(await porteiro.conferir(1, 'http://muda.teste/1'), true);
  assert.equal(await porteiro.conferirDownload('http://muda.teste/a.kml', null), true);
  ip = '10.0.0.1'; agora = VALIDADE + 1; // o nome mudou de destino entre um salto e o outro
  assert.equal(await porteiro.conferir(1, 'http://muda.teste/2'), false);
  assert.equal(await porteiro.conferirDownload('http://muda.teste/b.kml', 'http://muda.teste/a.kml'), false);
  assert.deepEqual(perguntas, ['muda.teste:80']);
});

test('dado ligado digitado na sessão: depois da gravação, vale como o do arquivo', async () => {
  let ip = '93.184.216.34', agora = 0;
  const perguntas: string[] = [];
  const porteiro = new Porteiro(new Resolvedor(async () => [ip], () => agora), {
    lembrado: async () => false, lembrar: async () => {}, temProxy: async () => false,
    perguntar: async (d) => { perguntas.push(d); return false; },
  }, 0);
  await porteiro.abrir('a', [], [], nada);
  const publico = 'http://muda.teste/a.kml', interno = 'http://casa.teste/a.kml';
  assert.equal(await porteiro.conferirDownload(publico, null), true);
  await porteiro.salvou('a', [publico], []);
  ip = '10.0.0.1'; agora = VALIDADE + 1;
  assert.equal(await porteiro.conferirDownload(publico, null), false);
  assert.deepEqual(perguntas, ['muda.teste:80']);
  // Local desde que foi digitado: a gravação permite, e as atualizações seguem sem pergunta.
  assert.equal(await porteiro.conferirDownload(interno, null), true);
  assert.deepEqual(await porteiro.salvou('a', [publico, interno], []), [interno]);
  assert.equal(await porteiro.conferirDownload(interno, null), true);
  assert.equal(perguntas.length, 1);
});

test('sem projeto aberto, o download não vai à rede local', async () => {
  const m = montar(true);
  for (const u of ['http://192.168.0.1/a.kml', 'http://localhost/a.kml', 'http://[64:ff9b::a00:1]/a.kml', 'http://interno.teste/a.kml'])
    assert.equal(await m.porteiro.conferirDownload(u, null), false, u);
  assert.equal(await m.porteiro.conferirDownload('http://192.168.0.1/b.kml', 'http://192.168.0.1/a.kml'), false);
  assert.equal(await m.porteiro.conferirDownload('https://publico.teste/a.kml', null), true);
  await m.porteiro.abrir('a', [], [], nada);
  assert.equal(await m.porteiro.conferirDownload('http://192.168.0.1/a.kml', null), true); // o que acabou de ser digitado
  assert.equal(await m.porteiro.conferirDownload('http://interno.teste/a.kml', null), true);
  assert.equal(m.perguntas.length, 0);
});

test('sem projeto aberto, barra sem perguntar', async () => {
  const { pedir, perguntas } = montar(true);
  assert.deepEqual(await pedir('https://publico.teste/1', 'http://192.168.0.1/'), [true, false]);
  assert.equal(perguntas.length, 0);
});

test('pergunta uma vez por servidor e porta, guarda o sim e limita o número de perguntas', async () => {
  const sim = montar(true);
  await sim.porteiro.abrir('a', [], [], nada);
  const juntos = await Promise.all([1, 2, 3].map(() => sim.pedir('https://publico.teste/1', 'http://192.168.0.1/')));
  assert.deepEqual(juntos, [[true, true], [true, true], [true, true]]);
  assert.deepEqual(sim.perguntas, [['192.168.0.1:80', 'publico.teste']]);
  assert.deepEqual(sim.guardados, ['192.168.0.1:80']);
  await sim.pedir('https://publico.teste/1', 'http://192.168.0.1:8080/');
  assert.equal(sim.perguntas.length, 2); // a permissão de uma porta não vale para outra

  const nao = montar(false);
  await nao.porteiro.abrir('a', [], [], nada);
  for (let i = 0; i < 6; i++) assert.deepEqual(await nao.pedir('https://publico.teste/1', `http://10.0.0.${i % 5}/`), [true, false]);
  assert.equal(nao.perguntas.length, 3);

  const antes = montar(false, ['192.168.0.1:80']);
  await antes.porteiro.abrir('a', [], [], nada);
  assert.deepEqual(await antes.pedir('https://publico.teste/1', 'http://192.168.0.1/'), [true, true]);
  assert.equal(antes.perguntas.length, 0);
});

test('"Bloquear" não é desfeito pela gravação, nem a de outro projeto vale', async () => {
  const { porteiro, pedir } = montar(false);
  await porteiro.abrir('a', [], [], nada);
  assert.deepEqual(await pedir('https://publico.teste/1', 'http://interno.teste/'), [true, false]);
  assert.deepEqual(await porteiro.salvou('a', ['http://interno.teste/{z}'], []), []);
  assert.deepEqual(await pedir('http://interno.teste/1'), [false]);
  assert.deepEqual(porteiro.barradas(), ['http://interno.teste/{z}']);
  assert.deepEqual(await porteiro.salvou('b', ['http://seis.teste/{z}'], []), []);
  assert.deepEqual(await pedir('https://publico.teste/1', 'http://seis.teste/'), [true, false]);
});

test('endereço do arquivo com nome que aponta para a rede local fica retido até a pessoa permitir', async () => {
  const { porteiro, pedir, perguntas } = montar(true);
  const urls = ['http://interno.teste/{z}', 'https://publico.teste/{z}', 'http://192.168.0.1/{z}'];
  assert.deepEqual(await porteiro.abrir('a', urls, [urls[2]], nada), [urls[2], urls[0]]);
  assert.deepEqual(await pedir('http://interno.teste/1'), [false]);
  assert.deepEqual(await pedir('https://publico.teste/1', 'http://192.168.0.1/'), [true, false]);
  assert.equal(perguntas.length, 0); // já respondeu "abrir sem acessar"
  assert.deepEqual(await porteiro.salvou('a', urls, [urls[2]]), []); // o que veio no arquivo não passa a ser digitado
  assert.deepEqual(await pedir('http://interno.teste/1'), [false]);
  porteiro.permitirRetidos();
  assert.deepEqual(porteiro.barradas(), []);
  assert.deepEqual(await pedir('http://interno.teste/1'), [true]);
  assert.deepEqual(await pedir('https://publico.teste/1', 'http://192.168.0.1/'), [true, true]);
});

test('o que foi permitido antes, ou digitado agora, passa sem pergunta', async () => {
  const antes = montar();
  assert.deepEqual(await antes.porteiro.abrir('a', ['http://interno.teste/{z}'], [], async () => []), []);
  assert.deepEqual(await antes.pedir('http://interno.teste/1'), [true]);

  const agora = montar();
  await agora.porteiro.abrir('a', [], [], nada);
  const pedido = agora.pedir('http://interno.teste/1'); // o mapa é pedido antes de o projeto ser gravado
  await pausa(50);
  assert.deepEqual(await agora.porteiro.salvou('a', ['http://interno.teste/{z}'], []), ['http://interno.teste/{z}']);
  assert.deepEqual(await pedido, [true]);
  assert.equal(agora.perguntas.length, 0);
});

test('downloads: confere o primeiro endereço e cada salto', async () => {
  const { porteiro, perguntas } = montar(false);
  const baixar = (u: string, anterior: string | null = null) => porteiro.conferirDownload(u, anterior);
  await porteiro.abrir('a', ['http://publico.teste/a.kml'], [], nada);
  assert.equal(await baixar('http://publico.teste/a.kml'), true);
  assert.equal(await baixar('http://interno.teste/a.kml'), true); // digitado agora
  assert.equal(await baixar('http://192.168.0.1/a.kml'), true);
  for (const anterior of ['arquivo:', 'http://publico.teste/a.kml'])
    assert.equal(await baixar('http://interno.teste/a.kml', anterior), false, anterior);
  assert.equal(await baixar('http://interno.teste/b.kml', 'http://interno.teste/a.kml'), true);
  assert.equal(await baixar('http://interno.teste:81/b.kml', 'http://interno.teste/a.kml'), false);
  assert.equal(await baixar('http://sem-resposta.teste/a.kml'), 'sem-resposta');
  assert.equal(perguntas.length, 0);

  // Veio no arquivo com um nome que só depois passou a apontar para a rede local.
  let ip = '93.184.216.34', agora = 0;
  const tarde = new Porteiro(new Resolvedor(async () => [ip], () => agora), {
    lembrado: async () => false, lembrar: async () => {}, temProxy: async () => false,
    perguntar: async (d) => { perguntas.push([d, null]); return false; },
  }, 0);
  await tarde.abrir('a', ['http://muda.teste/a.kml'], [], nada);
  ip = '10.0.0.1'; agora = VALIDADE + 1;
  assert.equal(await tarde.conferirDownload('http://muda.teste/a.kml', null), false);
  assert.deepEqual(perguntas, [['muda.teste:80', null]]);
});

test('a conferência de um nome vale por pouco tempo', async () => {
  let consultas = 0, agora = 0, resposta = ['8.8.8.8'];
  const r = new Resolvedor(async () => { consultas++; return resposta; }, () => agora);
  assert.equal(await r.alcance('x.teste'), 'publico');
  resposta = ['10.0.0.1'];
  assert.equal(await r.alcance('x.teste'), 'publico');
  agora = VALIDADE + 1;
  assert.equal(await r.alcance('x.teste'), 'local');
  assert.equal(consultas, 2);
});

test('dado ligado com DNS lento nas gravações conta como visto no primeiro download público', async () => {
  let ip = '93.184.216.34', agora = 0, lento = false;
  const perguntas: string[] = [];
  const porteiro = new Porteiro(new Resolvedor(async () => {
    if (lento) await pausa(60); // mais que o prazo curto da gravação, menos que o do pedido
    return [ip];
  }, () => agora, { total: 500, cedo: 20, novas: [] }), {
    lembrado: async () => false, lembrar: async () => {}, temProxy: async () => false,
    perguntar: async (d) => { perguntas.push(d); return false; },
  }, 0);
  await porteiro.abrir('a', [], [], nada);
  const url = 'http://muda.teste/a.kml';
  lento = true;
  const primeiro = porteiro.conferirDownload(url, null);
  assert.deepEqual(await porteiro.salvou('a', [url], []), []); // a gravação não espera o DNS
  assert.equal(await primeiro, true);

  ip = '10.0.0.1'; agora = VALIDADE + 1; lento = false; // o nome passa a apontar para a rede local
  assert.equal(await porteiro.conferirDownload(url, null), false);
  assert.deepEqual(await porteiro.salvou('a', [url], []), []);
  assert.equal(await porteiro.conferirDownload(url, null), false);
  assert.deepEqual(perguntas, ['muda.teste:80']); // uma vez
  assert.deepEqual(porteiro.barradas(), [url]);

  // Local desde que foi digitado, mesmo com DNS lento: continua sem pergunta.
  lento = true;
  const interno = 'http://casa.teste/a.kml';
  const digitado = porteiro.conferirDownload(interno, null);
  await porteiro.salvou('a', [url, interno], []);
  assert.equal(await digitado, true);
  lento = false;
  assert.deepEqual(await porteiro.salvou('a', [url, interno], []), [interno]);
  assert.equal(await porteiro.conferirDownload(interno, null), true);
  assert.equal(perguntas.length, 1);
});
