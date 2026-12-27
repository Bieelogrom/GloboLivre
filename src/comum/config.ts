import type { Coordenadas, Unidades } from './projeto';

export type Tema = 'sistema' | 'claro' | 'escuro';
export interface Config {
  tema: Tema; frases: boolean; procurarAtualizacoes: boolean;
  unidades: Unidades; coordenadas: Coordenadas; // valores iniciais dos novos projetos
}
export const CONFIG_PADRAO: Config = { tema: 'sistema', frases: true, procurarAtualizacoes: true, unidades: 'metrico', coordenadas: 'decimal' };

const VALORES: { [K in keyof Config]: readonly Config[K][] } = {
  tema: ['sistema', 'claro', 'escuro'], frases: [true, false], procurarAtualizacoes: [true, false],
  unidades: ['metrico', 'imperial', 'nautico'], coordenadas: ['decimal', 'gms', 'gm'],
};
/** Aproveita só o que for válido; o resto volta ao padrão. */
export function lerConfig(dados: unknown): Config {
  const d = (dados && typeof dados === 'object' ? dados : {}) as Record<string, unknown>;
  const valido = Object.entries(VALORES).filter(([k, v]) => (v as readonly unknown[]).includes(d[k])).map(([k]) => [k, d[k]]);
  return { ...CONFIG_PADRAO, ...Object.fromEntries(valido) };
}

export interface Atualizacao {
  situacao: 'em-dia' | 'disponivel' | 'sem-git'; versao: string; novidades: string[];
  impedimento: string | null; // por que não dá para baixar agora
}
