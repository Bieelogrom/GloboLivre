import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enderecosLocais, semSegredo } from '../src/comum/enderecos.ts';
import { erroUrlMapa, lerProjeto } from '../src/comum/projeto.ts';
import { lerCapacidades, pareceWms, urlCapacidades } from '../src/comum/wms.ts';

const caixa = (o: number, s: number, l: number, n: number) =>
  `<EX_GeographicBoundingBox><westBoundLongitude>${o}</westBoundLongitude><eastBoundLongitude>${l}</eastBoundLongitude><southBoundLatitude>${s}</southBoundLatitude><northBoundLatitude>${n}</northBoundLatitude></EX_GeographicBoundingBox>`;
const servico = (camadas: string, formatos = ['image/png', 'image/jpeg']) => `<?xml version="1.0"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms">
<Service><Name>WMS</Name><Title>Mapas &amp; dados</Title><Fees>none</Fees><AccessConstraints>Só com crédito</AccessConstraints>
<ContactInformation><ContactPersonPrimary><ContactOrganization>Prefeitura Exemplo</ContactOrganization></ContactPersonPrimary></ContactInformation></Service>
<Capability><Request><GetMap>${formatos.map((f) => `<Format>${f}</Format>`).join('')}</GetMap></Request>${camadas}</Capability></WMS_Capabilities>`;
const arvore = `<Layer><Title>Raiz</Title><CRS>EPSG:4326</CRS><CRS>EPSG:900913</CRS>${caixa(-47, -24, -45, -23)}
  <Layer opaque="0"><Name>x:orto</Name><Title>Orto 2020</Title><Abstract>Foto &lt;aérea&gt;</Abstract></Layer>
  <Layer><Title>Grupo</Title><CRS>EPSG:3857</CRS><Layer opaque="1"><Name>base</Name><Title>Base</Title>${caixa(-10, -5, 10, 5)}<Attribution><Title>Outro autor</Title></Attribution></Layer></Layer>
</Layer>`;

test('reconhece endereços de WMS', () => {
  for (const u of ['https://a.org/geoserver/ows', 'https://a.org/wms/', 'http://a.org/cgi?map=/x.map&SERVICE=wms', 'https://a.org/arcgis/services/X/MapServer/WMSServer', 'https://a.org/wms?key=1', 'https://a.org/best/wms.cgi'])
    assert.ok(pareceWms(u), u);
  for (const u of ['https://a.org/{z}/{x}/{y}.png', 'https://a.org/wms?bbox={bbox-epsg-3857}', 'https://a.org/dados.kml', 'ftp://a.org/wms', 'a.org/wms', 'https://a.org/lawms2'])
    assert.ok(!pareceWms(u), u);
});

test('mantém os parâmetros próprios do endereço e troca os do pedido', () => {
  assert.equal(urlCapacidades(' https://a.org/cgi?map=/a%20b.map&Request=GetMap&LAYERS=z&Version=1.0&token=abc#x '),
    'https://a.org/cgi?map=/a%20b.map&token=abc&service=WMS&request=GetCapabilities');
  assert.equal(urlCapacidades('https://a.org/ows'), 'https://a.org/ows?service=WMS&request=GetCapabilities');
});

test('lê camadas com herança de sistema, área e crédito', () => {
  const s = lerCapacidades(servico(arvore), 'https://a.org/ows');
  assert.deepEqual([s.titulo, s.credito, s.taxas, s.restricoes], ['Mapas & dados', 'Prefeitura Exemplo', '', 'Só com crédito']);
  assert.deepEqual(s.camadas, [
    { nome: 'x:orto', titulo: 'Orto 2020', resumo: 'Foto <aérea>', credito: 'Prefeitura Exemplo', area: [-47, -24, -45, -23] },
    { nome: 'base', titulo: 'Base', resumo: '', credito: 'Outro autor', area: [-10, -5, 10, 5] },
  ]);
  const [orto, base] = s.camadas.map((c) => s.modelo(c));
  // Área limitada e não opaca: PNG transparente, mesmo sendo imagem. O código é o anunciado.
  assert.equal(orto, 'https://a.org/ows?service=WMS&version=1.3.0&request=GetMap&layers=x%3Aorto&styles=&crs=EPSG:900913&bbox={bbox-epsg-3857}&width=256&height=256&format=image%2Fpng&transparent=true');
  // Opaca, mas regional: o JPEG taparia de branco os outros mapas.
  assert.match(base, /&crs=EPSG:3857&.*format=image%2Fpng&transparent=true$/);
});

