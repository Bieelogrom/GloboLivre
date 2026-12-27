import { lerAtalhos, type Personalizados } from './atalhos.ts';
import { recusaDeEndereco } from './catalogo.ts';
import { enderecosLocais } from './enderecos.ts';
import { erroUrlMapa, type Coordenadas, type CopiaCoordenadas, type Projeto, type Separador, type Unidades } from './projeto.ts';

export type Tema = 'sistema' | 'claro' | 'escuro';
export type Fonte = 'pequena' | 'normal' | 'grande' | 'muito-grande';
/** Quanto cada tamanho multiplica o texto normal. */
export const ESCALAS: Record<Fonte, number> = { pequena: 0.9, normal: 1, grande: 1.15, 'muito-grande': 1.3 };
export interface Config {
  copiarCoordenadas: CopiaCoordenadas; separador: Separador; copiarEndereco: 'curto' | 'completo';
  tema: Tema; frases: boolean; procurarAtualizacoes: boolean;
  unidades: Unidades; coordenadas: Coordenadas; // valores iniciais dos novos projetos
  fonte: Fonte;
  atalhos: Personalizados; // só os que a pessoa trocou
}
/** Um mapa favorito, com o que a tela mostra, para aparecer mesmo sem internet. */
export interface Favorito {
  nome: string; tipo: 'tms' | 'wms'; url: string; credito: string; nivelMax: number;
  fonte: string; licenca: string; licencaUrl: string; termosUrl: string; descricao: string;
  area: [oeste: number, sul: number, leste: number, norte: number] | null;
  id?: number; // número no catálogo, quando veio de lá
}
export const MAX_FAVORITOS = 100;
export const CONFIG_PADRAO: Config = { tema: 'sistema', frases: true, procurarAtualizacoes: true, unidades: 'metrico', coordenadas: 'decimal', fonte: 'normal', atalhos: {},
  copiarCoordenadas: 'ponto', separador: 'virgula', copiarEndereco: 'curto' };

const VALORES: { [K in Exclude<keyof Config, 'atalhos'>]: readonly Config[K][] } = {
  tema: ['sistema', 'claro', 'escuro'], frases: [true, false], procurarAtualizacoes: [true, false],
  unidades: ['metrico', 'imperial', 'nautico'], coordenadas: ['decimal', 'gms', 'gm'],
  fonte: ['pequena', 'normal', 'grande', 'muito-grande'],
  copiarCoordenadas: ['ponto', 'virgula', 'gms', 'gm', 'projeto'], separador: ['virgula', 'ponto'], copiarEndereco: ['curto', 'completo'],
};
const textoDe = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '');

/** Endereço de página (licença, termos): http ou https, sem usuário e fora da rede local. */
function paginaDe(v: unknown): string {
  if (typeof v !== 'string' || v.length > 2000) return '';
  try {
    const u = new URL(v);
    const local = enderecosLocais({ mapas: [{ url: u.href }], ligacoes: [] } as unknown as Projeto).length > 0;
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && !local ? u.href : '';
  } catch { return ''; }
}

/**
 * Os favoritos ficam em um arquivo próprio (electron/favoritos.ts). Ele pode ter sido mexido: o endereço passa pelas
 * mesmas recusas de um vindo do catálogo.
 */
export function lerFavoritos(v: unknown): Favorito[] {
  const lista: Favorito[] = [], vistos = new Set<string>();
  for (const x of Array.isArray(v) ? v : []) {
    if (lista.length >= MAX_FAVORITOS) break;
    const d = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const url = typeof d.url === 'string' ? d.url : '', nome = textoDe(d.nome, 120);
    if (!nome || vistos.has(url) || recusaDeEndereco(url) || erroUrlMapa(url)) continue;
    vistos.add(url);
    const n = d.nivelMax, a = d.area, id = d.id;
    const area = Array.isArray(a) && a.length === 4 && a.every((c, i) => typeof c === 'number' && Math.abs(c) <= (i % 2 ? 90 : 180)) ? (a as Favorito['area']) : null;
    lista.push({
      nome, url, tipo: url.includes('{bbox-epsg-3857}') ? 'wms' : 'tms', area,
      nivelMax: typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 24 ? n : 19,
      credito: textoDe(d.credito, 300), fonte: textoDe(d.fonte, 300), licenca: textoDe(d.licenca, 120), descricao: textoDe(d.descricao, 500),
      licencaUrl: paginaDe(d.licencaUrl), termosUrl: paginaDe(d.termosUrl),
      ...(typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? { id } : {}),
    });
  }
  return lista;
}
/** Aproveita só o que for válido; o resto volta ao padrão. */
export function lerConfig(dados: unknown): Config {
  const d = (dados && typeof dados === 'object' ? dados : {}) as Record<string, unknown>;
  const valido = Object.entries(VALORES).filter(([k, v]) => (v as readonly unknown[]).includes(d[k])).map(([k]) => [k, d[k]]);
  return { ...CONFIG_PADRAO, ...Object.fromEntries(valido), atalhos: lerAtalhos(d.atalhos) };
}

export interface Atualizacao {
  situacao: 'em-dia' | 'disponivel' | 'sem-git'; versao: string; novidades: string[];
  impedimento: string | null; // por que não dá para baixar agora
}
