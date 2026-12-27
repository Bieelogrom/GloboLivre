import { lerAtalhos, type Personalizados } from './atalhos.ts';
import type { Coordenadas, CopiaCoordenadas, Separador, Unidades } from './projeto';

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
export const CONFIG_PADRAO: Config = { tema: 'sistema', frases: true, procurarAtualizacoes: true, unidades: 'metrico', coordenadas: 'decimal', fonte: 'normal', atalhos: {},
  copiarCoordenadas: 'ponto', separador: 'virgula', copiarEndereco: 'curto' };

const VALORES: { [K in Exclude<keyof Config, 'atalhos'>]: readonly Config[K][] } = {
  tema: ['sistema', 'claro', 'escuro'], frases: [true, false], procurarAtualizacoes: [true, false],
  unidades: ['metrico', 'imperial', 'nautico'], coordenadas: ['decimal', 'gms', 'gm'],
  fonte: ['pequena', 'normal', 'grande', 'muito-grande'],
  copiarCoordenadas: ['ponto', 'virgula', 'gms', 'gm', 'projeto'], separador: ['virgula', 'ponto'], copiarEndereco: ['curto', 'completo'],
};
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
