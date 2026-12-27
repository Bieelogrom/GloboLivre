// Amostras e valores esperados vêm de teste/amostras/gerar.py (GDAL, pyshp e PROJ), não do leitor testado.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import initSqlJs from 'sql.js';
import { lerIrmaos } from '../electron/irmaos.ts';
import { porCoordSys, porEpsg, porNome, porWkt, sistemaConhecido, SISTEMAS, SistemaDesconhecido } from '../src/comum/coordenadas.ts';
import { escreverKml, lerDados, paraKmz } from '../src/comum/dados.ts';
import { alturaDe } from '../src/comum/montagem.ts';
import { lerProjeto, type Posicao } from '../src/comum/projeto.ts';

const pasta = new URL('./amostras/', import.meta.url);
const ler = (nome: string) => new Uint8Array(readFileSync(new URL(nome, pasta)));
const ref = JSON.parse(readFileSync(new URL('referencia.json', pasta), 'utf8'));
const conjunto = (base: string, ...ext: string[]) => ext.map((e) => ({ nome: `${base}.${e}`, bytes: ler(`${base}.${e}`) }));
const sqlite = await initSqlJs();

/** Tolerância em graus: 1e-7 equivale a cerca de 1 cm. */
const perto = (obtido: number[], esperado: number[], tolerancia = 1e-7, rotulo = '') => {
  const d = Math.hypot(obtido[0] - esperado[0], obtido[1] - esperado[1]);
  assert.ok(d < tolerancia, `${rotulo} ${obtido} != ${esperado} (diferença ${d})`);
};
/** Os anéis podem começar em outro vértice ou correr no sentido contrário: compara os conjuntos de vértices. */
const mesmos = (obtido: Posicao[], esperado: Posicao[], tolerancia?: number) => {
  assert.equal(obtido.length, esperado.length);
  for (const e of esperado) perto(obtido.reduce((a, b) => (Math.hypot(a[0] - e[0], a[1] - e[1]) < Math.hypot(b[0] - e[0], b[1] - e[1]) ? a : b)), e, tolerancia);
};

test('conversão: cada sistema confere com o PROJ, por código EPSG, .prj, WKT e CoordSys', () => {
  // O GDAL grava SAD69(96) como datum WGS 84 no MapInfo e perde a origem falsa do Mercator regional: não servem de referência.
  const semMapInfo = new Set([5527, 5533, 5530, 5641]);
  for (const c of ref.projecoes) {
    assert.ok(sistemaConhecido(c.epsg), `EPSG ${c.epsg}`);
    const formas = [['EPSG', porEpsg(c.epsg)], ['.prj', porWkt(c.prj)], ['WKT', porWkt(c.wkt)], ['CoordSys', semMapInfo.has(c.epsg) ? porEpsg(c.epsg) : porCoordSys(c.coordsys)]] as const;
    for (const [nome, s] of formas) {
      assert.ok(s, `EPSG ${c.epsg} por ${nome}`);
      // A policônica do proj4 e a do PROJ usam séries diferentes: até 2e-7 grau (2 cm).
      perto(s.converter(c.x, c.y)!, [c.lon, c.lat], 2e-7, `EPSG ${c.epsg} por ${nome}`);
    }
  }
});

test('conversão: pontos de referência de outra fonte (GeographicLib)', () => {
  perto(porEpsg(31983)!.converter(500000, 10_000_000)!, [-45, 0]);
  perto(porEpsg(31983)!.converter(500000, 7456480.236)!, [-45, -23]);
  perto(porEpsg(29193)!.converter(500000, 7456471.447)!, [-45.0004378, -23.0004915]);
});

