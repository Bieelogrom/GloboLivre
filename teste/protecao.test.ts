import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Confianca, MAX_ARQUIVO, MAX_ENDERECOS, MAX_PROJETOS } from '../electron/confianca.ts';
import { ehLocal as ehLocalPrincipal, podeSeguir } from '../electron/enderecos.ts';
import { ehLocal, enderecosLocais, semSegredo, temSegredo } from '../src/comum/enderecos.ts';
import { erroUrlMapa, lerProjeto } from '../src/comum/projeto.ts';

const projeto = (mapas: string[], ligacoes: string[] = []) => lerProjeto({
  formato: 'globolivre-projeto', versao: 2,
  mapas: mapas.map((url) => ({ url })), ligacoes: ligacoes.map((url) => ({ url })),
});
const local = (servidor: string) => enderecosLocais(projeto([`http://${servidor}/{z}/{x}/{y}.png`])).length === 1;

test('ehLocal continua o mesmo nos dois lados', () => {
  assert.equal(ehLocalPrincipal, ehLocal);
  for (const n of ['localhost', '127.0.0.1', '192.168.1.1', '10.0.0.1', '172.16.0.1', '[::1]', 'nas', 'x.local']) assert.equal(ehLocal(n), true, n);
  for (const n of ['exemplo.org', '8.8.8.8', '172.32.0.1', '[2001:db8::1]']) assert.equal(ehLocal(n), false, n);
});

test('endereços locais de mapas e dados ligados, sem repetir', () => {
  const p = projeto(
    ['https://tile.exemplo.org/{z}/{x}/{y}.png', 'http://192.168.0.5/{z}/{x}/{y}.png', 'http://192.168.0.5/{z}/{x}/{y}.png'],
    ['https://exemplo.org/a.kml', 'http://nas/a.kml', 'http://[::1]:8080/a.kml'],
  );
  assert.deepEqual(enderecosLocais(p), ['http://192.168.0.5/{z}/{x}/{y}.png', 'http://nas/a.kml', 'http://[::1]:8080/a.kml']);
});

test('campos do modelo no nome do servidor não escapam da checagem', () => {
  for (const s of ['{s}', '{s}.local', '192.168.0.{s}', '192.168.0.{z}', '192.168.{x}.1', '{x}.168.0.1', '10.{y}.0.1',
    '1{z}.0.0.1', '192.168.0.{z}56', '{-y}', 'nas{s}', 'localhost:80', '2130706433', '0x7f.1', 'router.', 'user:x@10.0.0.1'])
    assert.equal(local(s), true, s);
  for (const s of ['{s}.tile.exemplo.org', 'tile-{s}.exemplo.org', 'exemplo.org', 'exemplo.org:8080', '8.8.8.8']) assert.equal(local(s), false, s);
});

test('chaves codificadas e servidor que não se entende não escapam da pergunta', () => {
  for (const s of ['192.168.0.%7Bz%7D', '192.168.0.%7bz%7d', '%7Bs%7D', 'nas%7Bs%7D', '%7Bx%7D.168.0.1', '192.168.0.%EF%BD%9Bz%EF%BD%9D', '192.168.0.{z',
    '10.0.0.{a-c}', 'nas.lo{s}al', 'x.lan{z}', '192.168.0.{westDegrees}', '[fd00::{z}]', '999.999.999.999', '%25'])
    assert.equal(local(s), true, s);
  for (const s of ['{a-c}.tile.exemplo.org', '%7Bs%7D.tile.exemplo.org', '{abc}.exemplo.org', 'tile.{s}.org', 'a{s}.exemplo.com.br.', '{s}.exemplo.org:{z}', 'exemplo.xn--p1ai'])
    assert.equal(local(s), false, s);
  // Fora do servidor, o campo não muda nada.
  assert.deepEqual(enderecosLocais(projeto(['https://a.org/%7Bz%7D/{x}/{y}.png?bbox={bbox-epsg-3857}'], ['https://a.org/x.kml?q=%7B1%7D'])), []);
  const disfarcado = 'http://192.168.0.%7Bz%7D/{z}/{x}/{y}.png';
  assert.equal(erroUrlMapa(disfarcado), null); // o arquivo abre, e quem protege é a pergunta
  assert.deepEqual(enderecosLocais(projeto([disfarcado], [disfarcado])), [disfarcado]);
});

