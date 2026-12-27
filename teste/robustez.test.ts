// Defeitos corrigidos na leitura, no projeto e na gravação: cada um com o seu caso.
import assert from 'node:assert/strict';
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { gravar } from '../electron/gravacao.ts';
import { origemPermitida } from '../electron/origem.ts';
import { escreverKml, htmlParaTexto, juntar, lerDados, LIMITE_LUGARES, LIMITE_PASTAS, LIMITE_VERTICES, type Conteudo } from '../src/comum/dados.ts';
import { semAntipodas } from '../src/comum/medidas.ts';
import { decodificarUrl, Montagem } from '../src/comum/montagem.ts';
import { descendentes, escondidos, lerProjeto, MAX_ATRIBUTOS, MAX_LIGACOES, MAX_VALOR, type Pasta } from '../src/comum/projeto.ts';

const doc = (dentro: string) => strToU8(`<?xml version="1.0"?><kml><Document><name>D</name>${dentro}</Document></kml>`);
const ponto = (n: string, c = '1,2') => `<Placemark><name>${n}</name><Point><coordinates>${c}</coordinates></Point></Placemark>`;
const base = { formato: 'globolivre-projeto', versao: 2, nome: 'P', mapas: [], camera: {} };
const rapido = (limiteMs: number, f: () => unknown, rotulo: string) => {
  const t = performance.now();
  f();
  const ms = performance.now() - t;
  assert.ok(ms < limiteMs, `${rotulo}: ${Math.round(ms)} ms`);
};

test('gravação compacta, e a que passaria do limite não estraga o arquivo', async (t) => {
  const d = await mkdtemp(path.join(tmpdir(), 'globolivre-'));
  t.after(() => rm(d, { recursive: true, force: true }));
  const a = path.join(d, 'p.globolivre');
  await gravar(a, { a: [1, 2] });
  assert.equal(await readFile(a, 'utf8'), '{"a":[1,2]}');
  await assert.rejects(() => gravar(a, { nome: 'ã'.repeat(100) }, 150), /não foi salvo/); // conta bytes, não letras
  assert.equal(await readFile(a, 'utf8'), '{"a":[1,2]}');
  await assert.rejects(() => stat(`${a}.tmp`));
});

test('atributos: a importação aplica o limite do projeto, avisa, e reabrir dá igual', () => {
  const properties = Object.fromEntries(Array.from({ length: MAX_ATRIBUTOS + 30 }, (_, i) => [`c${i}`, 'x'.repeat(i ? 3 : MAX_VALOR + 500)]));
  const c = lerDados(strToU8(JSON.stringify({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [1, 2] } })), 'x');
  assert.equal(Object.keys(c.lugares[0].atributos!).length, MAX_ATRIBUTOS);
  assert.equal(c.lugares[0].atributos!.c0.length, MAX_VALOR);
  assert.match(c.avisos.join(), /Lugares com atributos encurtados/);
  assert.deepEqual(lerProjeto({ ...base, lugares: c.lugares }).lugares, c.lugares);
  assert.equal(MAX_LIGACOES, 50);
});

test('KML: coordenada incompleta é recusada e avisada, sem virar latitude 0', () => {
  const c = lerDados(doc(`${ponto('a', '-43.2,')}${ponto('b', '-43.2,,10')}${ponto('c', ',5')}
    <Placemark><name>L</name><LineString><coordinates>1,1 2 3,3 4,4,5,6 5,</coordinates></LineString></Placemark>
    <Placemark><name>Q</name><LineString><coordinates>-43.2,\n-44,-23 -45, -24</coordinates></LineString></Placemark>`), 'x.kml');
  assert.deepEqual(c.lugares.map((l) => [l.nome, l.pontos]), [['L', [[1, 1], [3, 3]]], ['Q', [[-44, -23], [-45, -24]]]]);
  assert.ok(c.avisos.includes('Coordenadas inválidas ou incompletas (7)'), c.avisos.join());
});

