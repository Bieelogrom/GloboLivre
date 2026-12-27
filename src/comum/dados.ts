// Leitura dos arquivos de dados (KML, KMZ, GeoJSON, Shapefile, GeoPackage e MapInfo) e escrita de KML/KMZ.
// Sem tela e sem rede: roda em segundo plano e nos testes.
import { XMLParser } from 'fast-xml-parser';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { automatico } from './codificacao.ts';
import { normalizarLon, porEpsg, porNome, semConversao, SistemaDesconhecido, type Sistema } from './coordenadas.ts';
import { ehSqlite, lerGeopackage, type SqlJsStatic } from './geopackage.ts';
import { AVISO_TAB, ehMif, ehTab, lerMif } from './mapinfo.ts';
import { anel, COR, decodificar, decodificarUrl, htmlParaTexto, Montagem, type Conteudo } from './montagem.ts';
import { type Ligacao, type Lugar, type Pasta, type Posicao, type TipoLugar } from './projeto.ts';
import { ehShp, lerShapefile } from './shapefile.ts';
import { adicionar } from './vetores.ts';

export { htmlParaTexto };
export { juntar, LIMITE_LUGARES, LIMITE_PASTAS, LIMITE_VERTICES, type Conteudo, type LinkInterno } from './montagem.ts';

// Soma do que se descompacta. O leitor de XML usa cerca de 20 vezes o tamanho do texto em memória (medido: 100 MB de KML
// com pontos, 1,9 GB), por isso o KMZ tem o mesmo teto de um KML solto. Shapefile e GeoPackage são binários e compactos.
export const LIMITE_KML = 100 * 1024 * 1024;
export const LIMITE_ZIP = 200 * 1024 * 1024;
const MAX_ENTRADAS = 1000;
const MAX_NIVEL_PASTAS = 50;
type No = Record<string, unknown>;

const lista = (v: unknown): No[] => (v === undefined || v === '' ? [] : Array.isArray(v) ? v : [v]).filter((x): x is No => !!x && typeof x === 'object');
const txt = (v: unknown): string => {
  const x = Array.isArray(v) ? v[0] : v;
  if (typeof x === 'string') return x.trim();
  return x && typeof x === 'object' ? txt((x as No)['#text'] ?? '') : '';
};

function descricao(v: unknown): string {
  const bruto = txt(v);
  const i = bruto.indexOf('<![CDATA['), f = i < 0 ? -1 : bruto.indexOf(']]>', i + 9);
  return htmlParaTexto(f < 0 ? decodificar(bruto) : bruto.slice(i + 9, f));
}

// ---------------------------------------------------------------- KML

const xml = new XMLParser({
  ignoreAttributes: false, removeNSPrefix: true, htmlEntities: true, parseTagValue: false, parseAttributeValue: false, trimValues: true,
  stopNodes: ['*.description'], // pode conter HTML solto
  maxNestedTags: 1000,
});

/** `z` é a maior altitude escrita; `ruins`, os vértices incompletos ou fora do globo. */
function coordenadas(t: string): { pontos: Posicao[]; z: number; ruins: number } {
  const pontos: Posicao[] = [];
  let z = 0, ruins = 0;
  // Espaços em volta da vírgula são tolerados, mas uma quebra de linha encerra o vértice.
  for (const parte of t.replace(/[ \t]+/g, ' ').replace(/ ?, ?/g, ',').split(/\s+/)) {
    if (!parte) continue;
    const c = parte.split(',');
    const lon = c[0] && c[1] ? normalizarLon(Number(c[0])) : NaN, lat = c[1] ? Number(c[1]) : NaN;
    if (c.length > 3 && c.slice(3).some((x) => x)) ruins++;
    else if (Math.abs(lon) <= 180 && Math.abs(lat) <= 90) { pontos.push([lon, lat]); if (Number(c[2]) > z) z = Number(c[2]); }
    else ruins++;
  }
  return { pontos, z, ruins };
}
const cor = (kml: string): string | null => {
  const m = /^#?(?:[0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(kml);
  return m ? `#${m[3]}${m[2]}${m[1]}`.toUpperCase() : null;
};
const NAO_LIDOS: Record<string, string> = {
  GroundOverlay: 'Imagens sobre o terreno', ScreenOverlay: 'Imagens fixas na tela', PhotoOverlay: 'Fotos sobrepostas', Tour: 'Passeios',
};
type Estilos = Partial<Record<TipoLugar, string>>;
interface FormaKml { tipo: TipoLugar; pontos: Posicao[]; furos?: Posicao[][]; altura?: number }

