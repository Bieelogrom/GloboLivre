// Serviços de mapa WMS: reconhece o endereço, lê as capacidades e monta o modelo do pedido de cada camada.
// Sem tela e sem rede: roda na janela e nos testes.
import { XMLParser } from 'fast-xml-parser';
import { decodificar } from './montagem.ts';

export interface CamadaWms { nome: string; titulo: string; resumo: string; credito: string; area: [oeste: number, sul: number, leste: number, norte: number] | null }
export interface ServicoWms {
  titulo: string; credito: string; taxas: string; restricoes: string; camadas: CamadaWms[];
  /** Quantas camadas ficaram fora da lista por passar do limite; 0 no caso normal. */
  omitidas: number;
}

const MAX_XML = 50 * 1024 * 1024; // o serviço geral do IBGE passa de 23 MB, com mais de 10 mil camadas
const MAX_CAMADAS = 20_000;
const MAX_NIVEL = 30;
const MAX_URL = 2000; // o mesmo limite do endereço de um mapa no projeto
/** Códigos do mesmo sistema, o dos mapas da web; na ordem de preferência. */
const MERCATOR = ['EPSG:3857', 'EPSG:900913', 'EPSG:102100', 'EPSG:102113'];
/** Parâmetros que o programa escreve: os que vierem no endereço digitado são trocados. */
const DO_PEDIDO = new Set(['service', 'request', 'version', 'layers', 'styles', 'crs', 'srs', 'bbox', 'width', 'height', 'format', 'transparent', 'bgcolor', 'exceptions']);

const enderecoWeb = (url: string): URL | null => {
  try { const u = new URL(url.trim()); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; }
};

export function pareceWms(url: string): boolean {
  const u = enderecoWeb(url);
  if (!u || /\{z\}|\{bbox-epsg-3857\}/i.test(url)) return false;
  return [...u.searchParams].some(([n, v]) => n.toLowerCase() === 'service' && v.toLowerCase() === 'wms')
    || /\/(wms|ows)(\.(cgi|ashx|aspx|php|exe))?\/?$/i.test(u.pathname) || /wmsserver/i.test(u.pathname);
}

/** O endereço digitado, com os parâmetros próprios dele (map=, chave) e os pedidos informados. */
function comPedido(url: string, pedido: string): string {
  const u = enderecoWeb(url);
  if (!u) throw new Error('O endereço precisa começar com https:// ou http://.');
  u.hash = '';
  const base = u.href.split('?')[0];
  // Os parâmetros ficam como foram escritos.
  const proprios = u.search.slice(1).split('&').filter((p) => p && !DO_PEDIDO.has(p.split('=')[0].toLowerCase()));
  // O motor do globo desfaz a codificação das chaves (%7B vira { de novo) e as trataria como campo do modelo.
  if ([base, ...proprios].some((p) => /[{}]|%7[bd]/i.test(p)))
    throw new Error('O endereço do serviço não pode ter { nem } (nem %7B ou %7D). Confira o endereço digitado.');
  return `${base}?${[...proprios, pedido].join('&')}`;
}

export const urlCapacidades = (url: string): string => comPedido(url, 'service=WMS&request=GetCapabilities');

type No = Record<string, unknown>;
// Sem entidades declaradas no arquivo: só as cinco do XML e as numéricas, trocadas em `texto`.
const xml = new XMLParser({
  ignoreAttributes: false, removeNSPrefix: true, processEntities: false, parseTagValue: false, parseAttributeValue: false, trimValues: true,
  maxNestedTags: 100,
});

