import type { Atualizacao, Config } from './comum/config';
import type { Aberto, Projeto, Recente } from './comum/projeto';

export interface Api {
  recentes(): Promise<Recente[]>;
  esquecer(caminho: string): Promise<Recente[]>;
  criar(projeto: Projeto): Promise<Aberto | null>;
  abrir(caminho?: string): Promise<Aberto | null>;
  salvar(projeto: Projeto): Promise<void>;
  sair(): Promise<void>;
  config(): Promise<Config>;
  mudarConfig(p: Partial<Config>): Promise<void>;
  procurarAtualizacao(): Promise<Atualizacao>;
  aplicarAtualizacao(): Promise<void>;
  salvarImagem(png: ArrayBuffer, nome: string): Promise<string | null>;
  aoFechar(salvarAgora: () => Promise<void>): () => void;
}
declare global { interface Window { globolivre: Api } }
export const api = window.globolivre;
/** O Electron acrescenta um prefixo técnico às mensagens de erro; aqui ele é retirado. */
export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