test('senha ou chave no endereço', () => {
  for (const q of ['token', 'key', 'apikey', 'api_key', 'apiKey', 'API_KEY', 'access_token', 'accessToken', 'secret', 'client_secret',
    'password', 'senha', 'sig', 'signature', 'X-Amz-Signature', 'X-Amz-Credential', 'AWSAccessKeyId', 'subscription-key', 'auth', 'pwd', 'chave', 'api%5Fkey'])
    assert.equal(temSegredo(`https://x.org/{z}/{x}/{y}.png?a=1&${q}=abc123`), true, q);
  for (const q of ['keyword', 'tilematrix', 'TileMatrixSet', 'monkey', 'keywords', 'author', 'signal', 'layer', 'design', 'passo'])
    assert.equal(temSegredo(`https://x.org/wmts?${q}=abc123`), false, q);
  for (const u of ['https://ana:s3nha@x.org/a.kml', 'https://ana@x.org/a.kml', 'https://x.org/a.kml#access_token=abc', 'https://x.org/token=abc/a.kml',
    'https://x.org/token/a1b2c3d4e5/a.kml', `https://x.org/a?v=AIza${'a1'.repeat(18)}`, 'https://x.org/p?url=https%3A%2F%2Fy.org%2F%3Fkey%3Dabc'])
    assert.equal(temSegredo(u), true, u);
  for (const u of ['https://x.org/{z}/{x}/{y}.png', 'https://x.org/key/{z}/{x}/{y}.png', 'https://x.org/key/mapa-geral/a.png',
    'https://x.org/a?key=&b=1', 'https://x.org/a?tilekey={x}', 'https://x.org/@dados/a.kml', 'https://x.org/a?email=ana@exemplo.org'])
    assert.equal(temSegredo(u), false, u);
});

test('semSegredo esconde só a parte secreta', () => {
  assert.equal(semSegredo('https://ana:s3@nha@x.org/a?b=1'), 'https://•••@x.org/a?b=1');
  assert.equal(semSegredo('https://x.org/{z}/{x}/{y}?style=a&api_key=a/b+c=&n=2#f'), 'https://x.org/{z}/{x}/{y}?style=a&api_key=•••&n=2#f');
  assert.equal(semSegredo('https://x.org/token/a1b2c3d4e5/a.kml'), 'https://x.org/token/•••/a.kml');
  assert.equal(semSegredo('https://x.org/a.kml'), 'https://x.org/a.kml');
});

async function pasta(f: (arquivo: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'confianca-'));
  try { await f(path.join(dir, 'dados', 'confianca.json')); } finally { await rm(dir, { recursive: true, force: true }); }
}

test('permissão vale pela dupla projeto e endereço, e continua depois de reabrir', () => pasta(async (arquivo) => {
  const c = new Confianca(arquivo);
  assert.deepEqual(await c.pendentes('a.globolivre', ['u1', 'u2']), ['u1', 'u2']);
  await Promise.all([c.permitir('a.globolivre', ['u1']), c.permitir('b.globolivre', ['u2'])]);
  const outra = new Confianca(arquivo);
  assert.deepEqual(await outra.pendentes('a.globolivre', ['u1', 'u2']), ['u2']);
  assert.deepEqual(await outra.pendentes('b.globolivre', ['u1', 'u2']), ['u1']);
  assert.deepEqual(await outra.pendentes('c.globolivre', ['u1']), ['u1']);
}));