test('sistemas: lista para a tela e recusas', () => {
  for (const s of SISTEMAS) assert.ok(sistemaConhecido(s.epsg) && s.nome);
  assert.equal(new Set(SISTEMAS.map((s) => s.epsg)).size, SISTEMAS.length);
  assert.equal(sistemaConhecido(27700), false);
  assert.ok(porNome('urn:ogc:def:crs:EPSG::31983')); assert.ok(porNome('EPSG:4674')); assert.ok(porNome('urn:ogc:def:crs:OGC:1.3:CRS84'));
  const utm = ref.projecoes.find((c: { epsg: number }) => c.epsg === 31983).prj as string;
  // Projeção, parâmetro, datum ou meridiano desconhecidos: melhor perguntar do que posicionar errado.
  assert.equal(porWkt(utm.replace('Transverse_Mercator', 'Krovak')), null);
  assert.equal(porWkt(utm.replace('D_SIRGAS_2000', 'D_Pulkovo_1942')), null);
  assert.equal(porWkt(utm.replace('PRIMEM["Greenwich",0.0]', 'PRIMEM["Paris",2.337]')), null);
  assert.equal(porWkt(utm.replace('PARAMETER["False_Easting"', 'PARAMETER["Azimuth",10.0],PARAMETER["False_Easting"')), null);
  assert.equal(porWkt('lixo'), null); assert.equal(porWkt('PROJCS["x",'.repeat(5000)), null);
  assert.equal(porCoordSys('NonEarth Units "m" Bounds (0, 0) (1, 1)'), null);
  assert.equal(porCoordSys('Earth Projection 8, 1001, "m", 39, 0, 1, 7500000, 0'), null);
  assert.equal(porCoordSys('Earth Projection 2008, 104, "m", 0, 0, 1, 0, 0 Affine Units "m", 1, 0, 0, 0, 1, 0'), null);
  // Datum do usuário (999): os mesmos parâmetros do SAD69 dão o mesmo resultado.
  const custom = porCoordSys('Earth Projection 8, 999, 24, -67.35, 3.88, -38.22, "m", -45, 0, 0.9996, 500000, 10000000')!;
  perto(custom.converter(500000, 7456471.447)!, [-45.0004378, -23.0004915], 2e-6);
});

test('Shapefile: polígonos com furo e duas partes, atributos, acentos, altura e SAD69', () => {
  const c = lerDados(ler('predios.shp'), 'predios.shp', { extras: conjunto('predios', 'dbf', 'shx', 'prj', 'cpg') });
  assert.equal(c.nome, 'predios'); assert.deepEqual(c.avisos, []); assert.deepEqual(c.pastas, []);
  assert.deepEqual(c.lugares.map((l) => [l.tipo, l.nome, l.altura]), [['poligono', 'Torre São João', 42.5], ['poligono', 'Galpões (1)', undefined], ['poligono', 'Galpões (2)', undefined]]);
  mesmos(c.lugares[0].pontos, ref.predios.externo);
  mesmos(c.lugares[0].furos![0], ref.predios.furo);
  mesmos(c.lugares[2].pontos, ref.predios.segundo);
  assert.equal(c.lugares[0].atributos!.pisos, '12'); assert.equal(c.lugares[0].atributos!.nome, 'Torre São João');
});