/** O fechamento da raiz falta quando o arquivo foi cortado, mesmo que o resto pareça bem formado. */
function cortado(t: string): boolean {
  let fim = t.length;
  for (;;) {
    while (fim > 0 && /[\s\0]/.test(t[fim - 1])) fim--;
    if (!t.startsWith('-->', fim - 3)) break;
    const abre = t.lastIndexOf('<!--', fim - 3);
    if (abre < 0) break;
    fim = abre;
  }
  const ultima = t.slice(t.lastIndexOf('<', fim - 1), fim);
  const raiz = /<([A-Za-z_][\w.:-]*)/.exec(t.replace(/<!--[^]*?-->/g, ''))?.[1];
  return !raiz || !(ultima === `</${raiz}>` || (ultima.startsWith(`</${raiz}`) && !ultima.slice(raiz.length + 2, -1).trim()) || (ultima.startsWith(`<${raiz}`) && ultima.endsWith('/>')));
}

type Interno = (href: string, pai: string | null, nome: string, visivel: boolean) => boolean;

class LeitorKml {
  private estilos = new Map<string, Estilos>();
  private apelidos = new Map<string, string>();
  private m: Montagem;
  private interno: Interno;
  constructor(m: Montagem, interno: Interno) { this.m = m; this.interno = interno; }

  ler(texto: string, pai: string | null): string {
    let doc: No;
    try { doc = xml.parse(texto) as No; } catch { throw new Error('O KML está danificado e não pôde ser lido.'); }
    const raiz = lista(doc.kml)[0] ?? (doc.Document || doc.Folder || doc.Placemark ? doc : null);
    if (!raiz) throw new Error('O conteúdo não é um KML.');
    if (cortado(texto)) this.m.c.avisos.push('O KML está incompleto (falta o fechamento): o arquivo pode estar cortado e ter mais itens');
    this.juntarEstilos(raiz);
    this.recipiente(raiz, pai);
    return txt(lista(raiz.Document)[0]?.name) || txt(lista(raiz.Folder)[0]?.name);
  }

  private juntarEstilos(no: No) {
    for (const s of lista(no.Style)) if (s['@_id']) this.estilos.set(String(s['@_id']), this.estilo(s));
    for (const s of lista(no.StyleMap)) {
      const normal = lista(s.Pair).find((p) => txt(p.key) === 'normal');
      if (!s['@_id'] || !normal) continue;
      const direto = lista(normal.Style)[0];
      if (direto) this.estilos.set(String(s['@_id']), this.estilo(direto));
      else this.apelidos.set(String(s['@_id']), txt(normal.styleUrl).split('#').pop()!);
    }
    for (const t of ['Document', 'Folder']) for (const f of lista(no[t])) this.juntarEstilos(f);
  }
  private estilo(s: No): Estilos {
    const de = (nome: string) => cor(txt(lista(s[nome])[0]?.color)) ?? undefined;
    const linha = de('LineStyle');
    return { ponto: de('IconStyle'), caminho: linha, poligono: de('PolyStyle') ?? linha };
  }

