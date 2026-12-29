// Formato do projeto, usado pela janela e pelo processo principal. Sem dependências de fora.
import { ICONES_MARCADOR } from './icones-marcador.ts';
export const EXTENSAO = 'globolivre';
export const VERSAO = 2; // 2: pastas, dados ligados, furos e atributos

export type Unidades = 'metrico' | 'imperial' | 'nautico';
export type Coordenadas = 'decimal' | 'gms' | 'gm';

export interface Mapa {
  id: string; nome: string; url: string; credito: string;
  nivelMax: number; alfa: number; visivel: boolean;
}
export interface Camera { lon: number; lat: number; altura: number; direcao: number; inclinacao: number }
export type TipoLugar = 'ponto' | 'caminho' | 'poligono';
export type Posicao = [lon: number, lat: number];
export interface Lugar {
  id: string; tipo: TipoLugar; nome: string; descricao: string; cor: string; visivel: boolean; pontos: Posicao[];
  pasta: string | null; furos?: Posicao[][]; atributos?: Record<string, string>;
  /** Altura em metros: o polígono é erguido a partir do chão, como um prédio. */
  altura?: number;
  /** Desenho dentro do alfinete (icones-marcador.ts). Sem o campo, o padrão. */
  icone?: string;
}
/** Limites de um lugar e do projeto. A importação e a tela aplicam os mesmos, para salvar e reabrir dar igual. */
export const MAX_ATRIBUTOS = 200;
export const MAX_CHAVE = 200;
export const MAX_VALOR = 2000;
export const MAX_LIGACOES = 50;
export const ALTURA_MAX = 1000; // o prédio mais alto do mundo tem 828 m
export const alturaValida = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= ALTURA_MAX;
const MAX_NIVEL_PASTAS = 200;
export interface Pasta { id: string; nome: string; pai: string | null; visivel: boolean }
/** Dados que continuam na fonte; o projeto guarda só o endereço. Intervalo em minutos, 0 para não repetir. */
export interface Ligacao { id: string; nome: string; url: string; intervalo: number; visivel: boolean }
export const MINIMO: Record<TipoLugar, number> = { ponto: 1, caminho: 2, poligono: 3 };
export interface Projeto {
  formato: 'globolivre-projeto'; versao: number; nome: string;
  mapas: Mapa[]; // o primeiro fica por cima
  pastas: Pasta[]; lugares: Lugar[]; ligacoes: Ligacao[];
  relevo: boolean; unidades: Unidades; coordenadas: Coordenadas; camera: Camera;
  /** Onde o projeto começou, para o botão "Visão padrão". Projetos antigos não têm. */
  inicio?: Camera;
}
export interface Recente { caminho: string; nome: string; aberto: number; existe: boolean }
/** `locais`: endereços da rede local que vieram no projeto e a pessoa ainda não permitiu. */
export interface Aberto { caminho: string; projeto: Projeto; locais?: string[] }

type Bruto = Record<string, unknown>;
const objeto = (v: unknown): Bruto => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('O arquivo não é um projeto do GloboLivre.');
  return v as Bruto;
};
/** Ler de novo o que já foi lido não muda nada: sem sobra de espaço nem metade de um caractere depois do corte. */
const texto = (v: unknown, padrao: string, max: number) => {
  const t = typeof v === 'string' ? v.trim() : '';
  return (t.length > max ? t.slice(0, max).replace(/[\ud800-\udbff]$/, '').trim() : t) || padrao;
};
/** Um endereço nunca é cortado: cortado, seria outro, e passaria por um que a pessoa digitou. Longo demais é recusado. */
const MAX_URL = 2000;
const URL_LONGA = `O endereço é longo demais: o limite é de ${MAX_URL} caracteres.`;
const endereco = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const numero = (v: unknown, padrao: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : padrao;
const opcao = <T extends string>(v: unknown, lista: readonly T[], padrao: T) => (lista.includes(v as T) ? (v as T) : padrao);

/** Devolve o motivo de a URL não servir como mapa, ou null se servir. */
export function erroUrlMapa(url: string): string | null {
  if (url.length > MAX_URL) return URL_LONGA;
  if (!/^https?:\/\/[^/{}\s]*[^/\s]+\//i.test(url)) return 'O endereço precisa começar com https:// ou http://.';
  if (url.includes('{bbox-epsg-3857}')) return null; // WMS: a área de cada quadro vai no lugar do campo
  if (!url.includes('{z}') || !url.includes('{x}') || !(url.includes('{y}') || url.includes('{-y}')))
    return 'O endereço precisa conter {z}, {x} e {y}, ou {bbox-epsg-3857} (serviço WMS).';
  return null;
}

export const erroUrlDados = (url: string): string | null => {
  if (url.length > MAX_URL) return URL_LONGA;
  try { if (/^https?:$/.test(new URL(url).protocol)) return null; } catch { /* mesmo aviso */ }
  return 'O endereço precisa começar com https:// ou http://.';
};

function indiceDeFilhos(pastas: Pasta[]) {
  const filhos = new Map<string | null, string[]>();
  for (const p of pastas) {
    const irmaos = filhos.get(p.pai);
    if (irmaos) irmaos.push(p.id); else filhos.set(p.pai, [p.id]);
  }
  return filhos;
}

/**
 * Nome vindo de arquivo, posto no meio de uma frase: sem os comandos de direção (que inverteriam o resto da frase) e,
 * quando há escrita da direita para a esquerda, isolado do texto em volta.
 */
export function nomeEmFrase(nome: string): string {
  const limpo = nome.replace(/[\u202a-\u202e\u2066-\u2069]/g, '');
  return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u200f]/.test(limpo) ? `\u2068${limpo}\u2069` : limpo;
}

/** No endereço, os comandos de direção aparecem codificados: tirar mudaria o endereço que a pessoa confere. */
export const enderecoEmFrase = (url: string) => url.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, encodeURIComponent);