test('escolha do formato da imagem', () => {
  const pedido = (camada: string, formatos?: string[]) => {
    const s = lerCapacidades(servico(`<Layer><CRS>EPSG:3857</CRS>${camada}</Layer>`, formatos), 'https://a.org/ows');
    return new URLSearchParams(s.modelo(s.camadas[0]).split('?')[1]).get('format');
  };
  assert.equal(pedido(`<Name>satelite</Name>${caixa(-180, -90, 180, 90)}`), 'image/jpeg');
  assert.equal(pedido(`<Name>ruas</Name>${caixa(-180, -90, 180, 90)}`), 'image/png');
  // O formato misto só é pedido ao GeoServer, reconhecido pela prévia em OpenLayers que só ele anuncia como formato.
  assert.equal(pedido(`<Name>orto</Name>${caixa(-47, -24, -45, -23)}`, ['image/png', 'image/vnd.jpeg-png', 'text/html; subtype=openlayers']), 'image/vnd.jpeg-png');
  assert.equal(pedido(`<Name>orto</Name>${caixa(-47, -24, -45, -23)}`, ['image/png', 'image/vnd.jpeg-png']), 'image/png');
  assert.equal(pedido('<Name>ruas</Name>', ['image/jpeg']), 'image/jpeg');
  assert.equal(pedido(`<Name>ruas</Name>${caixa(-180, -90, 180, 90)}`, ['image/png', 'image/jpeg']), 'image/png');
  const opaca = (area: string) => {
    const s = lerCapacidades(servico(`<Layer><CRS>EPSG:3857</CRS>${caixa(-180, -90, 180, 90)}<Layer opaque="1"><Name>a</Name>${area}</Layer></Layer>`), 'https://a.org/ows');
    return { area: s.camadas[0].area, jpeg: s.modelo(s.camadas[0]).endsWith('format=image%2Fjpeg') };
  };
  assert.deepEqual(opaca(''), { area: [-180, -90, 180, 90], jpeg: true }); // sem área própria, vale a da mãe
  assert.deepEqual(opaca(caixa(-180.0001, -90.0001, 180.0001, 90.0001)), { area: [-180, -90, 180, 90], jpeg: true });
  assert.deepEqual(opaca(caixa(-47, -24, -45, -23)), { area: [-47, -24, -45, -23], jpeg: false });
  // Área declarada que não serve (cruza 180°, fora dos limites) não herda a da mãe.
  for (const ruim of [caixa(170, -20, -170, 0), caixa(0, -90, 360, 90), '<EX_GeographicBoundingBox/>'])
    assert.deepEqual(opaca(ruim), { area: null, jpeg: false }, ruim);
});

test('chaves no nome da camada ou no endereço são recusadas', () => {
  const s = lerCapacidades(servico('<Layer><CRS>EPSG:3857</CRS><Layer><Name>a{x}</Name></Layer><Layer><Name>b}</Name></Layer><Layer><Name>comum</Name></Layer></Layer>'), 'https://a.org/ows');
  assert.deepEqual([s.camadas.map((c) => c.nome), s.omitidas], [['comum'], 0]);
  assert.throws(() => lerCapacidades(servico('<Layer><CRS>EPSG:3857</CRS><Name>{z}</Name></Layer>'), 'https://a.org/ows'), /os nomes têm \{ ou \}/);
  for (const u of ['https://a.org/ows?map={x}', 'https://a.org/ows?map=%7Bx%7D', 'https://a.org/ows?k=%7d', 'https://a.org/{a}/ows'])
    assert.throws(() => urlCapacidades(u), /não pode ter \{ nem \}/, u);
  assert.equal(urlCapacidades('https://a.org/ows?layers={x}'), 'https://a.org/ows?service=WMS&request=GetCapabilities');
});

test('WMS 1.1.1, com DOCTYPE e vários códigos em um SRS', () => {
  const s = lerCapacidades(`<?xml version="1.0"?><!DOCTYPE WMT_MS_Capabilities SYSTEM "http://x.invalid/c.dtd" [<!ELEMENT VendorSpecificCapabilities EMPTY>]>
    <WMT_MS_Capabilities version="1.1.1"><Service><Title>Antigo</Title></Service><Capability><Request><GetMap><Format>image/png</Format></GetMap></Request>
    <Layer><SRS>EPSG:4326 EPSG:102100</SRS><Layer><Name>a</Name><Title>A</Title><LatLonBoundingBox minx="-50" miny="-30" maxx="-40" maxy="-20"/></Layer></Layer></Capability></WMT_MS_Capabilities>`, 'https://a.org/wms?map=m');
  assert.deepEqual(s.camadas[0].area, [-50, -30, -40, -20]);
  assert.match(s.modelo(s.camadas[0]), /^https:\/\/a\.org\/wms\?map=m&service=WMS&version=1\.1\.1&.*&srs=EPSG:102100&/);
});