  private recipiente(no: No, pai: string | null, nivel = 0) {
    for (const d of lista(no.Document)) this.recipiente(d, pai, nivel); // o documento em si não vira pasta
    for (const f of lista(no.Folder)) {
      if (nivel < MAX_NIVEL_PASTAS) this.recipiente(f, this.m.pasta(txt(f.name), pai, txt(f.visibility) !== '0'), nivel + 1);
      else {
        const aviso = `Há pastas além de ${MAX_NIVEL_PASTAS} níveis: os lugares delas ficaram na última pasta permitida`;
        if (!this.m.c.avisos.includes(aviso)) this.m.c.avisos.push(aviso);
        this.recipiente(f, pai, nivel);
      }
    }
    for (const p of lista(no.Placemark)) this.marcador(p, pai);
    for (const l of lista(no.NetworkLink)) {
      const href = txt((lista(l.Link)[0] ?? lista(l.Url)[0])?.href);
      const nome = txt(l.name) || 'Link de rede', visivel = txt(l.visibility) !== '0';
      if (href && !this.interno(href, pai, nome, visivel)) this.m.c.links.push({ nome, href, pasta: pai, visivel });
    }
    for (const [tag, nome] of Object.entries(NAO_LIDOS)) { const n = lista(no[tag]).length; if (n) this.m.falta(nome, n); }
  }

  private marcador(p: No, pasta: string | null) {
    const proprio = lista(p.Style)[0];
    const id = txt(p.styleUrl).split('#').pop()!;
    const estilo = { ...this.estilos.get(this.apelidos.get(id) ?? id), ...(proprio && Object.fromEntries(Object.entries(this.estilo(proprio)).filter(([, v]) => v))) };
    const atributos: Record<string, string> = {};
    for (const e of lista(p.ExtendedData)) {
      for (const d of lista(e.Data)) atributos[String(d['@_name'] ?? '')] = txt(d.value);
      for (const s of lista(e.SchemaData)) for (const d of lista(s.SimpleData)) atributos[String(d['@_name'] ?? '')] = txt(d);
    }
    const formas: FormaKml[] = [];
    this.geometria(p, formas);
    if (!formas.length) { this.m.falta('Itens sem posição válida'); return; }
    const nome = txt(p.name) || 'Lugar sem nome';
    formas.forEach((f, i) => this.m.lugar({
      ...f, pasta, nome: (formas.length > 1 ? `${nome} (${i + 1})` : nome).slice(0, 120), descricao: descricao(p.description),
      cor: estilo[f.tipo] ?? COR, visivel: txt(p.visibility) !== '0', ...(Object.keys(atributos).length && { atributos }),
    }));
  }

  private geometria(no: No, saida: FormaKml[], nivel = 0) {
    if (nivel > 20) { this.m.falta('Geometrias aninhadas demais'); return; }
    const altura = (g: No) => { if (/absolute|relative/.test(txt(g.altitudeMode))) this.m.falta('Alturas acima do chão (tudo foi posto no terreno)'); };
    const ler = (v: unknown) => {
      const c = coordenadas(txt(v));
      if (c.ruins) this.m.falta('Coordenadas inválidas ou incompletas', c.ruins);
      return c;
    };
    for (const g of lista(no.Point)) { const { pontos } = ler(g.coordinates); if (pontos.length) saida.push({ tipo: 'ponto', pontos: [pontos[0]] }); altura(g); }
    for (const t of ['LineString', 'LinearRing']) for (const g of lista(no[t])) {
      const { pontos } = ler(g.coordinates); if (pontos.length > 1) saida.push({ tipo: 'caminho', pontos }); altura(g);
    }
    for (const g of lista(no.Polygon)) {
      let z = 0;
      const aneis = (v: unknown) => lista(v).flatMap((b) => lista(b.LinearRing)).map((r) => {
        const c = ler(r.coordinates);
        z = Math.max(z, c.z);
        return anel(c.pontos);
      }).filter((r) => r.length > 2);
      const [fora] = aneis(g.outerBoundaryIs);
      // Erguido a partir do chão: é um prédio, e a altitude dos vértices é a altura dele.
      const predio = txt(g.extrude) === '1' && txt(g.altitudeMode) === 'relativeToGround' && z > 0 ? z : undefined; // o limite é conferido na montagem
      const furos = aneis(g.innerBoundaryIs);
      if (fora) saida.push({ tipo: 'poligono', pontos: fora, ...(furos.length && { furos }), ...(predio !== undefined && { altura: predio }) });
      if (predio === undefined) altura(g);
    }
    for (const g of [...lista(no.Track), ...lista(no.MultiTrack).flatMap((x) => lista(x.Track))]) {
      const brutos = Array.isArray(g.coord) ? g.coord : [g.coord];
      const p = brutos.map((x) => txt(x).split(/\s+/)).flatMap((c): Posicao[] => {
        const q = c.length > 1 ? semConversao(Number(c[0]), Number(c[1])) : null;
        if (!q) this.m.falta('Coordenadas inválidas ou incompletas');
        return q ? [q] : [];
      });
      if (p.length > 1) saida.push({ tipo: 'caminho', pontos: p });
    }
    if (no.Model !== undefined) this.m.falta('Modelos 3D', lista(no.Model).length || 1);
    for (const g of lista(no.MultiGeometry)) this.geometria(g, saida, nivel + 1);
  }
}