/** O padrão não é gravado, e o que não está na lista é ignorado. */
const iconeValido = (v: unknown): v is string => v !== 'padrao' && ICONES_MARCADOR.some((i) => i.id === v);

/** A pasta e todas as que estão dentro dela. */
export function descendentes(pastas: Pasta[], id: string): Set<string> {
  const filhos = indiceDeFilhos(pastas);
  const saida = new Set([id]);
  for (const x of saida) for (const f of filhos.get(x) ?? []) saida.add(f);
  return saida;
}

/** Lugares escondidos porque alguma pasta acima deles está desmarcada. */
export function escondidos(pastas: Pasta[], lugares: Lugar[]): Set<string> {
  const filhos = indiceDeFilhos(pastas);
  // Um só conjunto, percorrido enquanto cresce: cada pasta é visitada uma vez.
  const fora = new Set(pastas.filter((p) => !p.visivel).map((p) => p.id));
  for (const x of fora) for (const f of filhos.get(x) ?? []) fora.add(f);
  return new Set(fora.size ? lugares.filter((l) => l.pasta && fora.has(l.pasta)).map((l) => l.id) : []);
}

const posicoes = (v: unknown): Posicao[] => (Array.isArray(v) ? v : []).filter((p): p is Posicao =>
  Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)
  .map(([lon, lat]): Posicao => [lon, lat]);

function lerPastas(v: unknown, unico: (v: unknown, padrao: string) => string): Pasta[] {
  const pastas = (Array.isArray(v) ? v : []).map((bruto, i): Pasta => {
    const p = objeto(bruto);
    return { id: unico(p.id, `pasta-${i}`), nome: texto(p.nome, 'Pasta sem nome', 120), pai: typeof p.pai === 'string' ? p.pai : null, visivel: p.visivel !== false };
  });
  // Pai que não existe ou que daria volta em si mesmo: a pasta sobe para o primeiro nível. Cada uma é visitada uma vez.
  const porId = new Map(pastas.map((p) => [p.id, p]));
  const nivel = new Map<Pasta, number>();
  for (const inicio of pastas) {
    const caminho: Pasta[] = [];
    const noCaminho = new Set<Pasta>();
    let x: Pasta = inicio;
    while (!nivel.has(x)) {
      caminho.push(x);
      noCaminho.add(x);
      const pai: Pasta | undefined = x.pai === null ? undefined : porId.get(x.pai);
      if (!pai || noCaminho.has(pai)) { x.pai = null; break; }
      x = pai;
    }
    for (let i = caminho.length - 1; i >= 0; i--) {
      const p = caminho[i];
      let n = p.pai === null ? 0 : nivel.get(porId.get(p.pai)!)! + 1;
      if (n > MAX_NIVEL_PASTAS) { p.pai = null; n = 0; } // evita estourar a pilha de quem percorre a árvore
      nivel.set(p, n);
    }
  }
  return pastas;
}

const lerCamera = (c: Record<string, unknown>): Camera => ({
  lon: numero(c.lon, -52, -180, 180), lat: numero(c.lat, -15, -90, 90), altura: numero(c.altura, 12e6, 1, 1e8),
  direcao: numero(c.direcao, 0, -360, 360), inclinacao: numero(c.inclinacao, -90, -90, 90),
});
/** Sem os três números, é melhor ficar sem o campo do que inventar um lugar. */
const temPosicao = (v: unknown) => !!v && typeof v === 'object' && ['lon', 'lat', 'altura'].every((k) => Number.isFinite((v as Record<string, unknown>)[k]));