test('Shapefile: linhas com Z, M, multiponto, linha apagada, cp850 pelo cabeçalho e sem .prj', () => {
  const ruas = lerDados(ler('ruas.shp'), 'ruas.shp', { extras: conjunto('ruas', 'dbf', 'prj', 'cpg') });
  assert.deepEqual(ruas.lugares.map((l) => [l.tipo, l.nome, l.pontos.length]), [['caminho', 'Rua A', 2], ['caminho', 'Rua B (1)', 2], ['caminho', 'Rua B (2)', 2]]);
  mesmos(ruas.lugares[0].pontos, ref.ruas);

  const antigo = lerDados(ler('antigo.shp'), 'antigo.shp', { extras: conjunto('antigo', 'dbf') });
  assert.deepEqual(antigo.lugares.map((l) => l.atributos), [{ NOME: 'Praça Sé', QUANDO: '2026-12-26' }, { NOME: 'Água Ímpar', VAZIO: '1.50' }]);
  assert.deepEqual(antigo.lugares.map((l) => l.pontos[0]), [[-46.5, -23.5], [-46.7, -23.7]]);
  assert.match(antigo.avisos[0], /não informa o sistema/);

  const postes = lerDados(ler('postes.shp'), 'postes.shp', { extras: conjunto('postes', 'dbf') });
  assert.deepEqual(postes.lugares.map((l) => [l.tipo, l.pontos[0], l.atributos!.id]), [['ponto', [-46.1, -23.1], '7'], ['ponto', [-46.2, -23.2], '7']]);
  const sozinho = lerDados(ler('postes.shp'), 'postes.shp');
  assert.ok(sozinho.avisos.some((a) => a.includes('sem o arquivo .dbf')));
});

test('Shapefile sem .prj em metros pergunta o sistema e aceita o informado', () => {
  const extras = conjunto('predios', 'dbf', 'cpg');
  assert.throws(() => lerDados(ler('predios.shp'), 'predios.shp', { extras }), (e) => e instanceof SistemaDesconhecido && /outro sistema de coordenadas/.test(e.message));
  assert.throws(() => lerDados(ler('predios.shp'), 'predios.shp', { extras, epsg: 27700 }), SistemaDesconhecido);
  mesmos(lerDados(ler('predios.shp'), 'predios.shp', { extras, epsg: 29193 }).lugares[0].pontos, ref.predios.externo);
  // O .prj do arquivo vale mais que o código informado.
  mesmos(lerDados(ler('predios.shp'), 'predios.shp', { extras: conjunto('predios', 'prj'), epsg: 31983 }).lugares[0].pontos, ref.predios.externo);
});

test('.zip: vários conjuntos, subpasta e extensões em maiúsculas; arquivos estragados', () => {
  const c = lerDados(ler('dois.zip'), 'dois.zip');
  assert.equal(c.nome, 'dois'); assert.deepEqual(c.pastas.map((p) => p.nome), ['predios', 'RUAS']);
  assert.equal(c.lugares.length, 6); mesmos(c.lugares.find((l) => l.nome === 'Rua A')!.pontos, ref.ruas);
  const shp = ler('predios.shp');
  assert.throws(() => lerDados(shp.slice(0, 40), 'x.shp'), /não reconhecido/);
  const cortado = lerDados(shp.slice(0, shp.length - 40), 'x.shp', { extras: conjunto('predios', 'prj', 'dbf') });
  assert.ok(cortado.avisos.some((a) => a.includes('cortado')));
  const mentiroso = shp.slice(); new DataView(mentiroso.buffer).setInt32(100 + 8 + 40, 2 ** 30, true); // nº de vértices absurdo
  assert.throws(() => lerDados(mentiroso, 'x.shp'), /danificado/);
  assert.throws(() => lerDados(zipSync({ 'a.tab': strToU8('!table\n') }), 'a.zip'), /tab/);
});

test('GeoPackage: uma pasta por tabela, cada uma no seu sistema', () => {
  const c = lerDados(ler('cidade.gpkg'), 'cidade.gpkg', { sqlite });
  assert.equal(c.nome, 'cidade'); assert.deepEqual(c.pastas.map((p) => p.nome), ['marcos', 'predios']);
  const [marcos, predios] = c.pastas.map((p) => c.lugares.filter((l) => l.pasta === p.id));
  mesmos(marcos.flatMap((l) => l.pontos), ref.marcos);
  assert.deepEqual(predios.map((l) => [l.nome, l.altura]), [['A', 15], ['B (1)', undefined], ['B (2)', undefined]]); // 2000 m não é prédio
  mesmos(predios[0].pontos, ref.predios.externo); mesmos(predios[0].furos![0], ref.predios.furo);
  assert.equal(predios[0].atributos!.fid, undefined); assert.deepEqual(c.avisos, ['Alturas acima de 1000 m (3280,84 pés) (o polígono entrou sem volume; o valor continua nos atributos) (2)']);
  const zip = lerDados(zipSync({ 'a/cidade.gpkg': ler('cidade.gpkg') }), 'x.zip', { sqlite });
  assert.equal(zip.lugares.length, c.lugares.length);
  assert.throws(() => lerDados(ler('cidade.gpkg').slice(0, 3000), 'x.gpkg', { sqlite }), /GeoPackage|danificado/);
});

