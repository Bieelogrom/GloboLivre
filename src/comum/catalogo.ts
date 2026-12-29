import { enderecosLocais, temSegredo } from './enderecos.ts';
import { erroUrlMapa, metrosPorPixel, type Camera, type Mapa, type Projeto } from './projeto.ts';

export type MapaPronto = Omit<Mapa, 'id' | 'alfa' | 'visivel'> & {
  chave: string; resumo: string;
  detalhe?: { url: string; nivelMax: number }; // cobre o mapa de perto; onde for preto, não há imagem
};

// Só entram mapas cujos termos permitem uso em outros programas, com atribuição.
export const CATALOGO: MapaPronto[] = [
  {
    chave: 'nasa', nome: 'Satélite (NASA)', resumo: 'Do planeta inteiro até cidades e serras, sem ruas',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
    credito: 'Imagem: Blue Marble e Landsat WELD (1999), NASA EOSDIS GIBS', nivelMax: 8,
    detalhe: {
      url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/1999-12-01/GoogleMapsCompatible_Level12/{z}/{y}/{x}.jpg',
      nivelMax: 12,
    },
  },
  {
    chave: 'osm', nome: 'Ruas (OpenStreetMap)', resumo: 'Ruas, cidades e lugares do mundo todo',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    credito: '© colaboradores do OpenStreetMap', nivelMax: 19,
  },
  {
    chave: 'topo', nome: 'Topográfico (OpenTopoMap)', resumo: 'Curvas de nível, trilhas e montanhas',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    credito: '© colaboradores do OpenStreetMap, SRTM | Estilo: © OpenTopoMap (CC-BY-SA)', nivelMax: 17,
  },
];

/** Mapas do catálogo são reconhecidos pela URL, para projetos antigos também ganharem as melhorias. */
export const doCatalogo = (m: Mapa) => CATALOGO.find((c) => c.url === m.url);
export const creditoDe = (m: Mapa) => doCatalogo(m)?.credito ?? m.credito;

/** Verdadeiro quando a câmera passou do que os mapas visíveis conseguem mostrar. */
export function semMaisDetalhe(mapas: Mapa[], altura: number, lat: number): boolean {
  const visiveis = mapas.filter((m) => m.visivel && m.alfa >= 0.3);
  if (!visiveis.length) return false;
  const nivel = Math.max(...visiveis.map((m) => doCatalogo(m)?.detalhe?.nivelMax ?? m.nivelMax));
  const naTela = altura * 0.0015; // metros por pixel, aproximado, para uma janela comum
  return metrosPorPixel(nivel, lat) > naTela * 6;
}

export const novoMapa = (m: Omit<Mapa, 'id' | 'alfa' | 'visivel'>): Mapa => ({
  id: crypto.randomUUID(), nome: m.nome, url: m.url, credito: m.credito, nivelMax: m.nivelMax, alfa: 1, visivel: true,
});

const vista = (lon: number, lat: number, altura: number): Camera => ({ lon, lat, altura, direcao: 0, inclinacao: -90 });
export const LOCAIS: Record<string, { nome: string; camera: Camera }> = {
  brasil: { nome: 'Brasil', camera: vista(-52, -15, 6_500_000) },
  mundo: { nome: 'Mundo', camera: vista(-30, 5, 18_000_000) },
  saopaulo: { nome: 'São Paulo', camera: vista(-46.633, -23.55, 60_000) },
  rio: { nome: 'Rio de Janeiro', camera: vista(-43.2, -22.92, 50_000) },
  lisboa: { nome: 'Lisboa', camera: vista(-9.14, 38.72, 50_000) },
};

// Catálogo público de mapas da web (NextGIS QMS): tipos e conversão das respostas. Nada do que vem dele é confiável.