/** Confere e normaliza o conteúdo de um arquivo: nada do que vem de fora é usado sem passar por aqui. */
export function lerProjeto(dados: unknown): Projeto {
  const d = objeto(dados);
  if (d.formato !== 'globolivre-projeto') throw new Error('O arquivo não é um projeto do GloboLivre.');
  if (typeof d.versao !== 'number' || d.versao > VERSAO)
    throw new Error('Este projeto foi feito em uma versão mais nova do GloboLivre.');
  const c = objeto(d.camera ?? {});
  const ids = new Set<string>();
  const repetidos = new Map<string, number>();
  const unico = (v: unknown, padrao: string) => {
    let id = texto(v, padrao, 80);
    if (ids.has(id)) {
      const base = id.slice(0, 70);
      let n = repetidos.get(base) ?? 0;
      do id = `${base}~${++n}`; while (ids.has(id));
      repetidos.set(base, n);
    }
    ids.add(id);
    return id;
  };
  const mapas = (Array.isArray(d.mapas) ? d.mapas : []).slice(0, 100).map((bruto, i): Mapa => {
    const m = objeto(bruto);
    const url = endereco(m.url);
    const erro = erroUrlMapa(url);
    if (erro) throw new Error(`Mapa ${i + 1}: ${erro}`);
    return {
      id: unico(m.id, `mapa-${i}`), url, nome: texto(m.nome, 'Mapa sem nome', 120), credito: texto(m.credito, '', 300),
      nivelMax: Math.round(numero(m.nivelMax, 19, 0, 24)), alfa: numero(m.alfa, 1, 0, 1), visivel: m.visivel !== false,
    };
  });
  const pastas = lerPastas(d.pastas, unico);
  const idsPastas = new Set(pastas.map((p) => p.id));
  const lugares = (Array.isArray(d.lugares) ? d.lugares : []).map((bruto, i): Lugar => {
    const l = objeto(bruto);
    const tipo = opcao(l.tipo, ['ponto', 'caminho', 'poligono'], 'ponto');
    const pontos = posicoes(l.pontos);
    const furos = tipo === 'poligono' && Array.isArray(l.furos) ? l.furos.map(posicoes).filter((f) => f.length > 2) : [];
    const atributos = Object.entries(l.atributos && typeof l.atributos === 'object' ? l.atributos : {}).slice(0, MAX_ATRIBUTOS)
      .map(([k, x]) => [k.slice(0, MAX_CHAVE), String(x).slice(0, MAX_VALOR)]);
    if (pontos.length < MINIMO[tipo]) throw new Error(`Lugar ${i + 1}: faltam coordenadas válidas.`);
    return {
      id: unico(l.id, `lugar-${i}`), tipo, pontos, nome: texto(l.nome, 'Lugar sem nome', 120), descricao: texto(l.descricao, '', 5000),
      cor: typeof l.cor === 'string' && /^#[0-9a-f]{6}$/i.test(l.cor) ? l.cor : '#FF5230', visivel: l.visivel !== false,
      pasta: typeof l.pasta === 'string' && idsPastas.has(l.pasta) ? l.pasta : null,
      ...(tipo === 'poligono' && alturaValida(l.altura) && { altura: l.altura }),
      ...(tipo === 'ponto' && iconeValido(l.icone) && { icone: l.icone }),
      ...(furos.length && { furos }), ...(atributos.length && { atributos: Object.fromEntries(atributos) as Record<string, string> }),
    };
  });
  const ligacoes = (Array.isArray(d.ligacoes) ? d.ligacoes : []).slice(0, MAX_LIGACOES).map((bruto, i): Ligacao => {
    const l = objeto(bruto);
    const url = endereco(l.url);
    const erro = erroUrlDados(url);
    if (erro) throw new Error(`Dados ligados ${i + 1}: ${erro}`);
    return { id: unico(l.id, `ligacao-${i}`), url, nome: texto(l.nome, 'Dados ligados', 120), intervalo: Math.round(numero(l.intervalo, 0, 0, 1440)), visivel: l.visivel !== false };
  });
  return {
    formato: 'globolivre-projeto', versao: VERSAO, nome: texto(d.nome, 'Projeto sem nome', 120), mapas, pastas, lugares, ligacoes,
    relevo: d.relevo === true,
    unidades: opcao(d.unidades, ['metrico', 'imperial', 'nautico'], 'metrico'),
    coordenadas: opcao(d.coordenadas, ['decimal', 'gms', 'gm'], 'decimal'),
    camera: lerCamera(c),
    ...(temPosicao(d.inicio) && { inicio: lerCamera(objeto(d.inicio)) }),
  };
}