function textoXml(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const nome = /encoding\s*=\s*["']([\w-]+)/i.exec(strFromU8(b.subarray(0, 200), true))?.[1];
  if (nome) try { return new TextDecoder(nome).decode(b); } catch { /* nome desconhecido: descobre como se não houvesse */ }
  return automatico(b); // UTF-8; se não for, Windows-1252
}

/** Abre um .zip ou .kmz só nas entradas pedidas, com limite de quantidade e de tamanho. */
function descompactar(bytes: Uint8Array, quero: (nome: string) => boolean, tipo: 'KMZ' | 'arquivo .zip'): Record<string, Uint8Array> {
  let total = 0, entradas = 0;
  let recusa = '';
  try {
    return unzipSync(bytes, { filter: (f) => {
      if (!quero(f.name)) return false;
      // Sem compressão, o que se copia é `size`; o tamanho declarado pode mentir.
      total += Math.max(f.originalSize, f.size);
      if (++entradas > MAX_ENTRADAS) recusa = `O ${tipo} tem mais de ${MAX_ENTRADAS.toLocaleString('pt-BR')} arquivos para ler.`;
      else if (total > (tipo === 'KMZ' ? LIMITE_KML : LIMITE_ZIP)) recusa = `O ${tipo} é grande demais.`;
      if (recusa) throw new Error(recusa);
      return true;
    } });
  } catch { throw new Error(recusa || `O ${tipo} está danificado e não pôde ser aberto.`); }
}

/** Nomes das entradas, sem descompactar nada. */
function entradasDe(bytes: Uint8Array): string[] {
  const nomes: string[] = [];
  try { unzipSync(bytes, { filter: (f) => { if (nomes.length < 20_000) nomes.push(f.name); return false; } }); } catch { /* quem descompactar avisa */ }
  return nomes;
}

function lerKmz(bytes: Uint8Array, m: Montagem): void {
  const arquivos = descompactar(bytes, (n) => /\.kml$/i.test(n), 'KMZ');
  const nomes = Object.keys(arquivos);
  const principal = nomes.find((n) => n.toLowerCase() === 'doc.kml') ?? nomes.find((n) => !n.includes('/')) ?? nomes[0];
  if (!principal) throw new Error('O KMZ não tem nenhum KML dentro.');
  const lidos = new Set<string>();
  const ler = (nome: string, pai: string | null): string => {
    lidos.add(nome);
    const pastaAtual = nome.slice(0, nome.lastIndexOf('/') + 1);
    return new LeitorKml(m, (href, p, titulo, visivel) => {
      if (/^[a-z]+:/i.test(href)) return false;
      let alvo: string;
      try { alvo = decodificarUrl(new URL(href, `x://x/${pastaAtual}`).pathname.slice(1)); } catch { return false; }
      if (!Object.hasOwn(arquivos, alvo)) alvo = pastaAtual + href; // nome com "%", "#" ou "?" escrito sem codificar
      if (!Object.hasOwn(arquivos, alvo)) return false;
      if (!lidos.has(alvo)) ler(alvo, visivel ? p : m.pasta(titulo, p, false));
      return true;
    }).ler(textoXml(arquivos[nome]), pai);
  };
  m.c.nome = ler(principal, null);
  let sobras = 0;
  for (const n of nomes) {
    if (lidos.has(n)) continue;
    if (n.includes('/')) sobras++;
    else ler(n, m.pasta(n.replace(/\.kml$/i, ''), null));
  }
  if (sobras) m.falta('Arquivos KML dentro do KMZ que nada aponta', sobras);
}

// ------------------------------------------- Shapefile, GeoPackage e MapInfo

export interface Arquivo { nome: string; bytes: Uint8Array }
export interface Opcoes {
  /** Sistema informado pela pessoa, para o que não traz um. */
  epsg?: number;
  /** Arquivos irmãos de um .shp ou .mif escolhido no computador. */
  extras?: Arquivo[];
  /** Necessário para GeoPackage; é carregado só quando há um. */
  sqlite?: SqlJsStatic;
}

const DE_VETOR = /\.(shp|shx|dbf|prj|cpg|mif|mid|tab|gpkg)$/i;
export const precisaSqlite = (bytes: Uint8Array) =>
  ehSqlite(bytes) || (bytes[0] === 0x50 && bytes[1] === 0x4b && entradasDe(bytes).some((n) => /\.gpkg$/i.test(n)));

function geopackage(bytes: Uint8Array, m: Montagem, o: Opcoes) {
  if (!o.sqlite) throw new Error('O leitor de GeoPackage não está disponível.');
  lerGeopackage(bytes, o.sqlite, m, o.epsg);
}

const semExtensao = (n: string) => n.replace(/\.[^./\\]*$/, '');

/** Lê todos os conjuntos de um grupo de arquivos (o conteúdo de um .zip, ou um arquivo solto e seus irmãos). */
function lerVetores(arquivos: Arquivo[], m: Montagem, o: Opcoes): void {
  const porCaminho = new Map(arquivos.map((a) => [a.nome.toLowerCase(), a.bytes]));
  const irmao = (nome: string, ext: string) => porCaminho.get(`${semExtensao(nome)}.${ext}`.toLowerCase());
  const principais = arquivos.filter((a) => /\.(shp|mif|gpkg)$/i.test(a.nome) && !/(^|\/)(__MACOSX\/|\._)/.test(a.nome))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  // Um .tab sem o .mif correspondente não é lido: diz por quê.
  const tabs = arquivos.filter((a) => /\.tab$/i.test(a.nome) && !irmao(a.nome, 'mif') && !irmao(a.nome, 'shp'));
  if (!principais.length) throw new Error(tabs.length ? AVISO_TAB : 'Não há Shapefile, GeoPackage nem MapInfo (.mif) para ler.');
  if (tabs.length) m.c.avisos.push(`${tabs.length > 1 ? `${tabs.length} tabelas .tab não foram lidas` : 'Uma tabela .tab não foi lida'}. ${AVISO_TAB}`);
  for (const a of principais) {
    if (m.esgotada) break;
    const nome = semExtensao(a.nome.split('/').pop()!);
    if (/\.gpkg$/i.test(a.nome)) { geopackage(a.bytes, m, o); continue; }
    const c = /\.shp$/i.test(a.nome)
      ? lerShapefile({ nome, shp: a.bytes, dbf: irmao(a.nome, 'dbf'), prj: irmao(a.nome, 'prj'), cpg: irmao(a.nome, 'cpg') }, m)
      : lerMif(nome, a.bytes, irmao(a.nome, 'mid'), m);
    adicionar(m, c, principais.length > 1 ? m.pasta(nome, null) : null, o.epsg);
  }
}

// ------------------------------------------------------------ GeoJSON

function lerGeojson(texto: string, m: Montagem, epsg: number | undefined): void {
  let d: No;
  try { d = JSON.parse(texto) as No; } catch { throw new Error('O arquivo JSON está danificado e não pôde ser lido.'); }
  const elementos = d.type === 'FeatureCollection' ? lista(d.features) : d.type === 'Feature' ? [d] : d.coordinates || d.geometries ? [{ geometry: d }] : null;
  if (!elementos) throw new Error('O arquivo não é um GeoJSON.');
  if (typeof d.name === 'string') m.c.nome = d.name.slice(0, 120);
  const declarado = d.crs ? String((d.crs as { properties?: { name?: unknown } }).properties?.name ?? '') : null;
  let sistema: Sistema | null = declarado === null ? null : porNome(declarado);
  if (!sistema && epsg !== undefined) {
    sistema = porEpsg(epsg);
    if (!sistema) throw new SistemaDesconhecido(`O código EPSG ${epsg} não está entre os sistemas que o GloboLivre converte.`);
  }
  if (!sistema && declarado !== null) throw new SistemaDesconhecido(`Este GeoJSON usa um sistema de coordenadas não reconhecido (${declarado.slice(0, 80)}). Informe o código EPSG.`);
  const converter = sistema?.converter ?? semConversao;
  let fora = 0;
  const pos = (v: unknown): Posicao | null => {
    const [x, y] = Array.isArray(v) ? v as unknown[] : [];
    const p = typeof x === 'number' && typeof y === 'number' ? converter(x, y) : null;
    if (!p) fora++;
    return p;
  };
  const linha = (v: unknown) => (Array.isArray(v) ? v : []).map(pos).filter((p) => p !== null);
  for (const f of elementos as No[]) {
    if (m.esgotada) break;
    const prop = (f.properties && typeof f.properties === 'object' ? f.properties : {}) as No;
    const formas: { tipo: TipoLugar; pontos: Posicao[]; furos?: Posicao[][] }[] = [];
    const geometria = (g: No | null | undefined, nivel = 0) => {
      if (!g || nivel > 20) return;
      const c = g.coordinates as unknown[];
      const ponto = (v: unknown) => { const p = pos(v); if (p) formas.push({ tipo: 'ponto', pontos: [p] }); };
      const caminho = (v: unknown) => { const p = linha(v); if (p.length > 1) formas.push({ tipo: 'caminho', pontos: p }); };
      const poligono = (v: unknown) => {
        const [externo, ...furos] = (Array.isArray(v) ? v : []).map((r) => anel(linha(r)));
        if (externo?.length > 2) formas.push({ tipo: 'poligono', pontos: externo, ...(furos.length && { furos: furos.filter((r) => r.length > 2) }) });
      };
      const cada = (h: (v: unknown) => void) => { if (Array.isArray(c)) c.forEach(h); };
      if (g.type === 'Point') ponto(c); else if (g.type === 'MultiPoint') cada(ponto);
      else if (g.type === 'LineString') caminho(c); else if (g.type === 'MultiLineString') cada(caminho);
      else if (g.type === 'Polygon') poligono(c); else if (g.type === 'MultiPolygon') cada(poligono);
      else if (g.type === 'GeometryCollection') for (const x of lista(g.geometries)) geometria(x, nivel + 1);
    };
    geometria(f.geometry as No | null);
    if (!formas.length) { m.falta('Itens sem posição válida'); continue; }
    const atributos = Object.fromEntries(Object.entries(prop).filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]));
    const chaves = Object.keys(prop);
    const chave = chaves.find((k) => /^(name|nome|title|t[ií]tulo)$/i.test(k) && prop[k]) ?? chaves.find((k) => /^nm_/i.test(k) && prop[k]);
    const nome = chave ? String(prop[chave]) : f.id !== undefined ? `Item ${f.id}` : 'Lugar sem nome';
    formas.forEach((g, i) => {
      const c = String(prop[{ ponto: 'marker-color', caminho: 'stroke', poligono: 'fill' }[g.tipo]] ?? '');
      m.lugar({ ...g, pasta: null, nome: formas.length > 1 ? `${nome.slice(0, 110)} (${i + 1})` : nome, descricao: htmlParaTexto(String(prop.description ?? '')),
        cor: /^#[0-9a-f]{6}$/i.test(c) ? c : COR, visivel: true, ...(Object.keys(atributos).length && { atributos }) });
    });
  }
  if (fora && !m.c.lugares.length) throw new SistemaDesconhecido(sistema
    ? `Nenhuma coordenada faz sentido no sistema ${sistema.nome}. Deve ser outro sistema de coordenadas: informe qual é.`
    : 'As coordenadas não estão em graus. O arquivo parece usar outro sistema de coordenadas (UTM, por exemplo): informe qual é.');
  if (fora) m.falta('Pontos com coordenadas inválidas', fora);
}

/** Reconhece o formato pelo conteúdo, não pelo nome do arquivo. */
export function lerDados(bytes: Uint8Array, nomeArquivo: string, opcoes: Opcoes = {}): Conteudo {
  const m = new Montagem();
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const nomes = entradasDe(bytes);
    if (!nomes.some((n) => /\.kml$/i.test(n)) && nomes.some((n) => /\.(shp|mif|tab|gpkg)$/i.test(n))) {
      const arquivos = descompactar(bytes, (n) => DE_VETOR.test(n) && !/\.shx$/i.test(n), 'arquivo .zip');
      lerVetores(Object.entries(arquivos).map(([nome, b]) => ({ nome, bytes: b })), m, opcoes);
    } else lerKmz(bytes, m);
  } else if (ehSqlite(bytes)) geopackage(bytes, m, opcoes);
  else if (ehShp(bytes) || ehMif(bytes) || ehTab(bytes)) {
    if (ehTab(bytes)) throw new Error(AVISO_TAB);
    // O principal entra com a extensão que o conteúdo indica; os irmãos já vêm com a deles.
    const ext = ehShp(bytes) ? 'shp' : 'mif';
    const base = semExtensao(nomeArquivo.split(/[\\/]/).pop()!) || 'Dados';
    const extras = (opcoes.extras ?? []).filter((e) => !e.nome.toLowerCase().endsWith(`.${ext}`));
    lerVetores([{ nome: `${base}.${ext}`, bytes }, ...extras.map((e) => ({ nome: `${base}${/\.[^.]*$/.exec(e.nome)?.[0] ?? ''}`, bytes: e.bytes }))], m, opcoes);
  } else {
    const t = textoXml(bytes).replace(/^\uFEFF/, '').trimStart();
    if (t[0] === '{') lerGeojson(t, m, opcoes.epsg);
    else if (/^<!doctype html|^<html/i.test(t)) throw new Error('O endereço devolveu uma página da web, não um arquivo de dados.');
    else if (t[0] === '<') {
      // Links que não serão abertos por dentro do arquivo vão para a lista; quem importa é que os segue.
      m.c.nome = new LeitorKml(m, () => false).ler(t, null);
    } else throw new Error('Formato não reconhecido. Use KML, KMZ, GeoJSON, Shapefile (.zip ou .shp), GeoPackage ou MapInfo (.mif).');
  }
  return m.fim(nomeArquivo.replace(/\.(kml|kmz|geojson|json|zip|shp|gpkg|mif|tab)$/i, '') || 'Dados importados');
}

