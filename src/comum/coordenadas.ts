// Sistemas de coordenadas: reconhece o que o arquivo declara (EPSG, WKT/.prj, CoordSys do MapInfo) e converte para WGS 84.
// Sem tela e sem rede. A matemática das projeções é do proj4 (MIT).
import proj4 from 'proj4';

/** O arquivo não diz em que sistema de coordenadas está: a tela pergunta e tenta de novo com o código EPSG. */
export class SistemaDesconhecido extends Error {}

/** Recebe x (leste ou longitude) e y (norte ou latitude); devolve graus em WGS 84, ou null se não der um ponto válido. */
export type Converter = (x: number, y: number) => [number, number] | null;
export interface Sistema { nome: string; graus: boolean; converter: Converter }

// ---------------------------------------------------------------- datums
// Parâmetros geocêntricos (translação em metros) de cada datum antigo para SIRGAS 2000, que aqui vale como WGS 84
// (diferença de centímetros). Fonte: base EPSG v12.029 (https://epsg.org), que reproduz os parâmetros oficiais do IBGE.
interface Datum { nome: string; proj: string }
const WGS84: Datum = { nome: 'WGS 84', proj: '+datum=WGS84' };
const GRS80 = (nome: string): Datum => ({ nome, proj: '+ellps=GRS80 +towgs84=0,0,0' });
const SIRGAS = GRS80('SIRGAS 2000');
// EPSG:15485 "SAD69 to SIRGAS 2000 (1)", precisão de 5 m; IBGE, resolução R.PR 1/2005. Elipsoide GRS 1967 modificado.
const SAD69: Datum = { nome: 'SAD69', proj: '+ellps=aust_SA +towgs84=-67.35,3.88,-38.22' };
// EPSG:5881 "SAD69(96) to SIRGAS 2000 (2)": mesmos parâmetros do IBGE.
const SAD69_96: Datum = { nome: 'SAD69(96)', proj: SAD69.proj };
// EPSG:6193 "Corrego Alegre 1970-72 to SIRGAS 2000 (2)", precisão de 5 m. Elipsoide Internacional 1924.
const CORREGO: Datum = { nome: 'Córrego Alegre 1970-72', proj: '+ellps=intl +towgs84=-206.05,168.28,-3.82' };

// ---------------------------------------------------------------- tabela EPSG
interface Definicao { nome: string; proj: string; graus: boolean }
const tabela = new Map<number, Definicao>();
const geografico = (epsg: number, d: Datum) => tabela.set(epsg, { nome: d.nome, proj: `+proj=longlat ${d.proj}`, graus: true });
const projetado = (epsg: number, nome: string, d: Datum, proj: string) => tabela.set(epsg, { nome, proj: `${proj} ${d.proj} +units=m`, graus: false });
const utm = (epsg: number, d: Datum, fuso: number, sul: boolean) =>
  projetado(epsg, `${d.nome} / UTM ${fuso}${sul ? 'S' : 'N'}`, d, `+proj=utm +zone=${fuso}${sul ? ' +south' : ''}`);
const faixa = (primeiro: number, d: Datum, de: number, ate: number, sul: boolean) => {
  for (let f = de; f <= ate; f++) utm(primeiro + f - de, d, f, sul);
};