/** Tamanho no chão de um pixel de um mapa da web, no nível e na latitude dados. */
export const metrosPorPixel = (nivel: number, lat: number) => (156543.034 * Math.cos((lat * Math.PI) / 180)) / 2 ** nivel;

export type Separador = 'virgula' | 'ponto';
// Uma escolha do programa inteiro: coordenadas, altura, distância e área na tela passam por `fixo`.
let localNumeros = 'pt-BR';
export const definirSeparador = (s: Separador) => { localNumeros = s === 'ponto' ? 'en-US' : 'pt-BR'; };
const fixo = (n: number, casas: number) => n.toLocaleString(localNumeros, { minimumFractionDigits: casas, maximumFractionDigits: casas });
/** Contagens ("e mais 1.234") com o mesmo separador escolhido para os números. */
export const formatarContagem = (n: number) => fixo(n, 0);

/** Altura digitada na ficha, na unidade do projeto. Campo vazio é sem altura; o que não pode ser guardado volta como erro. */
export function lerAltura(digitado: string, unidades: Unidades): { metros?: number } | { erro: string } {
  const t = digitado.trim();
  if (!t) return {};
  const [milhar, decimal] = localNumeros === 'en-US' ? [',', '.'] : ['.', ','];
  // "1.000" com vírgula decimal (ou "1,000" com ponto) seria lido como 1: melhor perguntar do que trocar o valor.
  if (new RegExp(`^-?[1-9]\\d{0,2}(\\${milhar}\\d{3})+(\\${decimal}\\d+)?$`).test(t))
    return { erro: `Não separe os milhares. Digite, por exemplo, 1000 ou 12${decimal}5.` };
  if (!/^-?\d+([.,]\d+)?$/.test(t)) return { erro: `Digite a altura só com números, como 12${decimal}5.` };
  const valor = Number(t.replace(',', '.'));
  if (!(valor > 0)) return { erro: 'A altura precisa ser maior que zero. Para tirar a altura, deixe o campo vazio.' };
  const [fator, unidade] = unidades === 'metrico' ? [1, 'm'] : [0.3048, 'pés'];
  // O máximo com duas casas, como a ficha mostra: 3280,84 pés passam um nada de 1000 m e valem 1000 m.
  const maximo = Math.round((ALTURA_MAX / fator) * 100) / 100;
  if (valor > maximo)
    return { erro: `A altura máxima é ${maximo.toLocaleString(localNumeros, { useGrouping: false })} ${unidade}.` };
  return { metros: Math.min(ALTURA_MAX, valor * fator) };
}

export function formatarCoordenadas(lat: number, lon: number, formato: Coordenadas): string {
  if (formato === 'decimal') return `${fixo(lat, 5)}°, ${fixo(lon, 5)}°`;
  const parte = (v: number, pos: string, neg: string) => {
    const letra = v < 0 ? neg : pos;
    // Arredonda na menor unidade antes de dividir, para nunca mostrar 60 minutos ou 60 segundos.
    if (formato === 'gms') {
      const t = Math.round(Math.abs(v) * 36000);
      return `${Math.floor(t / 36000)}° ${Math.floor(t / 600) % 60}' ${fixo((t % 600) / 10, 1)}" ${letra}`;
    }
    const t = Math.round(Math.abs(v) * 60000);
    return `${Math.floor(t / 60000)}° ${fixo((t % 60000) / 1000, 3)}' ${letra}`;
  };
  return `${parte(lat, 'N', 'S')}, ${parte(lon, 'L', 'O')}`;
}

export type CopiaCoordenadas = 'ponto' | 'virgula' | 'gms' | 'gm' | 'projeto';
/** Texto que vai para a área de transferência. Todos os formatos são entendidos por `lerCoordenadas`. */
export function coordenadasParaCopiar(lat: number, lon: number, formato: CopiaCoordenadas, noProjeto: Coordenadas): string {
  if (formato === 'gms' || formato === 'gm') return formatarCoordenadas(lat, lon, formato);
  if (formato === 'projeto') return formatarCoordenadas(lat, lon, noProjeto);
  const n = (v: number) => v.toFixed(6).replace(/^-(?=0\.0+$)/, '');
  return formato === 'ponto' ? `${n(lat)}, ${n(lon)}` : `${n(lat)} ${n(lon)}`.replaceAll('.', ',');
}

