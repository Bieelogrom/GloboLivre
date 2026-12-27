import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { aplicar, verificar } from '../electron/atualizacao.ts';
import { CONFIG_PADRAO, lerConfig } from '../src/comum/config.ts';
import { lerDados } from '../src/comum/dados.ts';
import { Montagem } from '../src/comum/montagem.ts';
import { definirSeparador, lerAltura, metrosPorPixel, type Unidades } from '../src/comum/projeto.ts';
import { extrairFrases } from '../src/frases.ts';
import { medir } from '../src/comum/medidas.ts';
import { erroUrlMapa, formatarAltura, formatarArea, formatarCoordenadas, formatarDistancia, lerCoordenadas, lerGraus, lerProjeto, mesmaVista } from '../src/comum/projeto.ts';

const mapa = { id: 'a', nome: 'A', url: 'https://x.org/{z}/{x}/{y}.png', credito: '', nivelMax: 19, alfa: 1, visivel: true };
const base = { formato: 'globolivre-projeto', versao: 1, nome: 'P', mapas: [mapa], camera: {} };

test('recusa arquivos que não são projetos', () => {
  for (const v of [null, [], 'x', {}, { formato: 'outro', versao: 1 }]) assert.throws(() => lerProjeto(v), /não é um projeto/);
  assert.throws(() => lerProjeto({ ...base, versao: 3 }), /versão mais nova/);
  assert.throws(() => lerProjeto({ ...base, mapas: [{ ...mapa, url: 'file:///c/{z}/{x}/{y}' }] }), /Mapa 1/);
});
test('normaliza valores fora do limite e ids repetidos', () => {
  const p = lerProjeto({ ...base, unidades: 'nada', camera: { lat: 999, lon: NaN }, mapas: [{ ...mapa, alfa: 7 }, mapa] });
  assert.equal(p.unidades, 'metrico'); assert.equal(p.camera.lat, 90); assert.equal(p.camera.lon, -52);
  assert.equal(p.mapas[0].alfa, 1); assert.notEqual(p.mapas[0].id, p.mapas[1].id);
  assert.deepEqual(lerProjeto(JSON.parse(JSON.stringify(p))), p);
});
test('valida endereços de mapa', () => {
  assert.equal(erroUrlMapa('https://x.org/{z}/{x}/{y}.png'), null);
  assert.equal(erroUrlMapa('https://{s}.x.org/{z}/{x}/{-y}.png'), null);
  assert.equal(erroUrlMapa('http://localhost:8080/{z}/{x}/{y}'), null);
  for (const u of ['', 'javascript:alert(1)//{z}{x}{y}', 'https://x.org/a.png', 'ftp://x/{z}/{x}/{y}']) assert.ok(erroUrlMapa(u), u);
});
test('formata coordenadas sem mostrar 60 segundos', () => {
  assert.equal(formatarCoordenadas(-23.55, -46.6333, 'decimal'), '-23,55000°, -46,63330°');
  assert.equal(formatarCoordenadas(-23.55, 46.99999999, 'gms'), `23° 33' 0,0" S, 47° 0' 0,0" L`);
  assert.equal(formatarCoordenadas(10.5, -0.25, 'gm'), `10° 30,000' N, 0° 15,000' O`);
});
test('formata alturas e lê graus', () => {
  assert.equal(formatarAltura(2791, 'metrico'), '2.791 m'); assert.equal(formatarAltura(12000, 'metrico'), '12,0 km');
  assert.equal(formatarAltura(304.8, 'imperial'), '1.000 pés'); assert.equal(formatarAltura(18520, 'nautico'), '10,0 mn');
  assert.equal(lerGraus('-23,55', 90), -23.55); assert.equal(lerGraus('91', 90), null); assert.equal(lerGraus('', 90), null);
});
test('mede no elipsoide', () => {
  const { comprimento } = medir([[0, 0], [1, 0]], false);
  assert.ok(Math.abs(comprimento - 111319.49) < 0.1, String(comprimento)); // 1 grau no equador
  const q = medir([[0, 0], [1, 0], [1, 1], [0, 1]], true);
  assert.ok(Math.abs(q.area - 12308778361) < 10, String(q.area)); // valor conhecido do WGS84
  assert.equal(medir([[0, 0], [0, 1], [1, 1], [1, 0]], true).area, q.area); // o sentido não importa
  assert.equal(formatarDistancia(1500, 'metrico'), '1,50 km'); assert.equal(formatarArea(25000, 'metrico'), '2,50 ha');
});
test('lê coordenadas sem confundir a vírgula decimal', () => {
  const sp = { lat: -23.55, lon: -46.63 };
  for (const t of ['-23.55, -46.63', '-23,55 -46,63', '-23,55; -46,63', '-23.55,-46.63', '-23,55°, -46,63°']) assert.deepEqual(lerCoordenadas(t), sp, t);
  for (const t of ['-23,55', 'Rua 10, 20', '95 10', 'São Paulo']) assert.equal(lerCoordenadas(t), null, t);
});
test('confere lugares', () => {
  const p = lerProjeto({ ...base, lugares: [{ tipo: 'ponto', cor: 'url(x)', pontos: [[1, 2, 3]] }] });
  assert.equal(p.lugares[0].cor, '#FF5230'); assert.deepEqual(p.lugares[0].pontos, [[1, 2]]);
  assert.throws(() => lerProjeto({ ...base, lugares: [{ tipo: 'poligono', pontos: [[1, 2], [3, 4]] }] }), /Lugar 1/);
  assert.deepEqual(lerProjeto(base).lugares, []);
});
test('configuração inválida volta ao padrão', () => {
  assert.deepEqual(lerConfig(null), CONFIG_PADRAO);
  assert.deepEqual(lerConfig({ tema: 'escuro', frases: 'sim', outro: 1 }), { ...CONFIG_PADRAO, tema: 'escuro' });
});
test('extrai só frases curtas do próprio autor', () => {
  const wiki = `== Obras ==
* "Um [[mapa]] aberto na mesa já é [[viagem|meia viagem]]."<ref>Livro, p. 3</ref>
** Página 3, comentário que não é frase nenhuma.
* [[Outro autor citado aqui]]
* Curta.
* ${'Longa demais '.repeat(20)}.
* Tem {{predefinição}} no meio desta frase de teste.
== Sobre ==
=== Amigos ===
* Esta frase fala sobre o autor e não deve entrar.
== Cartas ==
* O caminho de volta também é ''paisagem'' para quem olha.`;
  assert.deepEqual(extrairFrases(wiki), ['Um mapa aberto na mesa já é meia viagem.', 'O caminho de volta também é paisagem para quem olha.']);
});
test('atualiza pelo git sem tocar em trabalho local', async () => {
  const t = mkdtempSync(path.join(tmpdir(), 'globolivre-git-'));
  try {
    const g = (d: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: path.join(t, d), stdio: 'pipe' });
    const commit = (d: string, arquivo: string, texto: string) => { writeFileSync(path.join(t, d, arquivo), texto); g(d, 'add', '.'); g(d, 'commit', '-m', `muda ${arquivo}`); };
    g('', 'init', '-q', '-b', 'main', 'autor'); commit('autor', 'a.txt', '1');
    g('', 'clone', '-q', '--bare', 'autor', 'origem.git'); g('', 'clone', '-q', 'origem.git', 'copia'); g('autor', 'remote', 'add', 'origin', path.join(t, 'origem.git'));
    const copia = path.join(t, 'copia');
    assert.equal((await verificar(copia)).situacao, 'em-dia');
    commit('autor', 'b.txt', '2'); g('autor', 'push', '-q', 'origin', 'main');
    const a = await verificar(copia);
    assert.equal(a.situacao, 'disponivel'); assert.deepEqual(a.novidades, ['muda b.txt']); assert.equal(a.impedimento, null);
    writeFileSync(path.join(copia, 'a.txt'), 'meu'); await assert.rejects(aplicar(copia), /ainda não estão em um commit/);
    g('copia', 'checkout', '-q', '--', 'a.txt'); writeFileSync(path.join(copia, 'b.txt'), 'meu'); await assert.rejects(aplicar(copia), /recusou/);
    rmSync(path.join(copia, 'b.txt')); await aplicar(copia);
    assert.ok(existsSync(path.join(copia, 'b.txt'))); assert.equal((await verificar(copia)).situacao, 'em-dia');
    assert.equal((await verificar(t)).situacao, 'sem-git');
  } finally { rmSync(t, { recursive: true, force: true, maxRetries: 5 }); }
});
test('tamanho do pixel no chão', () => {
  assert.ok(Math.abs(metrosPorPixel(8, 0) - 611.5) < 0.1); assert.ok(Math.abs(metrosPorPixel(12, 60) - 19.1) < 0.1);
});

