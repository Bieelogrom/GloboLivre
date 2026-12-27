// Leitura de KML, KMZ e GeoJSON e escrita de KML/KMZ. Sem tela e sem rede: roda em segundo plano e nos testes.
import { XMLParser } from 'fast-xml-parser';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Ligacao, Lugar, Pasta, Posicao, TipoLugar } from './projeto';

export interface LinkInterno { nome: string; href: string; pasta: string | null }
export interface Conteudo { nome: string; pastas: Pasta[]; lugares: Lugar[]; links: LinkInterno[]; avisos: string[] }

export const LIMITE_LUGARES = 10_000;
const LIMITE_ZIP = 200 * 1024 * 1024;
const COR = '#FF5230';
type No = Record<string, unknown>;

const lista = (v: unknown): No[] => (v === undefined || v === '' ? [] : Array.isArray(v) ? v : [v]).filter((x): x is No => !!x && typeof x === 'object');
const txt = (v: unknown): string => {
  const x = Array.isArray(v) ? v[0] : v;
  if (typeof x === 'string') return x.trim();
  return x && typeof x === 'object' ? txt((x as No)['#text'] ?? '') : '';
};

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodificar = (t: string) => t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,6});/gi, (tudo, e: string) => {
  if (e[0] !== '#') return ENTIDADES[e.toLowerCase()] ?? tudo;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : tudo;
});