test('arquivo estragado ou grande demais: nada permitido, e dá para permitir de novo', () => pasta(async (arquivo) => {
  const c = new Confianca(arquivo);
  await c.permitir('a', ['u']);
  const grande = JSON.stringify([[path.resolve('a'), ['u']]]) + ' '.repeat(MAX_ARQUIVO);
  for (const ruim of ['{', '{}', '[1]', '[["a","u"]]', 'null', grande]) {
    await writeFile(arquivo, ruim);
    assert.deepEqual(await c.pendentes('a', ['u']), ['u']);
  }
  await c.permitir('a', ['u']);
  assert.deepEqual(await c.pendentes('a', ['u']), []);
}));

test('o arquivo de permissões tem limite', () => pasta(async (arquivo) => {
  const c = new Confianca(arquivo);
  const muitos = Array.from({ length: MAX_ENDERECOS + 5 }, (_, i) => `u${i}`);
  await c.permitir('a', muitos);
  assert.equal((await c.pendentes('a', muitos)).length, 5);
  for (let i = 0; i < MAX_PROJETOS; i++) await c.permitir(`p${i}`, ['u']);
  assert.equal(JSON.parse(await readFile(arquivo, 'utf8')).length, MAX_PROJETOS);
  assert.deepEqual(await c.pendentes('a', ['u10']), ['u10']); // o mais antigo saiu
  for (const p of ['g1', 'g2', 'g3']) await c.permitir(p, Array.from({ length: MAX_ENDERECOS }, (_, i) => `${i}${'x'.repeat(1900)}`));
  assert.ok((await stat(arquivo)).size <= MAX_ARQUIVO);
}));

test('endereço longo demais é recusado, nunca cortado', () => {
  const base = 'http://192.168.0.5/{z}/{x}/{y}.png?a=';
  // O espaço cai na posição 2000: cortado ali, o endereço mudaria de novo na leitura seguinte.
  const url = base + 'a'.repeat(1999 - base.length) + ' b';
  assert.throws(() => projeto([url]), /longo demais/);
  assert.throws(() => projeto([], [url]), /longo demais/);
  assert.match(erroUrlMapa(url)!, /longo demais/);
  assert.equal(projeto([base + 'a'.repeat(2000 - base.length)]).mapas[0].url.length, 2000);
});

test('ler o projeto duas vezes dá o mesmo resultado', () => {
  // Espaços Unicode, controles e pares substitutos, inclusive sozinhos, em volta de cada limite de tamanho.
  const estranhos = [' ', '\t', '\n', '\u00a0', '\u2028', '\u3000', '\ufeff', '\u0085', '\u180e', '\u200b', '\u0000', '\u001f', '\u007f', '😀', '\ud800', '\udc00'];
  for (const e of estranhos) for (const max of [70, 80, 120, 200, 300, 2000, 5000]) for (const antes of [max - 3, max - 2, max - 1, max]) {
    const t = `${e}${'a'.repeat(antes)}${e}${e}b${e}`;
    const url = `${e}http://x.org/{z}/{x}/{y}.png?q=${e}${'a'.repeat(Math.max(0, antes - 40))}${e}`;
    let um;
    try {
      um = lerProjeto({
        formato: 'globolivre-projeto', versao: 2, nome: t, mapas: [{ id: t, nome: t, credito: t, url }, { id: t, url }],
        pastas: [{ id: t, nome: t }, { id: 'f', pai: t }], lugares: [{ id: t, nome: t, descricao: t, pasta: t, pontos: [[0, 0]], atributos: { [t]: t } }],
        ligacoes: [{ id: t, nome: t, url }],
      });
    } catch (erro) { assert.match((erro as Error).message, /longo demais|precisa/); continue; }
    const dois = lerProjeto(JSON.parse(JSON.stringify(um)));
    assert.deepEqual(dois, um, `${JSON.stringify(e)} ${max} ${antes}`);
    assert.deepEqual(lerProjeto(dois), um);
  }
});

test('IPv4 dentro de IPv6 também não passa nos downloads', () => {
  for (const u of ['http://[64:ff9b::a00:1]/a.kml', 'http://[2002:c0a8:1::1]/a.kml', 'http://[::ffff:192.168.0.1]/a.kml'])
    assert.equal(podeSeguir(u, 'https://x.org/a.kml'), false, u);
});