geografico(4326, WGS84); geografico(4674, SIRGAS); geografico(4618, SAD69); geografico(5527, SAD69_96); geografico(4225, CORREGO);
faixa(32601, WGS84, 1, 60, false); faixa(32701, WGS84, 1, 60, true);
faixa(31965, SIRGAS, 11, 22, false); faixa(31977, SIRGAS, 17, 25, true); utm(5396, SIRGAS, 26, true); utm(6210, SIRGAS, 23, false); utm(6211, SIRGAS, 24, false);
utm(5463, SAD69, 17, false); faixa(29168, SAD69, 18, 22, false); faixa(29187, SAD69, 17, 25, true);
faixa(5875, SAD69_96, 18, 20, true); utm(5531, SAD69_96, 21, true); utm(5858, SAD69_96, 22, true); faixa(5533, SAD69_96, 23, 25, true);
faixa(22521, CORREGO, 21, 25, true);
const POLICONICA = '+proj=poly +lat_0=0 +lon_0=-54 +x_0=5000000 +y_0=10000000';
projetado(5880, 'SIRGAS 2000 / Policônica do Brasil', SIRGAS, POLICONICA);
projetado(29101, 'SAD69 / Policônica do Brasil', SAD69, POLICONICA);
projetado(5530, 'SAD69(96) / Policônica do Brasil', SAD69_96, POLICONICA);
projetado(5641, 'SIRGAS 2000 / Mercator do Brasil', SIRGAS, '+proj=merc +lat_ts=-2 +lon_0=-43 +x_0=5000000 +y_0=10000000');
projetado(10857, 'SIRGAS 2000 / Albers do Brasil', SIRGAS, '+proj=aea +lat_0=-12 +lon_0=-54 +lat_1=-2 +lat_2=-22 +x_0=5000000 +y_0=10000000');
const WEB_MERCATOR: Definicao = { nome: 'Web Mercator', proj: '+proj=merc +a=6378137 +b=6378137 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null', graus: false };
tabela.set(3857, WEB_MERCATOR);

export const sistemaConhecido = (epsg: number): boolean => tabela.has(epsg);

/** Os mais usados no Brasil, para a tela oferecer. `sistemaConhecido` aceita também os outros fusos. */
export const SISTEMAS: { epsg: number; nome: string }[] = [
  4674, 4326,
  31978, 31979, 31980, 31981, 31982, 31983, 31984, 31985, 31972, 31973, 31974, 31975, 31976,
  4618, 29188, 29189, 29190, 29191, 29192, 29193, 29194, 29195,
  4225, 22521, 22522, 22523, 22524, 22525,
  32718, 32719, 32720, 32721, 32722, 32723, 32724, 32725, 32618, 32619, 32620, 32621, 32622,
  5880, 29101, 3857,
].map((epsg) => ({ epsg, nome: tabela.get(epsg)!.nome }));

/** Há arquivos que contam a longitude de 0 a 360 (ou passam de 180 ao cruzar o antimeridiano): volta para ±180. */
export const normalizarLon = (lon: number) => (Math.abs(lon) > 180 && Math.abs(lon) <= 360 ? lon - Math.sign(lon) * 360 : lon);
const valido = (lon: number, lat: number) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;
/** Longitude e latitude em WGS 84 ou SIRGAS 2000 não precisam de conta nenhuma. */
export const semConversao: Converter = (x, y) => {
  const lon = normalizarLon(x);
  return valido(lon, y) ? [lon, y] : null;
};

function montar(d: Definicao): Sistema {
  if (d.proj === `+proj=longlat ${WGS84.proj}` || d.proj === `+proj=longlat ${SIRGAS.proj}`) return { nome: d.nome, graus: true, converter: semConversao };
  const t = proj4(d.proj, 'WGS84');
  return {
    nome: d.nome, graus: d.graus,
    converter: (x, y) => {
      const xx = d.graus ? normalizarLon(x) : x;
      if (!Number.isFinite(xx) || !Number.isFinite(y) || (d.graus && !valido(xx, y))) return null;
      try {
        const [lon, lat] = t.forward([xx, y]);
        return valido(lon, lat) ? [lon, lat] : null;
      } catch { return null; }
    },
  };
}

export function porEpsg(epsg: number): Sistema | null {
  const d = tabela.get(epsg);
  return d ? montar(d) : null;
}

/** "EPSG:31983", "urn:ogc:def:crs:EPSG::31983" ou o CRS84 do GeoJSON. */
export function porNome(nome: string): Sistema | null {
  if (/CRS:?84$/i.test(nome.trim())) return porEpsg(4326);
  const m = /EPSG:{1,2}(?:[\d.]+:)?(\d+)$/i.exec(nome.trim());
  return m ? porEpsg(Number(m[1])) : null;
}

// ---------------------------------------------------------------- WKT (.prj e GeoPackage)

interface NoWkt { chave: string; valores: (string | number | NoWkt)[] }

