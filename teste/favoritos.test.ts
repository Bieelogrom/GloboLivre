import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CATALOGO } from '../src/comum/catalogo.ts';
import { CONFIG_PADRAO, lerConfig, lerFavoritos, MAX_FAVORITOS } from '../src/comum/config.ts';
import { Favoritos } from '../electron/favoritos.ts';

const mapa = (url: string, mais: object = {}) => ({ nome: 'Mapa', url, credito: 'c', nivelMax: 12, fonte: 'f', licenca: 'CC0', licencaUrl: '', termosUrl: '', descricao: '', area: null, ...mais });
const ler = (...f: unknown[]) => lerFavoritos(f);

test('sem favoritos, a lista começa vazia, e a configuração não os guarda', () => {
  assert.equal('favoritos' in CONFIG_PADRAO, false);
  assert.equal('favoritos' in lerConfig({ favoritos: [mapa('https://example.org/{z}/{x}/{y}.png')] }), false);
  assert.deepEqual(lerFavoritos('x'), []);
  assert.deepEqual(ler(null, 3, 'a', {}), []);
});

test('mapas prontos e endereços públicos são aceitos, e o que foi lido se mantém', () => {
  const todos = ler(...CATALOGO.map((m) => mapa(m.url)));
  assert.equal(todos.length, CATALOGO.length);
  const um = ler(mapa('https://tiles.example.org/{z}/{x}/{y}.png', { id: 7, area: [-50, -20, -40, -10], termosUrl: 'https://example.org/t' }))[0];
  assert.deepEqual([um.tipo, um.id, um.area, um.termosUrl, um.nivelMax], ['tms', 7, [-50, -20, -40, -10], 'https://example.org/t', 12]);
  assert.deepEqual(ler(um), [um]);
  assert.equal(ler(mapa('https://example.org/wms?bbox={bbox-epsg-3857}'))[0].tipo, 'wms');
});

test('endereço recusado para o catálogo também é recusado no arquivo de configuração', () => {
  for (const url of [
    'http://192.168.0.5/{z}/{x}/{y}.png', 'http://localhost/{z}/{x}/{y}.png', 'https://u:s@example.org/{z}/{x}/{y}.png',
    'https://example.org/{z}/{x}/{y}.png?token=abc123', 'https://mt1.google.com/vt?x={x}&y={y}&z={z}', 'file:///c:/{z}/{x}/{y}',
    'https://example.org/sem-campos.png',
  ]) assert.deepEqual(ler(mapa(url)), [], url);
});

test('campos estranhos voltam ao seguro, sem repetir nem passar do limite', () => {
  const url = 'https://example.org/{z}/{x}/{y}.png';
  const um = ler(mapa(url, { nivelMax: 99, area: [1, 2], id: -1, licencaUrl: 'javascript:alert(1)', termosUrl: 'http://10.0.0.1/', nome: 'a'.repeat(500), extra: 1 }), mapa(url));
  assert.equal(um.length, 1);
  assert.deepEqual([um[0].nivelMax, um[0].area, um[0].id, um[0].licencaUrl, um[0].termosUrl, um[0].nome.length, 'extra' in um[0]], [19, null, undefined, '', '', 120, false]);
  assert.deepEqual(ler(mapa(url, { nome: '' })), []);
  assert.equal(ler(...Array.from({ length: MAX_FAVORITOS + 5 }, (_, i) => mapa(`https://example.org/${i}/{z}/{x}/{y}.png`))).length, MAX_FAVORITOS);
});

async function pasta(f: (arquivo: string, dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'favoritos-'));
  try { await f(path.join(dir, 'favoritos.json'), dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
const bom = mapa('https://tiles.example.org/{z}/{x}/{y}.png', { id: 7 });

test('favoritos ficam em arquivo próprio e voltam ao reabrir', () => pasta(async (arquivo, dir) => {
  const f = new Favoritos(arquivo);
  await f.carregar();
  assert.deepEqual(f.atual, []);
  await f.guardar([bom, mapa('http://10.0.0.1/{z}/{x}/{y}.png')]);
  const outro = new Favoritos(arquivo);
  await outro.carregar();
  assert.deepEqual(outro.atual.map((x) => x.url), [bom.url]);
  await assert.rejects(outro.guardar('x'), /inválida/);
  assert.equal(outro.atual.length, 1);
  await outro.guardar([]);
  assert.deepEqual(JSON.parse(await readFile(arquivo, 'utf8')), []);
  assert.deepEqual(await readdir(dir), ['favoritos.json']); // arquivo bom não gera cópia
}));

test('arquivo estragado, ou com o que o programa não lê, é copiado antes de ser trocado', () => {
  return Promise.all(['{', '{"a":1}', JSON.stringify([bom, { nome: 'outro formato' }])].map((ruim) => pasta(async (arquivo, dir) => {
    await writeFile(arquivo, ruim);
    const f = new Favoritos(arquivo);
    await f.carregar();
    assert.deepEqual(await readdir(dir), ['favoritos.json']); // só ler não mexe em nada
    await f.guardar([bom]);
    await f.guardar([bom]);
    const copias = (await readdir(dir)).filter((n) => n !== 'favoritos.json');
    assert.equal(copias.length, 1, ruim);
    assert.equal(await readFile(path.join(dir, copias[0]), 'utf8'), ruim);
  })));
});