test('altura da ficha: o que não pode ser guardado é recusado, nunca perdido (D-132)', () => {
  definirSeparador('virgula');
  const erro = (t: string, u: Unidades = 'metrico') => { const r = lerAltura(t, u); assert.ok('erro' in r, t); return r.erro; };
  const metros = (t: string, u: Unidades = 'metrico') => { const r = lerAltura(t, u); assert.ok(!('erro' in r), t); return r.metros; };

  for (const t of ['1500', '1000,01', '9'.repeat(400)]) assert.equal(erro(t), 'A altura máxima é 1000 m.');
  for (const t of ['0', '0,0', '-5']) assert.match(erro(t), /^A altura precisa ser maior que zero\./);
  for (const t of ['dez', '12m', '1e3', '12,', '1 000']) assert.equal(erro(t), 'Digite a altura só com números, como 12,5.');
  for (const t of ['1.000', '1.000,5']) assert.equal(erro(t), 'Não separe os milhares. Digite, por exemplo, 1000 ou 12,5.');
  assert.equal(metros(''), undefined);
  assert.equal(metros(' 1000 '), 1000);
  assert.equal(metros('12,5'), 12.5);
  assert.equal(metros('12.5'), 12.5);
  assert.equal(metros('0.125'), 0.125);

  // Em pés, o máximo mostrado (3280,84) vale 1000 m, e o que a ficha guarda o projeto aceita.
  for (const u of ['imperial', 'nautico'] as const) {
    assert.equal(metros('3280,84', u), 1000);
    assert.equal(erro('3280,85', u), 'A altura máxima é 3280,84 pés.');
  }
  definirSeparador('ponto');
  assert.equal(metros('3280.84', 'imperial'), 1000);
  assert.equal(erro('1,000'), 'Não separe os milhares. Digite, por exemplo, 1000 ou 12.5.');
  assert.equal(metros('12,5'), 12.5);
  definirSeparador('virgula');
});