test('recusa com frase clara o que não serve', () => {
  const erro = (x: string, frase: RegExp) => assert.throws(() => lerCapacidades(x, 'https://a.org/wms'), frase);
  erro(servico('<Layer><CRS>EPSG:4326</CRS><Name>a</Name></Layer>'), /EPSG:3857/);
  erro(servico('<Layer><CRS>EPSG:3857</CRS><Title>só grupo</Title></Layer>'), /nenhuma camada/);
  erro('<ServiceExceptionReport><ServiceException code="x">Serviço desligado</ServiceException></ServiceExceptionReport>', /recusou o pedido: Serviço desligado/);
  erro('<html><body>oi</body></html>', /não respondeu como um serviço WMS/);
  erro('', /não respondeu como um serviço WMS/);
  erro('<a>'.repeat(5000), /não respondeu como um serviço WMS/);
  erro(' '.repeat(50 * 1024 * 1024 + 1), /grande demais/);
});

test('entidades declaradas no arquivo não são expandidas e há limite de camadas e de texto', () => {
  const muitas = (n: number) => Array.from({ length: n }, (_, i) => `<Layer><Name>c${i}</Name></Layer>`).join('');
  const s = lerCapacidades(`<?xml version="1.0"?><!DOCTYPE x [<!ENTITY boom "BOOMBOOM">]>${servico(`<Layer><CRS>EPSG:3857</CRS><Layer><Name>a</Name><Title>&boom;</Title><Abstract>${'x'.repeat(9000)}</Abstract></Layer>${muitas(20_500)}</Layer>`).replace('<?xml version="1.0"?>', '')}`, 'https://a.org/wms');
  assert.equal(s.camadas[0].titulo, '&boom;');
  assert.equal(s.camadas[0].resumo.length, 500);
  assert.deepEqual([s.camadas.length, s.omitidas], [20_000, 501]);
});

test('o modelo vale como mapa do projeto, e as proteções de endereço o enxergam', () => {
  const s = lerCapacidades(servico(arvore), 'http://192.168.0.5/ows?token=segredo123');
  const url = s.modelo(s.camadas[0]);
  assert.equal(erroUrlMapa(url), null);
  const p = lerProjeto({ formato: 'globolivre-projeto', versao: 2, mapas: [{ id: 'a', url }] });
  assert.equal(p.mapas[0].url, url);
  assert.deepEqual(enderecosLocais(p), [url]);
  assert.ok(!semSegredo(url).includes('segredo123') && semSegredo(url).includes('{bbox-epsg-3857}'));
  assert.match(erroUrlMapa('https://a.org/wms?x=1')!, /\{z\}/);
});

// Recortes das capacidades que os dois serviços responderam (D-176).
const recorte = (raiz: string, formatos: string[], camada: string) => `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0" ${raiz} xmlns="http://www.opengis.net/wms">
<Service><Name>WMS</Name></Service>
<Capability><Request><GetMap>${formatos.map((f) => `<Format>${f}</Format>`).join('')}</GetMap></Request>
<Layer><CRS>EPSG:4326</CRS><CRS>EPSG:900913</CRS>${camada}</Layer></Capability></WMS_Capabilities>`;

test('GIBS (NASA) anuncia o formato misto e o recusa: não é pedido a ele', () => {
  const s = lerCapacidades(recorte('xmlns:ms="http://mapserver.gis.umn.edu/mapserver"',
    ['image/png', 'image/jpeg', 'application/vnd.google-earth.kml.xml', 'application/vnd.google-earth.kmz', 'image/png; mode=8bit', 'image/vnd.jpeg-png',
      'image/vnd.jpeg-png8', 'application/x-pdf', 'image/svg+xml', 'image/tiff', 'application/json'],
    `<Layer queryable="0" opaque="0" cascaded="0"><Name>BlueMarble_NextGeneration</Name><Title>BlueMarble_NextGeneration</Title><CRS>EPSG:3857</CRS>${caixa(-180, -90, 180, 90)}</Layer>`),
  'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi');
  assert.match(s.modelo(s.camadas[0]), /&format=image%2Fpng&transparent=true$/);
});

test('GeoSampa (GeoServer) continua com o formato misto', () => {
  const s = lerCapacidades(recorte('updateSequence="995"',
    ['image/png', 'application/atom+xml', 'application/vnd.google-earth.kmz', 'image/geotiff', 'image/gif', 'image/jpeg', 'image/png; mode=8bit', 'image/vnd.jpeg-png',
      'image/vnd.jpeg-png8', 'text/html; subtype=openlayers', 'text/html; subtype=openlayers2', 'text/html; subtype=openlayers3'],
    `<Layer queryable="1"><Name>geoportal:ORTO_RGB_2020</Name><Title>ORTO_RGB_2020</Title>${caixa(-47.47849807885537, -24.193763315491086, -45.773692681083574, -23.13781430354813)}</Layer>`),
  'https://raster.geosampa.prefeitura.sp.gov.br/geoserver/ows');
  assert.match(s.modelo(s.camadas[0]), /&format=image%2Fvnd\.jpeg-png&transparent=true$/);
});
