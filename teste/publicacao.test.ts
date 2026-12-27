// Atualização da versão instalada, contra um servidor local que imita o GitHub.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Agendada, ArquivoAlterado, baixarInstalador, consultar, ESPACO_MINIMO, lancar, semEspaco, umaPorVez, type Buscar } from '../electron/publicacao.ts';
import { ehDeRede, existeSemTocarNaRede } from '../electron/protecoes.ts';

const exe = Buffer.from('instalador de mentira '.repeat(5000));
const sha = createHash('sha256').update(exe).digest('hex');
let release: unknown, status = 200, corpo = exe;
let onde = { api: '', downloads: '' };
const servidor = createServer((q, r) => {
  if (q.url === '/api') { r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify(release)); } else r.end(corpo);
});
const pasta = mkdtempSync(path.join(tmpdir(), 'globolivre-pub-'));
const buscar: Buscar = (url, o) => fetch(url, o);
const publicar = (tag: string, asset: object = {}) => {
  const name = `GloboLivre-Instalador-${tag.slice(1)}.exe`;
  release = { tag_name: tag, body: '## Novidades\n- Uma\n\n- Duas', assets: [{ name, size: exe.length, digest: `sha256:${sha}`, browser_download_url: `${onde.downloads}${tag}/${name}`, ...asset }] };
};

before(async () => {
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok)); // porta livre: duas baterias podem rodar juntas
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  onde = { api: `${base}/api`, downloads: `${base}/d/` };
});
after(() => { servidor.close(); servidor.closeAllConnections(); rmSync(pasta, { recursive: true, force: true }); });

test('versão nova: avisa, baixa e confere', async () => {
  publicar('v0.3.0');
  const p = await consultar(buscar, onde, '0.2.0');
  assert.equal(p.nova, '0.3.0'); assert.deepEqual(p.novidades, ['Novidades', 'Uma', 'Duas']);
  const destino = path.join(pasta, 'bom.exe');
  await baixarInstalador(buscar, p.instalador!, destino);
  assert.deepEqual(readFileSync(destino), exe);
});
test('mesma versão, versão anterior ou nada publicado: em dia', async () => {
  for (const tag of ['v0.2.0', 'v0.1.9']) { publicar(tag); assert.equal((await consultar(buscar, onde, '0.2.0')).nova, null); }
  status = 404; assert.equal((await consultar(buscar, onde, '0.2.0')).nova, null);
  status = 403; await assert.rejects(consultar(buscar, onde, '0.2.0'), /403/); status = 200;
  publicar('v0.10.0'); assert.equal((await consultar(buscar, onde, '0.9.0')).nova, '0.10.0');
});
test('sem SHA-256 ou com o arquivo em outro endereço: não oferece baixar', async () => {
  for (const asset of [{ digest: null }, { browser_download_url: 'https://outro.example/x.exe' }, { name: 'outro.exe' }, { size: 0 }]) {
    publicar('v0.3.0', asset);
    const p = await consultar(buscar, onde, '0.2.0');
    assert.equal(p.nova, '0.3.0'); assert.equal(p.instalador, null);
  }
});
test('arquivo trocado, cortado ou maior é recusado', async () => {
  publicar('v0.3.0');
  const { instalador } = await consultar(buscar, onde, '0.2.0');
  const trocado = Buffer.from(exe); trocado[0] ^= 1;
  for (const [i, ruim] of [trocado, exe.subarray(1), Buffer.concat([exe, exe])].entries()) {
    corpo = ruim;
    await assert.rejects(baixarInstalador(buscar, instalador!, path.join(pasta, `ruim${i}.exe`)), /descartado/);
  }
  corpo = exe;
});

const publicado = async () => { publicar('v0.3.0'); corpo = exe; return (await consultar(buscar, onde, '0.2.0')).instalador!; };

test('uma atualização por vez: dois cliques, um download', async () => {
  let vezes = 0;
  const uma = umaPorVez(async () => { vezes++; await new Promise((r) => setTimeout(r, 20)); });
  await Promise.all([uma(), uma()]);
  assert.equal(vezes, 1);
  await uma();
  assert.equal(vezes, 2);
});
test('"Voltar" cancela: nada é executado depois', async () => {
  const agendada = new Agendada(), rodou: string[] = [];
  const destino = path.join(pasta, 'voltar.exe');
  await baixarInstalador(buscar, await publicado(), destino);
  agendada.agendar(destino, await publicado());
  agendada.cancelar();
  assert.equal(await agendada.executar(async (p) => { rodou.push(p); }), false);
  assert.deepEqual(rodou, []);
});
test('o SHA-256 é refeito na hora: arquivo alterado depois do download não é executado', async () => {
  const agendada = new Agendada(), rodou: string[] = [];
  const destino = path.join(pasta, 'depois.exe');
  const i = await publicado();
  await baixarInstalador(buscar, i, destino);
  agendada.agendar(destino, i);
  writeFileSync(destino, 'outra coisa');
  await assert.rejects(agendada.executar(async (p) => { rodou.push(p); }), ArquivoAlterado);
  assert.deepEqual(rodou, []);
  writeFileSync(destino, exe);
  agendada.agendar(destino, i);
  assert.equal(await agendada.executar(async (p) => { rodou.push(p); }), true);
  assert.deepEqual(rodou, [destino]);
  assert.equal(agendada.existe, false);
});
test('instalador que o sistema não deixa rodar, ou que para logo, vira erro', async () => {
  const falso = path.join(pasta, 'barrado.exe');
  writeFileSync(falso, 'não é um programa');
  await assert.rejects(async () => lancar(falso, []));
  await assert.rejects(lancar(process.execPath, ['-e', 'process.exit(2)'], 5000), /código 2/);
  await lancar(process.execPath, ['-e', ''], 5000);
});
test('pouco espaço em disco impede, com o motivo', async () => {
  const com = (bytes: number) => async () => ({ bavail: bytes, bsize: 1 });
  assert.match((await semEspaco(['C:\\x'], com(5e8)))!, /1,2 GB.*500 MB/);
  assert.equal(await semEspaco(['C:\\x'], com(ESPACO_MINIMO)), null);
});
test('caminhos de rede são reconhecidos e não são consultados', () => {
  for (const c of ['\\\\servidor\\pasta\\a.globolivre', '//servidor/pasta/a.globolivre', '\\\\?\\UNC\\servidor\\a.globolivre', '\\\\.\\UNC\\servidor\\a', '\\\\10.0.0.1\\c$\\a', '\\\\?\\GLOBALROOT\\Device\\Mup\\s\\a'])
    assert.ok(ehDeRede(c), c);
  for (const c of ['C:\\a.globolivre', '\\\\?\\C:\\a.globolivre', '\\\\.\\d:\\a', '\\\\?\\Volume{0000}\\a', '/home/a.globolivre']) assert.ok(!ehDeRede(c), c);
  const vistos: string[] = [];
  const existe = (c: string) => { vistos.push(c); return false; };
  assert.equal(existeSemTocarNaRede('\\\\servidor\\a.globolivre', existe), true);
  assert.equal(existeSemTocarNaRede('C:\\nao.globolivre', existe), false);
  assert.deepEqual(vistos, ['C:\\nao.globolivre']);
});