test('GeoPackage com sistema indefinido pergunta', () => {
  const db = new sqlite.Database(ler('cidade.gpkg'));
  db.run("UPDATE gpkg_geometry_columns SET srs_id = 0 WHERE table_name = 'marcos'");
  const bytes = db.export(); db.close();
  assert.throws(() => lerDados(bytes, 'x.gpkg', { sqlite }), SistemaDesconhecido);
  assert.equal(lerDados(bytes, 'x.gpkg', { sqlite, epsg: 4618 }).lugares.length, 5);
});

test('MapInfo MIF/MID: SAD69, Córrego Alegre, acentos, aspas, furos e altura', () => {
  for (const nome of ['sad69', 'corrego']) {
    const c = lerDados(ler(`${nome}.mif`), `${nome}.mif`, { extras: conjunto(nome, 'mid') });
    assert.deepEqual(c.avisos, []); assert.deepEqual(c.lugares.map((l) => l.atributos!.Nome), ['Ação, "um"', 'dois']);
    c.lugares.forEach((l, i) => perto(l.pontos[0], ref[nome][i]));
  }
  const a = lerDados(ler('areas.mif'), 'areas.mif', { extras: conjunto('areas', 'mid') });
  assert.deepEqual(a.lugares.map((l) => [l.nome, l.altura]), [['com furo', 10], ['duas partes (1)', 7.5], ['duas partes (2)', 7.5]]);
  mesmos(a.lugares[0].pontos, ref.predios.externo); mesmos(a.lugares[0].furos![0], ref.predios.furo);
});

test('MapInfo: objetos variados, .mid ausente, .tab e arquivo estragado', () => {
  const mif = (dados: string) => strToU8(`Version 450\nCharset "WindowsLatin1"\nDelimiter ";"\nCoordSys Earth Projection 1, 104\nColumns 1\n nome Char(20)\nData\n\n${dados}`);
  const c = lerDados(mif(`Point -46 -23\n Symbol (35,0,12)\nLine -46 -23 -45 -22\nPline Multiple 2\n 2\n-46 -23\n-45 -23\n 2\n-44 -23\n-43 -23\n
Text "Region 9"\n -46 -23 -45 -22\n Label Line Simple -46 -23\nNone\nCollection 2\n Region 1\n 3\n0 0\n1 0\n1 1\n Pen (1,2,0)\n MultiPoint 2\n2 2\n3 3\nRect 5 5 6 6\n`),
    'x.mif', { extras: [{ nome: 'x.mid', bytes: strToU8('"a";\n"b"\n"c"\n"t"\n"n"\n"col"\n"r"\n') }] });
  assert.deepEqual(c.lugares.map((l) => [l.tipo, l.nome]), [['ponto', 'a'], ['caminho', 'b'], ['caminho', 'c (1)'], ['caminho', 'c (2)'],
    ['poligono', 'col (1)'], ['ponto', 'col (2)'], ['ponto', 'col (3)'], ['poligono', 'r']]);
  assert.deepEqual(c.avisos, ['Textos do MapInfo', 'Itens sem posição válida']);
  assert.ok(lerDados(mif('Point 1 2\n'), 'x.mif').avisos.some((a) => a.includes('.mid')));
  assert.throws(() => lerDados(mif('Region 1\n 999999999\n'), 'x.mif'), /danificado/);
  assert.throws(() => lerDados(mif('Pline 3\n 1 2\n'), 'x.mif'), /danificado/);
  assert.throws(() => lerDados(strToU8('!table\n!version 300\n'), 'x.tab'), /Interchange/);
});