test('longitudes entre 180 e 360 voltam para ±180', () => {
  const c = lerDados(doc('<Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>178,0 182,0 182,4 -182,4 178,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>'), 'x');
  assert.deepEqual(c.lugares[0].pontos, [[178, 0], [-178, 0], [-178, 4], [178, 4]]);
  const g = lerDados(strToU8('{"type":"MultiPoint","coordinates":[[181,1],[-190,2],[361,3]]}'), 'x');
  assert.deepEqual(g.lugares.map((l) => l.pontos[0]), [[-179, 1], [170, 2]]);
  assert.deepEqual(g.avisos, ['Pontos com coordenadas inválidas']);
});

test('KML cortado é avisado', () => {
  const inteiro = new TextDecoder().decode(doc(ponto('a') + ponto('b')));
  const cortado = (t: string) => lerDados(strToU8(t), 'x').avisos.some((a) => a.includes('incompleto'));
  assert.ok(cortado(inteiro.slice(0, inteiro.indexOf('</Placemark>') + 12)));
  assert.ok(cortado(inteiro.slice(0, inteiro.indexOf('</Document>') + 11)));
  for (const bom of [inteiro, `${inteiro}\n<!-- fim </x> -->\n`, inteiro.replace('</kml>', '</kml >'), `<?xml version="1.0"?><!-- <a> --><kml:kml xmlns:kml="k"><kml:Placemark/></kml:kml>`, inteiro + '\0'])
    assert.equal(cortado(bom), false, bom.slice(-30));
});

test('KML: pastas além de 50 níveis ficam na última, com aviso', () => {
  const c = lerDados(doc(`${'<Folder><name>f</name>'.repeat(120)}${ponto('fundo')}${'</Folder>'.repeat(120)}`), 'x');
  assert.equal(c.pastas.length, 50);
  assert.equal(c.lugares[0].pasta, c.pastas[49].id);
  assert.match(c.avisos.join(), /além de 50 níveis/);
});

test('descrição: "<" seguido de espaço ou número é texto', () => {
  assert.equal(htmlParaTexto('Cota < 5 m e > 2 m'), 'Cota < 5 m e > 2 m');
  assert.equal(htmlParaTexto('a<3 <b>b</b> <!-- some --> </p>c <?x?>d'), 'a<3 b\nc d');
  assert.equal(htmlParaTexto('<script>x()</SCRIPT >depois<a href=https://x.org><b>site</b></a>'), 'depoissite (https://x.org)');
});

test('descrição: tempo proporcional ao texto mesmo sem fechamento', () => {
  for (const t of ['<a '.repeat(17_000), '<'.repeat(50_000), '<a'.repeat(25_000), '<!--'.repeat(12_000), '<script'.repeat(7000), '<a href='.repeat(6000) + '>', `${' '.repeat(50_000)}x`])
    rapido(200, () => htmlParaTexto(t), t.slice(0, 10));
  rapido(1000, () => lerDados(doc(ponto('a', `1,2${' '.repeat(100_000)}3,4`)), 'x'), 'espaços');
});

test('KMZ: nome com "%", KML soltos na raiz e link oculto', () => {
  const link = (h: string, v = '') => `<NetworkLink><name>link ${h}</name>${v}<Link><href>${h}</href></Link></NetworkLink>`;
  const c = lerDados(zipSync({
    'doc.kml': doc(link('100%.kml') + link('b.kml', '<visibility>0</visibility>') + link('%ED%.kml') + link('http://x.org/r.kml', '<visibility>0</visibility>')),
    '100%.kml': doc(ponto('cem')), 'b.kml': doc(ponto('oculto')), 'solto.kml': doc(ponto('solto')), 'sub/perdido.kml': doc(ponto('perdido')),
  }), 'x.kmz');
  assert.deepEqual(c.lugares.map((l) => l.nome), ['cem', 'oculto', 'solto']);
  assert.deepEqual(c.pastas.map((p) => [p.nome, p.visivel]), [['link b.kml', false], ['solto', true]]);
  assert.equal(c.links.find((l) => l.href === 'http://x.org/r.kml')!.visivel, false);
  assert.match(c.avisos.join(), /que nada aponta/);
  assert.equal(decodificarUrl('a%20b%ED%.kml%C3%A3'), 'a b%ED%.kml%C3%A3'.replace('%C3%A3', 'ã'));
});