/** Descrições podem trazer HTML de qualquer origem: só o texto é aproveitado, nunca o código. */
export function htmlParaTexto(html: string): string {
  return decodificar(html.slice(0, 50_000)
    .replace(/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .replace(/<a\b[^>]*?href\s*=\s*["']?(https?:[^"'\s>]+)[^>]*>([^<]*)<\/a>/gi, (_t, u: string, t: string) => (t.trim() && t.trim() !== u ? `${t} (${u})` : u))
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<\/t[dh]\s*>/gi, ' ').replace(/<[^>]*>/g, ''))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);
}
function descricao(v: unknown): string {
  const bruto = txt(v);
  const cdata = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(bruto);
  return htmlParaTexto(cdata ? cdata[1] : decodificar(bruto));
}

class Montagem {
  c: Conteudo = { nome: '', pastas: [], lugares: [], links: [], avisos: [] };
  private faltas = new Map<string, number>();
  private cheio = false;

  pasta(nome: string, pai: string | null, visivel = true): string {
    const id = crypto.randomUUID();
    this.c.pastas.push({ id, nome: nome.slice(0, 120) || 'Pasta sem nome', pai, visivel });
    return id;
  }
  lugar(l: Omit<Lugar, 'id'>) {
    if (this.c.lugares.length >= LIMITE_LUGARES) { this.cheio = true; return; }
    this.c.lugares.push({ ...l, id: crypto.randomUUID() });
  }
  falta(oque: string, n = 1) { this.faltas.set(oque, (this.faltas.get(oque) ?? 0) + n); }
  fim(nome: string): Conteudo {
    this.c.nome ||= nome;
    for (const [oque, n] of this.faltas) this.c.avisos.push(n > 1 ? `${oque} (${n})` : oque);
    if (this.cheio) this.c.avisos.push(`O arquivo tem mais de ${LIMITE_LUGARES.toLocaleString('pt-BR')} lugares; só os primeiros foram lidos`);
    return this.c;
  }
}

const anel = (p: Posicao[]) => (p.length > 1 && p[0][0] === p.at(-1)![0] && p[0][1] === p.at(-1)![1] ? p.slice(0, -1) : p);
const valida = (lon: number, lat: number) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;

// ---------------------------------------------------------------- KML

const xml = new XMLParser({
  ignoreAttributes: false, removeNSPrefix: true, htmlEntities: true, parseTagValue: false, parseAttributeValue: false, trimValues: true,
  stopNodes: ['*.description'], // pode conter HTML solto
});

function coordenadas(t: string): Posicao[] {
  const saida: Posicao[] = [];
  for (const parte of t.replace(/\s*,\s*/g, ',').split(/\s+/)) {
    const [lon, lat] = parte.split(',').map(Number);
    if (parte && valida(lon, lat)) saida.push([lon, lat]);
  }
  return saida;
}
const cor = (kml: string): string | null => {
  const m = /^#?(?:[0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(kml);
  return m ? `#${m[3]}${m[2]}${m[1]}`.toUpperCase() : null;
};
const NAO_LIDOS: Record<string, string> = {
  GroundOverlay: 'Imagens sobre o terreno', ScreenOverlay: 'Imagens fixas na tela', PhotoOverlay: 'Fotos sobrepostas', Tour: 'Passeios',
};
type Estilos = Partial<Record<TipoLugar, string>>;

class LeitorKml {
  private estilos = new Map<string, Estilos>();
  private apelidos = new Map<string, string>();
  private m: Montagem;
  private interno: (href: string, pai: string | null) => boolean;
  constructor(m: Montagem, interno: (href: string, pai: string | null) => boolean) { this.m = m; this.interno = interno; }

  ler(texto: string, pai: string | null): string {
    let doc: No;
    try { doc = xml.parse(texto) as No; } catch { throw new Error('O KML está danificado e não pôde ser lido.'); }
    const raiz = lista(doc.kml)[0] ?? (doc.Document || doc.Folder || doc.Placemark ? doc : null);
    if (!raiz) throw new Error('O conteúdo não é um KML.');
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
    if (nivel > 50) return;
    for (const d of lista(no.Document)) this.recipiente(d, pai, nivel + 1); // o documento em si não vira pasta
    for (const f of lista(no.Folder)) this.recipiente(f, this.m.pasta(txt(f.name), pai, txt(f.visibility) !== '0'), nivel + 1);
    for (const p of lista(no.Placemark)) this.marcador(p, pai);
    for (const l of lista(no.NetworkLink)) {
      const href = txt((lista(l.Link)[0] ?? lista(l.Url)[0])?.href);
      if (href && !this.interno(href, pai)) this.m.c.links.push({ nome: txt(l.name) || 'Link de rede', href, pasta: pai });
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
    const formas: { tipo: TipoLugar; pontos: Posicao[]; furos?: Posicao[][] }[] = [];
    this.geometria(p, formas);
    if (!formas.length) { this.m.falta('Itens sem posição válida'); return; }
    const nome = txt(p.name) || 'Lugar sem nome';
    formas.forEach((f, i) => this.m.lugar({
      ...f, pasta, nome: (formas.length > 1 ? `${nome} (${i + 1})` : nome).slice(0, 120), descricao: descricao(p.description),
      cor: estilo[f.tipo] ?? COR, visivel: txt(p.visibility) !== '0', ...(Object.keys(atributos).length && { atributos }),
    }));
  }

  private geometria(no: No, saida: { tipo: TipoLugar; pontos: Posicao[]; furos?: Posicao[][] }[], nivel = 0) {
    if (nivel > 20) return;
    const altura = (g: No) => { if (/absolute|relative/.test(txt(g.altitudeMode))) this.m.falta('Alturas acima do chão (tudo foi posto no terreno)'); };
    for (const g of lista(no.Point)) { const p = coordenadas(txt(g.coordinates)); if (p.length) saida.push({ tipo: 'ponto', pontos: [p[0]] }); altura(g); }
    for (const t of ['LineString', 'LinearRing']) for (const g of lista(no[t])) {
      const p = coordenadas(txt(g.coordinates)); if (p.length > 1) saida.push({ tipo: 'caminho', pontos: p }); altura(g);
    }
    for (const g of lista(no.Polygon)) {
      const aneis = (v: unknown) => lista(v).flatMap((b) => lista(b.LinearRing)).map((r) => anel(coordenadas(txt(r.coordinates)))).filter((r) => r.length > 2);
      const [fora] = aneis(g.outerBoundaryIs), furos = aneis(g.innerBoundaryIs);
      if (fora) saida.push({ tipo: 'poligono', pontos: fora, ...(furos.length && { furos }) });
      altura(g);
    }
    for (const g of [...lista(no.Track), ...lista(no.MultiTrack).flatMap((x) => lista(x.Track))]) {
      const brutos = Array.isArray(g.coord) ? g.coord : [g.coord];
      const p = brutos.map((x) => txt(x).split(/\s+/).map(Number)).filter(([a, b]) => valida(a, b)).map(([a, b]): Posicao => [a, b]);
      if (p.length > 1) saida.push({ tipo: 'caminho', pontos: p });
    }
    if (no.Model !== undefined) this.m.falta('Modelos 3D', lista(no.Model).length || 1);
    for (const g of lista(no.MultiGeometry)) this.geometria(g, saida, nivel + 1);
  }
}

function textoXml(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const nome = /encoding\s*=\s*["']([\w-]+)/i.exec(strFromU8(b.subarray(0, 200), true))?.[1] ?? 'utf-8';
  try { return new TextDecoder(nome).decode(b); } catch { return new TextDecoder().decode(b); }
}

function lerKmz(bytes: Uint8Array, m: Montagem): void {
  let total = 0;
  let arquivos: Record<string, Uint8Array>;
  try {
    arquivos = unzipSync(bytes, { filter: (f) => {
      if (!/\.kml$/i.test(f.name)) return false;
      total += f.originalSize;
      if (total > LIMITE_ZIP) throw new Error('grande');
      return true;
    } });
  } catch (e) { throw new Error((e as Error).message === 'grande' ? 'O KMZ é grande demais.' : 'O KMZ está danificado e não pôde ser aberto.'); }
  const nomes = Object.keys(arquivos);
  const principal = nomes.find((n) => n.toLowerCase() === 'doc.kml') ?? nomes.find((n) => !n.includes('/')) ?? nomes[0];
  if (!principal) throw new Error('O KMZ não tem nenhum KML dentro.');
  const lidos = new Set<string>();
  const ler = (nome: string, pai: string | null): string => {
    lidos.add(nome);
    const pastaAtual = nome.slice(0, nome.lastIndexOf('/') + 1);
    return new LeitorKml(m, (href, p) => {
      if (/^[a-z]+:/i.test(href)) return false;
      const alvo = decodeURIComponent(new URL(href, `x://x/${pastaAtual}`).pathname.slice(1));
      if (!arquivos[alvo]) return false;
      if (!lidos.has(alvo)) ler(alvo, p);
      return true;
    }).ler(textoXml(arquivos[nome]), pai);
  };
  m.c.nome = ler(principal, null);
}

// ------------------------------------------------------------ GeoJSON

function lerGeojson(texto: string, m: Montagem): void {
  let d: No;
  try { d = JSON.parse(texto) as No; } catch { throw new Error('O arquivo JSON está danificado e não pôde ser lido.'); }
  const crs = JSON.stringify(d.crs ?? '');
  if (d.crs && !/CRS:?84|4326|4674/.test(crs)) throw new Error('Este GeoJSON usa um sistema de coordenadas que ainda não é convertido. Exporte em WGS 84 (EPSG:4326).');
  const elementos = d.type === 'FeatureCollection' ? lista(d.features) : d.type === 'Feature' ? [d] : d.coordinates || d.geometries ? [{ geometry: d }] : null;
  if (!elementos) throw new Error('O arquivo não é um GeoJSON.');
  if (typeof d.name === 'string') m.c.nome = d.name;
  let fora = 0;
  const pos = (v: unknown): Posicao | null => {
    const [lon, lat] = Array.isArray(v) ? v as number[] : [];
    if (typeof lon === 'number' && valida(lon, lat)) return [lon, lat];
    fora++;
    return null;
  };
  const linha = (v: unknown) => (Array.isArray(v) ? v : []).map(pos).filter((p) => p !== null);
  for (const f of elementos as No[]) {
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
    const chave = Object.keys(prop).find((k) => /^(name|nome|title|t[ií]tulo)$/i.test(k) && prop[k]);
    const nome = chave ? String(prop[chave]) : f.id !== undefined ? `Item ${f.id}` : 'Lugar sem nome';
    formas.forEach((g, i) => {
      const c = String(prop[{ ponto: 'marker-color', caminho: 'stroke', poligono: 'fill' }[g.tipo]] ?? '');
      m.lugar({ ...g, pasta: null, nome: (formas.length > 1 ? `${nome} (${i + 1})` : nome).slice(0, 120), descricao: htmlParaTexto(String(prop.description ?? '')),
        cor: /^#[0-9a-f]{6}$/i.test(c) ? c : COR, visivel: true, ...(Object.keys(atributos).length && { atributos }) });
    });
  }
  if (fora && !m.c.lugares.length) throw new Error('As coordenadas não estão em graus. O arquivo parece usar outro sistema de coordenadas (UTM, por exemplo), que ainda não é convertido.');
  if (fora) m.falta('Pontos com coordenadas inválidas', fora);
}

/** Reconhece o formato pelo conteúdo, não pelo nome do arquivo. */
export function lerDados(bytes: Uint8Array, nomeArquivo: string): Conteudo {
  const m = new Montagem();
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) lerKmz(bytes, m);
  else {
    const t = textoXml(bytes).replace(/^\uFEFF/, '').trimStart();
    if (t[0] === '{') lerGeojson(t, m);
    else if (/^<!doctype html|^<html/i.test(t)) throw new Error('O endereço devolveu uma página da web, não um arquivo de dados.');
    else if (t[0] === '<') m.c.nome = new LeitorKml(m, () => false).ler(t, null);
    else throw new Error('Formato não reconhecido. Use KML, KMZ ou GeoJSON.');
  }
  return m.fim(nomeArquivo.replace(/\.(kml|kmz|geojson|json)$/i, '') || 'Dados importados');
}

// ------------------------------------------------------------- escrita

const esc = (t: string) => t.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const corKml = (hex: string, alfa: string) => `${alfa}${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toLowerCase();

export function escreverKml(p: { nome: string; pastas: Pasta[]; lugares: Lugar[]; ligacoes: Ligacao[] }): string {
  const coord = (l: Posicao[], fechar = false) => `<coordinates>${(fechar ? [...l, l[0]] : l).map(([x, y]) => `${x},${y}`).join(' ')}</coordinates>`;
  const aneis = (r: Posicao[], tag: string) => `<${tag}><LinearRing>${coord(r, true)}</LinearRing></${tag}>`;
  const oculto = (v: boolean) => (v ? '' : '<visibility>0</visibility>');
  const estilo = (l: Lugar) => `<Style>${l.tipo === 'ponto' ? `<IconStyle><color>${corKml(l.cor, 'ff')}</color></IconStyle>`
    : `<LineStyle><color>${corKml(l.cor, 'ff')}</color><width>4</width></LineStyle>${l.tipo === 'poligono' ? `<PolyStyle><color>${corKml(l.cor, '59')}</color></PolyStyle>` : ''}`}</Style>`;
  const forma = (l: Lugar) => l.tipo === 'ponto' ? `<Point>${coord(l.pontos)}</Point>`
    : l.tipo === 'caminho' ? `<LineString><tessellate>1</tessellate>${coord(l.pontos)}</LineString>`
      : `<Polygon><tessellate>1</tessellate>${aneis(l.pontos, 'outerBoundaryIs')}${(l.furos ?? []).map((f) => aneis(f, 'innerBoundaryIs')).join('')}</Polygon>`;
  const extras = (l: Lugar) => l.atributos ? `<ExtendedData>${Object.entries(l.atributos).map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`).join('')}</ExtendedData>` : '';
  // Na descrição, o texto é escapado duas vezes: ela é lida como HTML por outros programas.
  const desc = (t: string) => (t ? `<description>${esc(esc(t).replace(/\n/g, '<br>'))}</description>` : '');
  const dentro = (pai: string | null): string => [
    ...p.pastas.filter((x) => x.pai === pai).map((x) => `<Folder><name>${esc(x.nome)}</name>${oculto(x.visivel)}\n${dentro(x.id)}</Folder>`),
    ...p.lugares.filter((l) => l.pasta === pai).map((l) => `<Placemark><name>${esc(l.nome)}</name>${oculto(l.visivel)}${desc(l.descricao)}${estilo(l)}${extras(l)}${forma(l)}</Placemark>`),
  ].join('\n');
  const links = p.ligacoes.map((l) => `<NetworkLink><name>${esc(l.nome)}</name>${oculto(l.visivel)}<Link><href>${esc(l.url)}</href>${l.intervalo ? `<refreshMode>onInterval</refreshMode><refreshInterval>${l.intervalo * 60}</refreshInterval>` : ''}</Link></NetworkLink>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document><name>${esc(p.nome)}</name>\n${dentro(null)}\n${links.join('\n')}\n</Document>\n</kml>\n`;
}
export const paraKmz = (kml: string): Uint8Array => zipSync({ 'doc.kml': strToU8(kml) });
export const paraBytes = (t: string): Uint8Array => strToU8(t);
