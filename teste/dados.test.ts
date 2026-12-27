import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { podeSeguir } from '../electron/enderecos.ts';
import { escreverKml, htmlParaTexto, lerDados, LIMITE_LUGARES, paraKmz } from '../src/comum/dados.ts';
import { descendentes, erroUrlDados, escondidos, lerProjeto } from '../src/comum/projeto.ts';

const kml = (dentro: string, cab = '<?xml version="1.0" encoding="UTF-8"?>') => strToU8(`${cab}<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="urn:extensao"><Document><name>Doc</name>${dentro}</Document></kml>`);
const ponto = (n: string, extra = '') => `<Placemark><name>${n}</name>${extra}<Point><coordinates>-43.2,-22.9,10</coordinates></Point></Placemark>`;

test('KML: pastas, estilos, formas, furos e atributos', () => {
  const c = lerDados(kml(`
    <Style id="a"><IconStyle><color>ff0000ff</color></IconStyle><LineStyle><color>ff00ff00</color></LineStyle></Style>
    <StyleMap id="m"><Pair><key>normal</key><styleUrl>#a</styleUrl></Pair><Pair><key>highlight</key><styleUrl>#x</styleUrl></Pair></StyleMap>
    <Folder><name>F1</name><visibility>0</visibility><Folder><name>F2</name>${ponto('S&#227;o &amp; Jo&#xE3;o', '<styleUrl>#m</styleUrl>')}</Folder></Folder>
    <Placemark><name>L</name><styleUrl>#m</styleUrl><LineString><coordinates> -43,-22 -44 , -23,5
      -45,-24 </coordinates></LineString></Placemark>
    <Placemark><name>P</name><ExtendedData><Data name="altura"><value>12</value></Data><SchemaData><SimpleData name="uso">casa</SimpleData></SchemaData></ExtendedData>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>0,0 4,0 4,4 0,4 0,0</coordinates></LinearRing></outerBoundaryIs>
      <innerBoundaryIs><LinearRing><coordinates>1,1 2,1 2,2 1,1</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
    <Placemark><name>T</name><gx:Track><gx:coord>1 2 3</gx:coord><gx:coord>2 3 4</gx:coord></gx:Track></Placemark>
    <GroundOverlay/><GroundOverlay><name>x</name></GroundOverlay><NetworkLink><name>N</name><Link><href>b.kml?a=1&amp;b=2</href></Link></NetworkLink>`), 'x.kml');
  assert.equal(c.nome, 'Doc');
  const [f1, f2] = c.pastas; assert.equal(f1.visivel, false); assert.equal(f2.pai, f1.id);
  const por = (n: string) => c.lugares.find((l) => l.nome === n)!;
  assert.equal(por('São & João').pasta, f2.id); assert.equal(por('São & João').cor, '#FF0000');
  assert.deepEqual(por('L').pontos, [[-43, -22], [-44, -23], [-45, -24]]); assert.equal(por('L').cor, '#00FF00');
  assert.equal(por('P').pontos.length, 4); assert.equal(por('P').furos![0].length, 3); assert.deepEqual(por('P').atributos, { altura: '12', uso: 'casa' });
  assert.deepEqual(por('T').pontos, [[1, 2], [2, 3]]);
  assert.deepEqual(c.links.map((l) => l.href), ['b.kml?a=1&b=2']);
  assert.ok(c.avisos.some((a) => a.startsWith('Imagens sobre o terreno')));
});
test('KML: muitas entidades, outra codificação e sem Document', () => {
  const muitos = lerDados(kml(Array.from({ length: 3000 }, (_, i) => ponto(`A &amp; ${i}`, `<description>x &amp;lt; ${i}</description>`)).join('')), 'x.kml');
  assert.equal(muitos.lugares.length, 3000); assert.equal(muitos.lugares[2999].nome, 'A & 2999');
  const latin = Uint8Array.from(Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?><kml><Placemark><name>Água</name><Point><coordinates>1,2</coordinates></Point></Placemark></kml>`, 'latin1'));
  assert.equal(lerDados(latin, 'x.kml').lugares[0].nome, 'Água');
});
test('descrições viram texto, sem código', () => {
  assert.equal(htmlParaTexto('<b>Oi</b><script>alert(1)</script><br>a <a href="https://x.org/a">site</a><img src=x onerror=alert(1)>'), 'Oi\na site (https://x.org/a)');
  const de = (d: string) => lerDados(kml(ponto('a', `<description>${d}</description>`)), 'x').lugares[0].descricao;
  assert.equal(de('<![CDATA[<p>um</p><b>dois</b>]]>'), 'um\ndois'); assert.equal(de('&lt;i&gt;x&lt;/i&gt; y'), 'x y'); assert.equal(de('<b>solto</b><br>z'), 'solto\nz');
});
test('KMZ: abre o doc.kml e os KML de dentro', () => {
  const z = zipSync({ 'doc.kml': kml('<NetworkLink><name>I</name><Link><href>sub/b.kml</href></Link></NetworkLink>'), 'sub/b.kml': kml(ponto('dentro')), 'foto.png': new Uint8Array(9) });
  const c = lerDados(z, 'x.kmz'); assert.equal(c.lugares[0].nome, 'dentro'); assert.equal(c.links.length, 0);
  assert.throws(() => lerDados(zipSync({ 'a.txt': new Uint8Array(3) }), 'x.kmz'), /nenhum KML/);
  assert.throws(() => lerDados(z.slice(0, 60), 'x.kmz'), /danificado/);
});
test('GeoJSON: geometrias, nome, cor e atributos', () => {
  const f = (geometry: unknown, properties: unknown = {}) => ({ type: 'Feature', geometry, properties });
  const c = lerDados(strToU8(JSON.stringify({ type: 'FeatureCollection', features: [
    f({ type: 'Point', coordinates: [1, 2, 3] }, { Nome: 'P', altura: 9, 'marker-color': '#112233', vazio: null }),
    f({ type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }, { name: 'M' }),
    f({ type: 'GeometryCollection', geometries: [{ type: 'LineString', coordinates: [[0, 0], [1, 1]] }] }), f(null),
  ] })), 'dados.geojson');
  assert.equal(c.nome, 'dados'); assert.deepEqual(c.lugares.map((l) => l.nome), ['P', 'M (1)', 'M (2)', 'Lugar sem nome']);
  assert.equal(c.lugares[0].cor, '#112233'); assert.deepEqual(c.lugares[0].atributos, { Nome: 'P', altura: '9', 'marker-color': '#112233' });
  assert.equal(c.lugares[1].pontos.length, 3); assert.deepEqual(c.avisos, ['Itens sem posição válida']);
});
test('avisa em vez de posicionar errado', () => {
  const g = (o: object) => strToU8(JSON.stringify(o));
  assert.throws(() => lerDados(g({ type: 'Point', coordinates: [683000, 7460000] }), 'x'), /outro sistema de coordenadas/);
  assert.throws(() => lerDados(g({ type: 'Point', coordinates: [1, 2], crs: { properties: { name: 'urn:ogc:def:crs:EPSG::27700' } } }), 'x'), /não reconhecido/);
  assert.throws(() => lerDados(strToU8('<!DOCTYPE html><html></html>'), 'x'), /página da web/);
  assert.throws(() => lerDados(strToU8('oi'), 'x'), /não reconhecido/); assert.throws(() => lerDados(strToU8('{"a":'), 'x'), /danificado/);
  assert.throws(() => lerDados(strToU8('<gpx></gpx>'), 'x'), /não é um KML/);
  const muitos = lerDados(g({ type: 'MultiPoint', coordinates: Array(LIMITE_LUGARES + 5).fill([1, 2]) }), 'x');
  assert.equal(muitos.lugares.length, LIMITE_LUGARES); assert.match(muitos.avisos[0], /só os primeiros/);
});
test('exportar e abrir de novo preserva tudo', () => {
  const l = { id: '1', nome: 'A & <B>', descricao: 'a < b\n"c" & d', cor: '#12AB34', visivel: false, pasta: 'f', atributos: { 'k"': 'v & <w>' } };
  const p = { nome: 'P', pastas: [{ id: 'f', nome: 'F & G', pai: null, visivel: true }], ligacoes: [{ id: 'z', nome: 'L', url: 'https://x.org/a?b=1&c=2', intervalo: 5, visivel: true }],
    lugares: [{ ...l, tipo: 'ponto' as const, pontos: [[1.5, 2.25]] as [number, number][] },
      { ...l, id: '2', tipo: 'poligono' as const, pasta: null, pontos: [[0, 0], [4, 0], [4, 4]] as [number, number][], furos: [[[1, 1], [2, 1], [2, 2]]] as [number, number][][] }] };
  const c = lerDados(paraKmz(escreverKml(p)), 'x.kmz');
  assert.equal(c.pastas[0].nome, 'F & G'); assert.equal(c.links[0].href, p.ligacoes[0].url);
  for (const [i, x] of c.lugares.entries()) {
    const o = p.lugares.find((y) => y.tipo === x.tipo)!;
    assert.deepEqual({ ...x, id: '', pasta: x.pasta && 'f' }, { ...o, id: '' }, `lugar ${i}`);
  }
});
test('projeto: pastas, ligações e projetos antigos', () => {
  const base = { formato: 'globolivre-projeto', versao: 1, nome: 'P', mapas: [], camera: {} };
  const velho = lerProjeto({ ...base, lugares: [{ tipo: 'ponto', pontos: [[1, 2]] }] }); assert.equal(velho.lugares[0].pasta, null); assert.deepEqual(velho.pastas, []);
  const p = lerProjeto({ ...base, versao: 2, pastas: [{ id: 'a', pai: 'b' }, { id: 'b', pai: 'a' }, { id: 'c', pai: 'nada' }, { id: 'd', pai: 'c', visivel: false }],
    lugares: [{ id: 'l', tipo: 'ponto', pontos: [[1, 2]], pasta: 'd' }, { tipo: 'ponto', pontos: [[1, 2]], pasta: 'sumiu' }], ligacoes: [{ url: 'https://x.org/a.kml', intervalo: -4 }] });
  assert.equal(p.pastas[2].pai, null); assert.ok(p.pastas[0].pai === null || p.pastas[1].pai === null);
  assert.deepEqual([...descendentes(p.pastas, 'c')], ['c', 'd']); assert.deepEqual([...escondidos(p.pastas, p.lugares)], ['l']);
  assert.equal(p.lugares[1].pasta, null); assert.equal(p.ligacoes[0].intervalo, 0); assert.deepEqual(lerProjeto(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => lerProjeto({ ...base, ligacoes: [{ url: 'file:///c/x.kml' }] }), /ligados 1/); assert.ok(erroUrlDados('x.kml'));
});
test('links dentro de arquivos não alcançam a rede local', () => {
  const fora = 'https://dados.org/a.kml';
  for (const u of ['http://127.0.0.1/a', 'http://localhost:80/a', 'http://192.168.0.1/', 'http://10.0.0.1/', 'http://[::1]/', 'http://2130706433/', 'http://[::ffff:127.0.0.1]/', 'file:///c/a.kml', 'http://localhost./a', 'http://roteador/', 'http://100.64.0.1/', 'http://nas.lan/']) assert.equal(podeSeguir(u, fora), false, u);
  for (const u of ['https://outro.org/b.kml', 'https://data.landfire.gov/a', 'https://www.homedepot.com/a']) assert.ok(podeSeguir(u, fora), u);
  assert.ok(podeSeguir('http://192.168.0.5/b.kml', 'http://192.168.0.5/a.kml'));
  assert.ok(podeSeguir('http://localhost/a.kml', null)); assert.equal(podeSeguir('http://localhost/a.kml', 'arquivo:'), false);
});