test('GeoJSON: crs declarado ou informado é convertido', () => {
  const g = (o: object) => strToU8(JSON.stringify(o));
  const utm = { type: 'Point', coordinates: [500000, 7456480.236] };
  perto(lerDados(g({ ...utm, crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::31983' } } }), 'x').lugares[0].pontos[0], [-45, -23]);
  perto(lerDados(g(utm), 'x', { epsg: 31983 }).lugares[0].pontos[0], [-45, -23]);
  assert.throws(() => lerDados(g(utm), 'x'), SistemaDesconhecido);
  assert.throws(() => lerDados(g({ ...utm, crs: { properties: { name: 'urn:ogc:def:crs:EPSG::27700' } } }), 'x'), SistemaDesconhecido);
});

test('altura: atributos aceitos, projeto e KML ida e volta', () => {
  assert.equal(alturaDe({ HEIGHT: '12,5 m' }), 12.5); assert.equal(alturaDe({ alt_pred: '7.000000000e+000' }), 7); assert.equal(alturaDe({ building_h: '3' }), 3);
  for (const ruim of ['0', '-3', 'NaN', 'Infinity', '5000', '3 andares', '']) assert.equal(alturaDe({ height: ruim }), undefined, ruim);
  assert.equal(alturaDe({ elevation: '700' }), undefined);
  const base = { formato: 'globolivre-projeto', versao: 2, nome: 'P', mapas: [], camera: {} };
  const quadrado = [[-46, -23], [-45.9, -23], [-45.9, -22.9]];
  const p = lerProjeto({ ...base, lugares: [
    { tipo: 'poligono', nome: 'prédio', pontos: quadrado, furos: [[[-45.95, -22.99], [-45.94, -22.99], [-45.94, -22.98]]], altura: 33.5 },
    { tipo: 'poligono', pontos: quadrado, altura: -1 }, { tipo: 'poligono', pontos: quadrado, altura: 1e9 }, { tipo: 'ponto', pontos: quadrado, altura: 9 },
  ] });
  assert.deepEqual(p.lugares.map((l) => l.altura), [33.5, undefined, undefined, undefined]);
  const volta = lerDados(paraKmz(escreverKml(p)), 'x.kmz');
  assert.equal(volta.lugares[0].altura, 33.5); assert.deepEqual(volta.lugares[0].pontos, p.lugares[0].pontos);
  assert.deepEqual(volta.lugares[0].furos, p.lugares[0].furos); assert.equal(volta.lugares[0].atributos, undefined);
  assert.equal(volta.lugares[1].altura, undefined); assert.deepEqual(volta.avisos, []);
});

test('irmãos de um .shp: só mesmo nome, extensões conhecidas e dentro do limite', async (t) => {
  const d = await mkdtemp(path.join(tmpdir(), 'globolivre-'));
  t.after(() => rm(d, { recursive: true, force: true }));
  for (const n of ['A.shp', 'a.DBF', 'a.prj', 'a.txt', 'a.shp.xml', 'ab.dbf', 'x.mif', 'x.mid', 'y.tab', 'y.dat']) await writeFile(path.join(d, n), '123');
  const nomes = async (n: string) => (await lerIrmaos(path.join(d, n), 1000)).map((x) => x.nome).sort();
  assert.deepEqual(await nomes('A.shp'), ['a.DBF', 'a.prj']);
  assert.deepEqual(await nomes('x.mif'), ['x.mid']);
  assert.deepEqual(await nomes('y.tab'), []);
  await assert.rejects(() => lerIrmaos(path.join(d, 'A.shp'), 7), /100 MB/);
});