const lista = (v: unknown): unknown[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const no = (v: unknown): No => {
  const x = lista(v)[0];
  return x && typeof x === 'object' ? (x as No) : {};
};
const bruto = (v: unknown): string => {
  const x = lista(v)[0];
  return typeof x === 'string' ? x : x && typeof x === 'object' ? bruto((x as No)['#text']) : '';
};
const texto = (v: unknown, max = 200) => decodificar(bruto(v).slice(0, max * 2)).replace(/\s+/g, ' ').trim().slice(0, max);
/** Muitos servidores escrevem "none" quando não há taxa nem restrição. */
const aviso = (v: unknown) => { const t = texto(v, 1000); return /^(none|nenhuma?)\.?$/i.test(t) ? '' : t; };

/** Arredondamento de servidor, como -180.0001, é aparado; excesso maior invalida a área. */
const aparar = (v: number, max: number) => (Math.abs(v) > max && Math.abs(v) <= max + 0.01 ? Math.sign(v) * max : v);

/** `undefined`: a camada não declara área e vale a da mãe. `null`: declara uma que não serve (inclusive a que cruza 180°). */
function area(camada: No): CamadaWms['area'] | undefined {
  if (camada.EX_GeographicBoundingBox === undefined && camada.LatLonBoundingBox === undefined) return undefined;
  const novo = no(camada.EX_GeographicBoundingBox), antigo = no(camada.LatLonBoundingBox);
  const lados = camada.EX_GeographicBoundingBox !== undefined
    ? [novo.westBoundLongitude, novo.southBoundLatitude, novo.eastBoundLongitude, novo.northBoundLatitude]
    : [antigo['@_minx'], antigo['@_miny'], antigo['@_maxx'], antigo['@_maxy']];
  const [o, s, l, n] = lados.map((v, i) => aparar(Number(bruto(v) || NaN), i % 2 ? 90 : 180));
  return o >= -180 && l <= 180 && s >= -90 && n <= 90 && o < l && s < n ? [o, s, l, n] : null;
}

/**
 * Imagem em PNG pesa cerca de dez vezes mais que em JPEG, mas o JPEG pinta de branco o que está fora da camada
 * e taparia os mapas de baixo. Por isso ele só é usado quando a camada cobre o mundo todo (ou o PNG não existe).
 */
function formato(oferecidos: string[], c: CamadaWms, opaca: boolean): { tipo: string; transparente: boolean } {
  const tem = (f: string) => oferecidos.includes(f);
  // Formato do GeoServer: responde JPEG onde a imagem cobre tudo e PNG transparente nas bordas e fora. Outros programas
  // o anunciam e recusam (o GIBS, da NASA), por isso só vale com a prévia em OpenLayers, que o GeoServer lista entre os formatos.
  if (tem('image/vnd.jpeg-png') && oferecidos.some((f) => /^text\/html;\s*subtype=openlayers/.test(f))) return { tipo: 'image/vnd.jpeg-png', transparente: true };
  const imagem = /orto|ortho|imagem|imagery|sat[eé]lit|foto|photo|aerial|(^|[^a-z])rgb([^a-z]|$)/i.test(`${c.nome} ${c.titulo}`);
  const a = c.area;
  const mundoTodo = !!a && a[0] <= -179 && a[1] <= -60 && a[2] >= 179 && a[3] >= 60;
  if (tem('image/jpeg') && mundoTodo && (opaca || imagem)) return { tipo: 'image/jpeg', transparente: false };
  const tipo = ['image/png', 'image/jpeg', 'image/gif'].find(tem) ?? oferecidos.find((f) => f.startsWith('image/')) ?? 'image/png';
  return { tipo, transparente: tipo !== 'image/jpeg' };
}

export function lerCapacidades(conteudo: string, url: string): ServicoWms & { modelo(camada: CamadaWms): string } {
  if (conteudo.length > MAX_XML) throw new Error('A lista de camadas do serviço é grande demais (mais de 50 MB).');
  const naoEWms = () => new Error('O endereço não respondeu como um serviço WMS. Confira se ele está certo.');
  let d: No;
  try { d = xml.parse(conteudo) as No; } catch { throw naoEWms(); }
  const recusa = d.ServiceExceptionReport;
  if (recusa !== undefined) {
    const motivo = texto(no(recusa).ServiceException, 300);
    throw new Error(`O serviço recusou o pedido${motivo ? `: ${motivo}` : '.'}`);
  }
  const raiz = no(d.WMS_Capabilities ?? d.WMT_MS_Capabilities);
  const capacidade = no(raiz.Capability);
  if (!Object.keys(capacidade).length) throw naoEWms();
  const antiga = bruto(raiz['@_version']).startsWith('1.1');
  const versao = antiga ? '1.1.1' : '1.3.0';
  const servico = no(raiz.Service);
  const oferecidos = lista(no(no(capacidade.Request).GetMap).Format).map((f) => texto(f, 60).toLowerCase());
  const atribuicao = (c: No) => texto(no(c.Attribution).Title, 300);
  const creditoServico = atribuicao(no(capacidade.Layer)) || texto(no(no(servico.ContactInformation).ContactPersonPrimary).ContactOrganization, 300);

  const camadas: CamadaWms[] = [];
  const pedidos = new Map<string, { codigo: string; opaca: boolean }>();
  const vistas = new Set<string>();
  let comNome = 0, comChaves = 0, omitidas = 0;
  interface Herdado { codigos: Set<string>; area: CamadaWms['area']; credito: string }
  function visitar(v: unknown, mae: Herdado, nivel: number) {
    if (nivel > MAX_NIVEL) return;
    for (const item of lista(v)) {
      const c = no(item);
      // Sistemas, área e crédito valem também para as camadas filhas. Na 1.1.1, um SRS pode trazer vários códigos.
      const declarados = lista(antiga ? c.SRS : c.CRS).flatMap((x) => bruto(x).toUpperCase().split(/\s+/)).filter((x) => MERCATOR.includes(x));
      const propria = area(c);
      const herdado: Herdado = {
        codigos: declarados.length ? new Set([...mae.codigos, ...declarados]) : mae.codigos,
        area: propria === undefined ? mae.area : propria,
        credito: atribuicao(c) || mae.credito,
      };
      const nome = bruto(c.Name) && decodificar(bruto(c.Name)).trim();
      if (nome && nome.length <= 500) {
        comNome++;
        const codigo = MERCATOR.find((x) => herdado.codigos.has(x));
        // Com { ou }, o mapa abriria errado: a camada fica de fora.
        if (/[{}]/.test(nome)) comChaves++;
        else if (codigo && !vistas.has(nome)) {
          vistas.add(nome);
          if (camadas.length >= MAX_CAMADAS) omitidas++;
          else {
            pedidos.set(nome, { codigo, opaca: c['@_opaque'] === '1' || c['@_opaque'] === 'true' });
            camadas.push({ nome, titulo: texto(c.Title) || nome.slice(0, 200), resumo: texto(c.Abstract, 500), credito: herdado.credito, area: herdado.area });
          }
        }
      }
      visitar(c.Layer, herdado, nivel + 1);
    }
  }
  visitar(capacidade.Layer, { codigos: new Set(), area: null, credito: creditoServico }, 0);
  if (!camadas.length && comChaves && comChaves === comNome) throw new Error('Nenhuma camada deste serviço pode ser usada: os nomes têm { ou }.');
  if (!camadas.length)
    throw new Error(comNome ? 'Nenhuma camada deste serviço pode ser mostrada no globo: falta o sistema EPSG:3857.' : 'O serviço não oferece nenhuma camada.');

  return {
    titulo: texto(servico.Title) || 'Serviço WMS', credito: creditoServico, taxas: aviso(servico.Fees), restricoes: aviso(servico.AccessConstraints), camadas, omitidas,
    modelo(camada) {
      const p = pedidos.get(camada.nome);
      if (!p) throw new Error('Essa camada não é deste serviço.');
      const f = formato(oferecidos, camada, p.opaca);
      const modelo = comPedido(url, `service=WMS&version=${versao}&request=GetMap&layers=${encodeURIComponent(camada.nome)}&styles=`
        + `&${antiga ? 'srs' : 'crs'}=${p.codigo}&bbox={bbox-epsg-3857}&width=256&height=256&format=${encodeURIComponent(f.tipo)}`
        + (f.transparente ? '&transparent=true' : ''));
      if (modelo.length > MAX_URL) throw new Error('O endereço desta camada é longo demais para ser guardado no projeto.');
      return modelo;
    },
  };
}
