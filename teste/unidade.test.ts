import assert from 'node:assert/strict';
import test from 'node:test';
import { medir } from '../src/comum/medidas.ts';
import { erroUrlMapa, formatarAltura, formatarArea, formatarCoordenadas, formatarDistancia, lerCoordenadas, lerGraus, lerProjeto } from '../src/comum/projeto.ts';

const mapa = { id: 'a', nome: 'A', url: 'https://x.org/{z}/{x}/{y}.png', credito: '', nivelMax: 19, alfa: 1, visivel: true };
const base = { formato: 'globolivre-projeto', versao: 1, nome: 'P', mapas: [mapa], camera: {} };

test('recusa arquivos que não são projetos', () => {
  for (const v of [null, [], 'x', {}, { formato: 'outro', versao: 1 }]) assert.throws(() => lerProjeto(v), /não é um projeto/);
  assert.throws(() => lerProjeto({ ...base, versao: 2 }), /versão mais nova/);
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