export function formatarAltura(metros: number, unidades: Unidades): string {
  if (unidades === 'metrico') return Math.abs(metros) >= 10_000 ? `${fixo(metros / 1000, 1)} km` : `${fixo(metros, 0)} m`;
  const pes = metros / 0.3048;
  if (Math.abs(pes) < 30_000) return `${fixo(pes, 0)} pés`;
  return unidades === 'imperial' ? `${fixo(metros / 1609.344, 1)} mi` : `${fixo(metros / 1852, 1)} mn`;
}

export function formatarDistancia(m: number, unidades: Unidades): string {
  if (unidades === 'metrico') return m < 1000 ? `${fixo(m, 0)} m` : `${fixo(m / 1000, 2)} km`;
  const [tamanho, sigla] = unidades === 'imperial' ? [1609.344, 'mi'] : [1852, 'mn'];
  return m < tamanho ? `${fixo(m / 0.3048, 0)} pés` : `${fixo(m / tamanho, 2)} ${sigla}`;
}

export function formatarArea(m2: number, unidades: Unidades): string {
  if (unidades === 'metrico')
    return m2 < 10_000 ? `${fixo(m2, 0)} m²` : m2 < 1e6 ? `${fixo(m2 / 10_000, 2)} ha` : `${fixo(m2 / 1e6, 2)} km²`;
  if (unidades === 'nautico' && m2 >= 1852 ** 2) return `${fixo(m2 / 1852 ** 2, 2)} mn²`;
  const acres = m2 / 4046.8564224;
  return acres < 1 ? `${fixo(m2 / 0.3048 ** 2, 0)} pés²` : acres < 640 ? `${fixo(acres, 2)} acres` : `${fixo(acres / 640, 2)} mi²`;
}

// Um lado em graus e minutos (e segundos), seguido do hemisfério: 23° 33' 0,0" S.
// Editores de texto trocam as aspas retas por curvas; segundos também vêm como dois apóstrofos.
const MINUTO = "['′’‘]";
const SEGUNDO = `(?:["″”“]|${MINUTO}{2})`;
const LADO = String.raw`(\d+)\s*°\s*(\d+(?:[.,]\d+)?)\s*${MINUTO}\s*(?:(\d+(?:[.,]\d+)?)\s*${SEGUNDO}\s*)?`;
const COM_HEMISFERIO = new RegExp(`^${LADO}([NS])(?:\\s*[,;]\\s*|\\s+)${LADO}([LOEW])$`, 'i');
function lerLado(graus: string, min: string, seg = '0', hemisferio: string, limite: number): number | null {
  const [m, s] = [min, seg].map((v) => Number(v.replace(',', '.')));
  const v = Number(graus) + m / 60 + s / 3600;
  if (m >= 60 || s >= 60 || v > limite) return null;
  return /[SOW]/i.test(hemisferio) ? -v : v;
}

/** Entende "-23.55, -46.63", "-23,55 -46,63", "-23,55; -46,63" e graus com minutos e N, S, L, O. Uma vírgula sozinha é decimal, não separador. */
export function lerCoordenadas(t: string): { lat: number; lon: number } | null {
  const g = COM_HEMISFERIO.exec(t.trim());
  if (g) {
    const lat = lerLado(g[1], g[2], g[3], g[4], 90), lon = lerLado(g[5], g[6], g[7], g[8], 180);
    return lat === null || lon === null ? null : { lat, lon };
  }
  const s = t.trim().replace(/°/g, '');
  const m = /^([-+]?\d+\.\d+),([-+]?\d+\.\d+)$/.exec(s) ?? /^([-+]?\d+(?:[.,]\d+)?)(?:\s*;\s*|,?\s+)([-+]?\d+(?:[.,]\d+)?)$/.exec(s);
  if (!m) return null;
  const lat = lerGraus(m[1], 90), lon = lerGraus(m[2], 180);
  return lat === null || lon === null ? null : { lat, lon };
}

/** Aceita vírgula ou ponto decimal. */
export function lerGraus(t: string, limite: number): number | null {
  const limpo = t.trim().replace(',', '.');
  const n = Number(limpo);
  return limpo && Number.isFinite(n) && Math.abs(n) <= limite ? n : null;
}

/** Verdadeiro quando a diferença entre as duas posições não se percebe na tela. 0° e 360° são a mesma direção. */
export function mesmaVista(a: Camera, b: Camera): boolean {
  const giro = Math.abs(a.direcao - b.direcao) % 360;
  return Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lon - b.lon) < 1e-6 && Math.abs(a.altura / b.altura - 1) < 1e-4
    && Math.min(giro, 360 - giro) < 0.01 && Math.abs(a.inclinacao - b.inclinacao) < 0.01;
}