function arvore(t: string): NoWkt | null {
  const partes = t.slice(0, 20_000).match(/"(?:[^"]|"")*"|[[\](),]|[^\s[\](),"]+/g) ?? [];
  let i = 0;
  const no = (nivel: number): NoWkt | null => {
    const chave = partes[i++];
    if (nivel > 12 || !chave || !/^[A-Za-z]/.test(chave) || !/^[[(]$/.test(partes[i] ?? '')) return null;
    i++;
    const valores: NoWkt['valores'] = [];
    while (i < partes.length) {
      const p = partes[i];
      if (p === ']' || p === ')') { i++; return { chave: chave.toUpperCase(), valores }; }
      if (p === ',') i++;
      else if (p[0] === '"') { valores.push(p.slice(1, -1).replace(/""/g, '"')); i++; }
      else if (/^[[(]$/.test(partes[i + 1] ?? '')) { const f = no(nivel + 1); if (!f) return null; valores.push(f); }
      else { valores.push(Number.isFinite(Number(p)) ? Number(p) : p); i++; }
    }
    return null;
  };
  return no(0);
}
const filhos = (n: NoWkt, chave: string) => n.valores.filter((v): v is NoWkt => typeof v === 'object' && v.chave === chave);
const filho = (n: NoWkt, ...chaves: string[]) => chaves.flatMap((c) => filhos(n, c))[0] as NoWkt | undefined;
const simples = (t: unknown) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const numeros = (n: NoWkt) => n.valores.filter((v): v is number => typeof v === 'number');
const escreverWkt = (n: NoWkt): string =>
  `${n.chave}[${n.valores.map((v) => (typeof v === 'object' ? escreverWkt(v) : typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : v)).join(',')}]`;

function datumDoWkt(g: NoWkt): Datum | null {
  const d = filho(g, 'DATUM');
  if (!d) return null;
  const meridiano = filho(g, 'PRIMEM');
  if (meridiano && numeros(meridiano)[0] !== 0) return null;
  const nome = simples(d.valores[0]).replace(/^D(?=[A-Z])/, '');
  if (/^(WGS1984|WGS84|WORLDGEODETICSYSTEM1984)$/.test(nome)) return WGS84;
  if (/^(SIRGAS(2000)?|SISTEMADEREFERENCIAGEOCENTRICOPARAL?ASAMERICAS(2000)?)$/.test(nome)) return SIRGAS;
  if (/^(SOUTHAMERICAN(DATUM)?1969(96)?|SAD(19)?69(96)?)$/.test(nome)) return SAD69;
  if (/^CORREGOALEGRE(197072)?$/.test(nome)) return CORREGO;
  // NAD83 e ETRS89 ficam a menos de 2 m do WGS 84.
  if (/^(NORTHAMERICAN(DATUM)?1983|NAD83|ETRS(19)?89|EUROPEANTERRESTRIALREFERENCESYSTEM1989)$/.test(nome)) return GRS80(String(d.valores[0]));
  // Datum que não está na tabela só serve se o próprio arquivo trouxer a passagem para WGS 84.
  const elipsoide = filho(d, 'SPHEROID', 'ELLIPSOID'), passagem = filho(d, 'TOWGS84');
  if (!elipsoide || !passagem) return null;
  const [a, rf] = numeros(elipsoide), t = numeros(passagem);
  if (!(a > 6e6 && a < 7e6) || !(rf === 0 || rf > 250) || (t.length !== 3 && t.length !== 7)) return null;
  return { nome: String(d.valores[0]).slice(0, 80), proj: `+a=${a} ${rf ? `+rf=${rf}` : `+b=${a}`} +towgs84=${t.join(',')}` };
}

const METODOS: Record<string, string> = {
  TRANSVERSEMERCATOR: 'tmerc', GAUSSKRUGER: 'tmerc', MERCATOR: 'merc', MERCATOR1SP: 'merc', MERCATOR2SP: 'merc',
  LAMBERTCONFORMALCONIC: 'lcc', LAMBERTCONFORMALCONIC1SP: 'lcc', LAMBERTCONFORMALCONIC2SP: 'lcc',
  ALBERS: 'aea', ALBERSCONICEQUALAREA: 'aea', POLYCONIC: 'poly', LAMBERTAZIMUTHALEQUALAREA: 'laea',
};
const PARAMETROS: Record<string, string> = {
  FALSEEASTING: 'x_0', FALSENORTHING: 'y_0', CENTRALMERIDIAN: 'lon_0', LONGITUDEOFORIGIN: 'lon_0', LONGITUDEOFCENTER: 'lon_0',
  LATITUDEOFORIGIN: 'lat_0', LATITUDEOFCENTER: 'lat_0', CENTRALPARALLEL: 'lat_0', SCALEFACTOR: 'k_0',
  STANDARDPARALLEL1: 'lat_1', STANDARDPARALLEL2: 'lat_2',
};

function projecaoDoWkt(p: NoWkt, datum: Datum): Definicao | null {
  const metodo = simples(filho(p, 'PROJECTION')?.valores[0]);
  const nome = String(p.valores[0] ?? 'Sistema projetado').slice(0, 80);
  if (metodo === 'MERCATORAUXILIARYSPHERE' || /PSEUDOMERCATOR|WEBMERCATOR/.test(simples(nome))) return WEB_MERCATOR;
  const proj = METODOS[metodo];
  const unidade = filho(p, 'UNIT');
  const metros = unidade ? numeros(unidade)[0] : 1;
  if (!proj || !(metros > 0)) return null;
  const v: Record<string, number> = {};
  for (const par of filhos(p, 'PARAMETER')) {
    const chave = PARAMETROS[simples(par.valores[0])], valor = Number(par.valores[1]);
    if (!Number.isFinite(valor)) return null;
    if (chave) v[chave] = valor;
    else if (valor !== 0 && simples(par.valores[0]) !== 'AUXILIARYSPHERETYPE') return null; // parâmetro que mudaria a posição
  }
  v.x_0 = (v.x_0 ?? 0) * metros; v.y_0 = (v.y_0 ?? 0) * metros;
  if (proj === 'merc') {
    if (v.lat_1 !== undefined) { v.lat_ts = v.lat_1; delete v.lat_1; delete v.k_0; }
    delete v.lat_0;
  }
  if (proj === 'lcc') { v.lat_1 ??= v.lat_0; v.lat_2 ??= v.lat_1; v.lat_0 ??= v.lat_1; }
  const lista = Object.entries(v).map(([k, x]) => `+${k}=${x}`).join(' ');
  return { nome, graus: false, proj: `+proj=${proj} ${lista} ${datum.proj} +to_meter=${metros}` };
}

/** Entende o WKT dos .prj (ESRI e OGC) e das definições do GeoPackage. Null quando não há segurança. */
export function porWkt(wkt: string): Sistema | null {
  const r = arvore(wkt.replace(/^\uFEFF/, ''));
  if (!r) return null;
  const autoridade = filho(r, 'AUTHORITY', 'ID');
  if (autoridade && simples(autoridade.valores[0]) === 'EPSG') {
    const s = porEpsg(Number(autoridade.valores[1]));
    if (s) return s;
  }
  if (r.chave === 'COMPD_CS') { // horizontal + vertical: só a parte horizontal interessa
    const h = filho(r, 'PROJCS', 'GEOGCS');
    return h ? porWkt(escreverWkt(h)) : null;
  }
  const g = r.chave === 'GEOGCS' ? r : r.chave === 'PROJCS' ? filho(r, 'GEOGCS') : undefined;
  if (!g) return null;
  const datum = datumDoWkt(g);
  const angulo = filho(g, 'UNIT');
  if (!datum || (angulo && Math.abs(numeros(angulo)[0] - Math.PI / 180) > 1e-9)) return null;
  try {
    if (r.chave === 'GEOGCS') return montar({ nome: datum.nome, proj: `+proj=longlat ${datum.proj}`, graus: true });
    const d = projecaoDoWkt(r, datum);
    return d && montar(d);
  } catch { return null; }
}

// ---------------------------------------------------------------- CoordSys do MapInfo
// Ordem dos parâmetros e códigos de datum, elipsoide e unidade conforme a documentação do formato MIF, conferidos com
// o GDAL (ogr/ogrmitabspatialref.cpp, licença MIT). Para SAD69 e Córrego Alegre usamos os parâmetros EPSG/IBGE acima.
const DATUMS_MAPINFO: Record<number, Datum> = { 104: WGS84, 157: WGS84, 33: SIRGAS, 74: GRS80('NAD83'), 92: SAD69, 24: CORREGO };
const ELIPSOIDES_MAPINFO: Record<number, [number, number]> = {
  0: [6378137, 298.257222101], 2: [6378160, 298.25], 4: [6378388, 297], 21: [6378160, 298.247167427], 24: [6378160, 298.25], 28: [6378137, 298.257223563],
};
const UNIDADES_MAPINFO: Record<string, number> = { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, 'survey ft': 1200 / 3937, yd: 0.9144, in: 0.0254, nmi: 1852 };
// Código da projeção: método e parâmetros na ordem em que o MapInfo os escreve.
const PROJECOES_MAPINFO: Record<number, [string, string[]]> = {
  3: ['lcc', ['lon_0', 'lat_0', 'lat_1', 'lat_2', 'x_0', 'y_0']],
  8: ['tmerc', ['lon_0', 'lat_0', 'k_0', 'x_0', 'y_0']],
  9: ['aea', ['lon_0', 'lat_0', 'lat_1', 'lat_2', 'x_0', 'y_0']],
  10: ['merc', ['lon_0']],
  26: ['merc', ['lon_0', 'lat_ts']],
  27: ['poly', ['lon_0', 'lat_0', 'x_0', 'y_0']],
};

/** Texto depois de "CoordSys". Null quando há algo que não se sabe converter com segurança. */
export function porCoordSys(texto: string): Sistema | null {
  const m = /^\s*Earth\s+Projection\s+(.+?)(?:\s+Bounds\s*\(.*)?\s*$/is.exec(texto);
  if (!m || /\bAffine\b/i.test(texto)) return null;
  const campos = (m[1].slice(0, 500).match(/"[^"]*"|[^,\s][^,]*/g) ?? []).map((c) => c.trim().replace(/^"|"$/g, ''));
  let i = 0;
  const num = () => (campos[i] === undefined || campos[i] === '' ? NaN : Number(campos[i++]));
  const tipo = num() % 1000; // 1000 e 2000 somados indicam limites ou ajuste afim declarados à parte
  const codigo = num();
  let datum: Datum | undefined = DATUMS_MAPINFO[codigo];
  if (codigo === 999 || codigo === 9999) {
    const e = ELIPSOIDES_MAPINFO[num()], t = [num(), num(), num()];
    // No 9999, rotação, escala e meridiano só são aceitos zerados: o sentido das rotações varia entre programas.
    const resto = codigo === 9999 ? [num(), num(), num(), num(), num()] : [];
    if (e && t.every(Number.isFinite) && resto.every((x) => x === 0))
      datum = { nome: 'Datum do MapInfo', proj: `+a=${e[0]} +rf=${e[1]} +towgs84=${t.join(',')}` };
  }
  if (!datum) return null;
  if (tipo === 1) return montar({ nome: datum.nome, proj: `+proj=longlat ${datum.proj}`, graus: true });
  const projecao = PROJECOES_MAPINFO[tipo];
  const metros = UNIDADES_MAPINFO[(campos[i++] ?? '').toLowerCase()];
  if (!projecao || !metros) return null;
  if (codigo === 157 && tipo === 10) return porEpsg(3857);
  const v = projecao[1].map((nome) => [nome, num()] as const);
  if (v.some(([, x]) => !Number.isFinite(x))) return null;
  const lista = v.map(([k, x]) => `+${k}=${k === 'x_0' || k === 'y_0' ? x * metros : x}`).join(' ');
  return montar({ nome: `${datum.nome} (MapInfo ${tipo})`, graus: false, proj: `+proj=${projecao[0]} ${lista} ${datum.proj} +to_meter=${metros}` });
}