test('importação avisa a altura acima do limite (D-132)', () => {
  const m = new Montagem();
  const poligono = (atributos: Record<string, string>) => m.lugar({ tipo: 'poligono', nome: 'a', descricao: '', cor: '#FF5230', visivel: true, pasta: null, pontos: [[0, 0], [1, 0], [1, 1]], atributos });
  poligono({ height: '1500' });
  poligono({ altura: '2000,5 m' });
  poligono({ height: '1500', altura: '10' }); // há um valor que serve: ergue e não avisa
  poligono({ height: 'alto' });
  const c = m.fim('x');
  assert.deepEqual(c.lugares.map((l) => l.altura), [undefined, undefined, 10, undefined]);
  assert.deepEqual(c.avisos, ['Alturas acima de 1000 m (3280,84 pés) (o polígono entrou sem volume; o valor continua nos atributos) (2)']);

  const kml = `<kml><Placemark><Polygon><extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode><outerBoundaryIs><LinearRing>
    <coordinates>0,0,1500 1,0,1500 1,1,1500 0,0,1500</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>`;
  const k = lerDados(new TextEncoder().encode(kml), 'x.kml');
  assert.equal(k.lugares[0].altura, undefined);
  assert.deepEqual(k.avisos, ['Alturas acima de 1000 m (3280,84 pés) (o polígono entrou sem volume)']);

  // O atributo traz um valor que serve: o polígono é erguido com ele, e não há o que avisar.
  const comAtributo = lerDados(new TextEncoder().encode(kml.replace('<Polygon>', '<ExtendedData><Data name="height"><value>20</value></Data></ExtendedData><Polygon>')), 'x.kml');
  assert.equal(comAtributo.lugares[0].altura, 20);
  assert.deepEqual(comAtributo.avisos, []);
});

test('mesma vista: tremor invisível não conta; 0° e 360° são a mesma direção', () => {
  const c = { lon: -46.6, lat: -23.5, altura: 6000, direcao: 0, inclinacao: -90 };
  assert.ok(mesmaVista(c, { ...c, lat: c.lat + 1e-9, altura: 6000.001, direcao: 359.9999 }));
  for (const d of [{ lat: -23.4999 }, { lon: -46.5999 }, { altura: 6010 }, { direcao: 1 }, { inclinacao: -89 }]) assert.ok(!mesmaVista(c, { ...c, ...d }), JSON.stringify(d));
});