test('Latin-1 sem declaração é lido como Windows-1252', () => {
  const latin = (t: string) => Uint8Array.from(Buffer.from(t, 'latin1'));
  assert.equal(lerDados(latin('<kml><Placemark><name>Água</name><Point><coordinates>1,2</coordinates></Point></Placemark></kml>'), 'x').lugares[0].nome, 'Água');
  assert.equal(lerDados(latin('{"type":"Feature","properties":{"nome":"São"},"geometry":{"type":"Point","coordinates":[1,2]}}'), 'x').lugares[0].nome, 'São');
});

test('links de rede: os limites valem para a soma, e o link oculto vira pasta oculta', () => {
  const conteudo = (n: number): Conteudo => lerDados(strToU8(JSON.stringify({ type: 'MultiPoint', coordinates: Array(n).fill([1, 2]) })), 'x');
  const raiz = conteudo(LIMITE_LUGARES - 3);
  const id = juntar(raiz, conteudo(10), { nome: 'oculto', pasta: null, visivel: false })!;
  juntar(raiz, conteudo(10), { nome: 'outro', pasta: null, visivel: true });
  assert.equal(raiz.lugares.length, LIMITE_LUGARES);
  assert.equal(raiz.pastas.find((p) => p.id === id)!.visivel, false);
  assert.equal(raiz.avisos.filter((a) => a.includes('somam mais')).length, 1);
});

test('limites de pastas e de vértices, com aviso', () => {
  const c = lerDados(doc('<Folder><name>f</name></Folder>'.repeat(LIMITE_PASTAS + 5)), 'x');
  assert.equal(c.pastas.length, LIMITE_PASTAS);
  assert.match(c.avisos.join(), /pastas/);
  const m = new Montagem();
  const pontos = Array(LIMITE_VERTICES / 4).fill([1, 2]);
  for (let i = 0; i < 6; i++) m.lugar({ tipo: 'caminho', nome: 'a', descricao: '', cor: '#000000', visivel: true, pasta: null, pontos });
  const r = m.fim('x');
  assert.equal(r.lugares.length, 4);
  assert.match(r.avisos.join(), /vértices/);
});

/** Repete a primeira entrada do diretório central, mentindo que o tamanho descompactado é zero. */
function repetirEntrada(zip: Uint8Array, vezes: number): Uint8Array {
  const v = new DataView(zip.buffer, zip.byteOffset);
  const fim = zip.length - 22, inicio = v.getUint32(fim + 16, true), tam = v.getUint32(fim + 12, true);
  const entrada = zip.slice(inicio, inicio + tam);
  new DataView(entrada.buffer).setUint32(24, 0, true);
  const saida = new Uint8Array(inicio + tam * vezes + 22);
  saida.set(zip.subarray(0, inicio));
  for (let i = 0; i < vezes; i++) saida.set(entrada, inicio + tam * i);
  saida.set(zip.subarray(fim), inicio + tam * vezes);
  const s = new DataView(saida.buffer), f = saida.length - 22;
  s.setUint16(f + 8, vezes, true); s.setUint16(f + 10, vezes, true); s.setUint32(f + 12, tam * vezes, true);
  return saida;
}