export type TipoBusca = 'todos' | 'tms' | 'wms';
export interface ItemCatalogo {
  id: number; nome: string; descricao: string; tipo: 'tms' | 'wms' | 'outro';
  situacao: 'funciona' | 'com-problema' | 'desconhecida';
}
export type MapaDoCatalogo = Omit<Mapa, 'id' | 'alfa' | 'visivel'>;
export interface DetalheCatalogo extends ItemCatalogo {
  fonte: string; licenca: string; licencaUrl: string; termosUrl: string; autor: string; // vazios quando o catálogo não informa
  taxas: string; restricoes: string; // o que o próprio serviço WMS declara; vazios quando não há
  area: [oeste: number, sul: number, leste: number, norte: number] | null;
  mapa: MapaDoCatalogo | null;
  motivo: string; // por que `mapa` é null; vazio quando há mapa
}
/** Um WMS ainda precisa da lista de camadas do próprio serviço, lida na janela (ver src/api.ts). */
export type DetalheBruto = DetalheCatalogo & { wms?: { url: string; camadas: string[] } };

export const POR_PAGINA = 20;
export const MAX_PAGINA = 500;

/** Serviços que restringem o uso fora dos próprios programas, ou cujos termos ainda não confirmamos (Esri). É a única lista: vale o domínio e o que há dentro dele. */
export const DOMINIOS_VETADOS = [
  'google.com', 'google.com.br', 'googleapis.com', 'googleusercontent.com', 'gstatic.com', 'ggpht.com',
  'google.cn', 'basemaps.arcgis.com', 'maptiles.arcgis.com', // do terceiro, só esses serviços
  'bing.com', 'bing.net', 'virtualearth.net',
  'yandex.ru', 'yandex.net', 'yandex.com', 'yandex.by', 'yandex.kz',
  'here.com', 'hereapi.com', 'apple-mapkit.com', 'ls.apple.com',
  'baidu.com', 'bdimg.com', 'amap.com', 'autonavi.com', '2gis.com',
  'arcgisonline.com', // os mapas de fundo da Esri; os servidores ArcGIS de outros órgãos continuam valendo
];
const vetado = (nome: string) => { const n = nome.replace(/\.+$/, ''); return DOMINIOS_VETADOS.some((d) => n === d || n.endsWith(`.${d}`)); };

type Bruto = Record<string, unknown>;
const objeto = (v: unknown): Bruto => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Bruto) : {});
const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ', copy: '©' };
/** Texto de uma linha, sem marcação nem caracteres de controle, com tamanho limitado. */
function limpo(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  const t = v.slice(0, max * 4).replace(/<[^<>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|apos|nbsp|copy);/g, (_, e: string) => ENTIDADES[e])
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.slice(0, max).replace(/[\ud800-\udbff]$/, '').trim();
}

const semMapa = (url: string): Projeto => ({ mapas: [{ url }], ligacoes: [] }) as unknown as Projeto;