// ------------------------------------------------------------- escrita

const esc = (t: string) => t.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const corKml = (hex: string, alfa: string) => `${alfa}${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toLowerCase();

export function escreverKml(p: { nome: string; pastas: Pasta[]; lugares: Lugar[]; ligacoes: Ligacao[] }): string {
  const coord = (l: Posicao[], fechar = false, z?: number) => `<coordinates>${(fechar ? [...l, l[0]] : l).map(([x, y]) => `${x},${y}${z === undefined ? '' : `,${z}`}`).join(' ')}</coordinates>`;
  const aneis = (r: Posicao[], tag: string, z?: number) => `<${tag}><LinearRing>${coord(r, true, z)}</LinearRing></${tag}>`;
  const oculto = (v: boolean) => (v ? '' : '<visibility>0</visibility>');
  const estilo = (l: Lugar) => `<Style>${l.tipo === 'ponto' ? `<IconStyle><color>${corKml(l.cor, 'ff')}</color></IconStyle>`
    : `<LineStyle><color>${corKml(l.cor, 'ff')}</color><width>4</width></LineStyle>${l.tipo === 'poligono' ? `<PolyStyle><color>${corKml(l.cor, '59')}</color></PolyStyle>` : ''}`}</Style>`;
  const forma = (l: Lugar) => l.tipo === 'ponto' ? `<Point>${coord(l.pontos)}</Point>`
    : l.tipo === 'caminho' ? `<LineString><tessellate>1</tessellate>${coord(l.pontos)}</LineString>`
      // Com altura, o polígono sai erguido a partir do chão: outros programas também o mostram como prédio.
      : `<Polygon>${l.altura === undefined ? '<tessellate>1</tessellate>' : '<extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode>'}${aneis(l.pontos, 'outerBoundaryIs', l.altura)}${(l.furos ?? []).map((f) => aneis(f, 'innerBoundaryIs', l.altura)).join('')}</Polygon>`;
  const extras = (l: Lugar) => l.atributos ? `<ExtendedData>${Object.entries(l.atributos).map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`).join('')}</ExtendedData>` : '';
  // Na descrição, o texto é escapado duas vezes: ela é lida como HTML por outros programas.
  const desc = (t: string) => (t ? `<description>${esc(esc(t).replace(/\n/g, '<br>'))}</description>` : '');
  const agrupar = <T>(itens: T[], pai: (x: T) => string | null) => {
    const grupos = new Map<string | null, T[]>();
    for (const x of itens) { const g = grupos.get(pai(x)); if (g) g.push(x); else grupos.set(pai(x), [x]); }
    return grupos;
  };
  const pastas = agrupar(p.pastas, (x) => x.pai), lugares = agrupar(p.lugares, (l) => l.pasta);
  const dentro = (pai: string | null): string => [
    ...(pastas.get(pai) ?? []).map((x) => `<Folder><name>${esc(x.nome)}</name>${oculto(x.visivel)}\n${dentro(x.id)}</Folder>`),
    ...(lugares.get(pai) ?? []).map((l) => `<Placemark><name>${esc(l.nome)}</name>${oculto(l.visivel)}${desc(l.descricao)}${estilo(l)}${extras(l)}${forma(l)}</Placemark>`),
  ].join('\n');
  const links = p.ligacoes.map((l) => `<NetworkLink><name>${esc(l.nome)}</name>${oculto(l.visivel)}<Link><href>${esc(l.url)}</href>${l.intervalo ? `<refreshMode>onInterval</refreshMode><refreshInterval>${l.intervalo * 60}</refreshInterval>` : ''}</Link></NetworkLink>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document><name>${esc(p.nome)}</name>\n${dentro(null)}\n${links.join('\n')}\n</Document>\n</kml>\n`;
}
export const paraKmz = (kml: string): Uint8Array => zipSync({ 'doc.kml': strToU8(kml) });
export const paraBytes = (t: string): Uint8Array => strToU8(t);