test('zip: tamanho declarado falso e entradas demais são recusados', () => {
  const grande = zipSync({ 'doc.kml': new Uint8Array(1024 * 1024) }, { level: 0 });
  assert.throws(() => lerDados(repetirEntrada(grande, 250), 'x.kmz'), /grande demais/);
  const muitos = (ext: string) => zipSync(Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`${i}.${ext}`, new Uint8Array(1)])));
  assert.throws(() => lerDados(muitos('kml'), 'x.kmz'), /mais de 1.000/);
  assert.throws(() => lerDados(muitos('shp'), 'x.zip'), /mais de 1.000/);
});

test('projeto: pastas encadeadas, ids repetidos e pastas ocultas em tempo linear', () => {
  const n = 20_000;
  const cadeia = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, pai: i ? `p${i - 1}` : null, visivel: false }));
  rapido(1500, () => lerProjeto({ ...base, pastas: cadeia }), 'cadeia');
  rapido(1500, () => lerProjeto({ ...base, pastas: [...cadeia].reverse() }), 'cadeia invertida');
  let p = lerProjeto(base);
  rapido(1500, () => { p = lerProjeto({ ...base, pastas: Array(n).fill({ id: 'igual' }) }); }, 'ids repetidos');
  assert.equal(new Set(p.pastas.map((x) => x.id)).size, n);
  assert.deepEqual(lerProjeto(JSON.parse(JSON.stringify(p))).pastas, p.pastas);
  const soltas: Pasta[] = Array.from({ length: n }, (_, i) => ({ id: `${i}`, nome: 'x', pai: i ? `${i - 1}` : null, visivel: false }));
  rapido(500, () => { escondidos(soltas, []); descendentes(soltas, '0'); }, 'ocultas');
  // Profundidade absurda é quebrada para ninguém estourar a pilha ao percorrer a árvore.
  const funda = lerProjeto({ ...base, pastas: cadeia });
  rapido(1500, () => escreverKml(funda), 'exportar');
});

test('só a tela do programa fala com o processo principal', () => {
  assert.ok(origemPermitida('app://local/'));
  for (const u of [undefined, '', 'app://local.evil/', 'app://localx', 'https://x.org/', 'file:///c/a.html']) assert.equal(origemPermitida(u), false, String(u));
});

test('trechos quase antípodas ganham um ponto no meio', () => {
  const angulo = ([a, b]: number[], [c, d]: number[]) => Math.acos(Math.min(1, Math.sin(b * Math.PI / 180) * Math.sin(d * Math.PI / 180)
    + Math.cos(b * Math.PI / 180) * Math.cos(d * Math.PI / 180) * Math.cos((a - c) * Math.PI / 180))) * 180 / Math.PI;
  for (const par of [[[0, 0], [180, 0]], [[10, 20], [-170, -20]], [[0, 90], [0, -90]], [[0, 0], [179.9, 0.01]]] as [number, number][][]) {
    const r = semAntipodas(par);
    assert.equal(r.length, 3, String(par));
    assert.ok(angulo(r[0], r[1]) <= 100 && angulo(r[1], r[2]) <= 100, `${par} -> ${r}`);
  }
  assert.deepEqual(semAntipodas([[0, 0], [90, 0]]), [[0, 0], [90, 0]]);
  assert.equal(semAntipodas([[0, 0], [90, 0], [180, 0]], true).length, 4); // o fechamento também conta
});

test('salva mesmo que outro programa esteja lendo o arquivo naquele instante', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'globolivre-uso-'));
  try {
    const alvo = path.join(pasta, 'a.globolivre');
    await gravar(alvo, { v: 1 });
    const aberto = openSync(alvo, 'r'); // antivírus, cópia de segurança, sincronização de nuvem
    setTimeout(() => closeSync(aberto), 300);
    await gravar(alvo, { v: 2 });
    assert.deepEqual(JSON.parse(readFileSync(alvo, 'utf8')), { v: 2 });
    assert.deepEqual(readdirSync(pasta), ['a.globolivre']);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});