/** Por que um endereço vindo do catálogo não pode ser usado, ou '' se pode. */
export function recusaDeEndereco(url: string): string {
  if (!url) return 'O catálogo não informa o endereço deste mapa.';
  if (url.length > 2000) return 'O endereço deste mapa é longo demais.';
  let u: URL;
  try { u = new URL(url.replace(/\{[^{}]*\}/g, '1')); } catch { return 'O endereço deste mapa não é válido.'; }
  if (!/^https?:$/.test(u.protocol)) return 'O endereço deste mapa não é http nem https.';
  if (u.username || u.password) return 'O endereço deste mapa leva usuário ou senha de outra pessoa.';
  if (temSegredo(url)) return 'O endereço deste mapa leva a chave de acesso de outra pessoa.';
  if (enderecosLocais(semMapa(url)).length) return 'O endereço deste mapa aponta para uma rede local.';
  // Também os endereços levados dentro de outro, como nos serviços intermediários.
  let dentro = url;
  try { dentro = decodeURIComponent(url); } catch { /* fica como veio */ }
  const nomes = [u.hostname, ...[...dentro.matchAll(/https?:\/\/(?:[^/?#@\s]*@)?([\w.-]+)/gi)].map((m) => m[1].toLowerCase())];
  if (nomes.some(vetado)) return 'Este serviço fica de fora do catálogo: não há confirmação de que o dono permita o uso em outros programas.';
  return '';
}

/** Endereço de página (licença, termos): só o que dá para abrir no navegador sem surpresa. */
function pagina(v: unknown): string {
  if (typeof v !== 'string' || v.length > 2000) return '';
  try {
    const u = new URL(v.trim());
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && !enderecosLocais(semMapa(u.href)).length ? u.href : '';
  } catch { return ''; }
}

export function lerItem(v: unknown): ItemCatalogo | null {
  const d = objeto(v);
  if (typeof d.id !== 'number' || !Number.isSafeInteger(d.id) || d.id <= 0) return null;
  return {
    id: d.id, nome: limpo(d.name, 120) || 'Mapa sem nome', descricao: limpo(d.desc, 500),
    tipo: d.type === 'tms' || d.type === 'wms' ? d.type : 'outro',
    situacao: d.cumulative_status === 'works' ? 'funciona' : d.cumulative_status === 'failed' || d.cumulative_status === 'problematic' ? 'com-problema' : 'desconhecida',
  };
}

/** `maximo`: quantos itens foram pedidos; o que passar disso é ignorado. */
export function lerLista(v: unknown, maximo = POR_PAGINA): { itens: ItemCatalogo[]; total: number } {
  const d = objeto(v);
  if (!Array.isArray(d.results)) throw new Error('O catálogo respondeu algo que o programa não entende.');
  const itens = d.results.slice(0, maximo).map(lerItem).filter((x) => x !== null);
  return { itens, total: typeof d.count === 'number' && Number.isSafeInteger(d.count) && d.count >= 0 ? d.count : itens.length };
}

const MERCATOR = [3857, 900913, 102100, 102113];

/** Retângulo que envolve a área informada, no formato "SRID=4326;POLYGON ((lon lat, ...))". */
function areaDe(v: unknown): DetalheCatalogo['area'] {
  if (typeof v !== 'string' || !v.startsWith('SRID=4326;') || v.length > 10_000) return null;
  const pares = [...v.slice(10).matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  if (pares.length < 3) return null;
  let [o, s, l, n] = [180, 90, -180, -90];
  for (const [x, y] of pares) { o = Math.min(o, x); l = Math.max(l, x); s = Math.min(s, y); n = Math.max(n, y); }
  return o >= -180 && l <= 180 && s >= -90 && n <= 90 && o < l && s < n ? [o, s, l, n] : null;
}

export function lerDetalhe(v: unknown): DetalheBruto {
  const d = objeto(v);
  const item = lerItem(d);
  if (!item) throw new Error('O catálogo respondeu algo que o programa não entende.');
  const url = typeof d.url === 'string' ? d.url.trim() : '';
  const detalhe: DetalheBruto = {
    ...item,
    fonte: limpo(d.copyright_text, 300), licenca: limpo(d.license_name, 120), licencaUrl: pagina(d.license_url),
    termosUrl: pagina(d.terms_of_use_url), autor: limpo(d.submitter_name, 120), area: areaDe(d.extent) ?? areaDe(d.boundary),
    taxas: '', restricoes: '', mapa: null, motivo: '',
  };
  const recusar = (motivo: string) => ({ ...detalhe, motivo });
  if (item.tipo === 'outro') return recusar('O programa só abre mapas TMS (XYZ) e WMS.');
  if (typeof d.epsg === 'number' ? !MERCATOR.includes(d.epsg) : item.tipo === 'tms')
    return recusar('Este mapa não informa a projeção dos mapas da web (EPSG:3857).');

  if (item.tipo === 'wms') {
    const camadas = typeof d.layers === 'string' ? d.layers.slice(0, 2000).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20) : [];
    const motivo = recusaDeEndereco(url);
    if (motivo) return recusar(motivo);
    if (!camadas.length) return recusar('O catálogo não informa a camada deste serviço.');
    return { ...detalhe, wms: { url, camadas } };
  }

  // Antes das trocas: em um texto enorme, elas custam ao quadrado do tamanho.
  if (url.length > 2000) return recusar('O endereço deste mapa é longo demais.');
  // {switch:a,b,c} é a escolha entre servidores iguais: fica o primeiro.
  let modelo = url.replace(/\{switch:([\w-]+)[^{}]*\}/gi, '$1');
  if (d.y_origin_top === false) modelo = modelo.replace(/\{y\}/g, '{-y}');
  const motivo = recusaDeEndereco(modelo);
  if (motivo) return recusar(motivo);
  if ((modelo.match(/\{[^{}]*\}/g) ?? []).some((c) => !/^\{(s|x|y|z|-y)\}$/.test(c)) || erroUrlMapa(modelo))
    return recusar('O endereço deste mapa usa um formato que o programa não abre.');
  const nivel = typeof d.z_max === 'number' && Number.isFinite(d.z_max) ? Math.round(Math.min(24, Math.max(0, d.z_max))) : 19;
  return { ...detalhe, mapa: { nome: item.nome, url: modelo, credito: credito(detalhe, modelo), nivelMax: nivel } };
}

const credito = (d: DetalheCatalogo, url: string) =>
  [d.fonte || `Mapa de ${new URL(url.replace(/\{[^{}]*\}/g, 'a')).hostname}`, d.licenca].filter(Boolean).join(' | ').slice(0, 300);

/** O que src/comum/wms.ts entrega, sem trazer para cá o leitor de XML. */
interface Camada { nome: string; credito: string; area: DetalheCatalogo['area'] }
export interface Servico<C extends Camada = Camada> { camadas: C[]; modelo(camada: C): string; taxas: string; restricoes: string }

/** Monta o mapa de um WMS com a lista de camadas que o próprio serviço respondeu. */
export function concluirWms<C extends Camada>(bruto: DetalheBruto, servico: Servico<C>): DetalheCatalogo {
  const { wms, ...resto } = bruto;
  if (!wms) return resto;
  const d = { ...resto, taxas: limpo(servico.taxas, 1000), restricoes: limpo(servico.restricoes, 1000) };
  const achadas = wms.camadas.map((n) => servico.camadas.find((c) => c.nome === n));
  if (achadas.some((c) => !c)) return { ...d, motivo: 'O serviço não oferece a camada do catálogo na projeção dos mapas da web (EPSG:3857).' };
  const primeira = achadas[0]!;
  const url = servico.modelo(primeira).replace(`&layers=${encodeURIComponent(primeira.nome)}&`, () => `&layers=${wms.camadas.map(encodeURIComponent).join(',')}&`);
  const motivo = recusaDeEndereco(url.replace('{bbox-epsg-3857}', '0')) || erroUrlMapa(url);
  if (motivo) return { ...d, motivo };
  const fonte = d.fonte || limpo(primeira.credito, 300);
  return { ...d, fonte, area: d.area ?? primeira.area, mapa: { nome: d.nome, url, credito: credito({ ...d, fonte }, url), nivelMax: 21 } };
}

export const PROCURA_CANCELADA = 'Procura cancelada.';
/**
 * Maior lista de camadas aceita quando o endereço vem do catálogo. Ela é lida de uma vez na janela: 10 MB (mais de
 * 10 mil camadas) levam perto de 1 s. O que a pessoa cola não passa por este limite (o IBGE tem 22 MB).
 */
export const MAX_CAPACIDADES = 10 * 1024 * 1024;

/**
 * `detalharMapa`: completa um WMS com a lista do serviço, um de cada vez. Um pedido novo de WMS faz o anterior falhar
 * como cancelado. `ler` baixa e lê a lista; o download do anterior é interrompido pelo processo principal.
 */
export function umWmsPorVez<C extends Camada>(
  detalhar: (id: number) => Promise<DetalheBruto>, ler: (url: string) => Promise<Servico<C>>, motivo: (e: unknown) => string,
): (id: number) => Promise<DetalheCatalogo> {
  let pedidos = 0, ultimoWms = 0;
  return async (id) => {
    const meu = ++pedidos;
    const bruto = await detalhar(id);
    const { wms, ...detalhe } = bruto;
    if (!wms) return detalhe;
    if (meu < ultimoWms) throw new Error(PROCURA_CANCELADA);
    ultimoWms = meu;
    let pronto: DetalheCatalogo;
    try { pronto = concluirWms(bruto, await ler(wms.url)); } catch (e) { pronto = { ...detalhe, motivo: motivo(e) }; }
    if (meu !== ultimoWms) throw new Error(PROCURA_CANCELADA);
    return pronto;
  };
}
