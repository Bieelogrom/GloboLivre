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
  salvarArquivo(bytes: ArrayBuffer | Uint8Array, nome: string, tipo: 'png' | 'kml' | 'kmz'): Promise<string | null>;
  escolherDados(): Promise<{ nome: string; bytes: ArrayBuffer } | null>;
  /** `origem` é o endereço do arquivo que apontou para este; null quando foi digitado pela pessoa. */
  baixar(url: string, origem: string | null): Promise<{ url: string; bytes: ArrayBuffer }>;
  aoFechar(salvarAgora: () => Promise<void>): () => void;
}
declare global { interface Window { globolivre: Api } }
export const api = window.globolivre;
/** O Electron acrescenta um prefixo técnico às mensagens de erro; aqui ele é retirado. */
export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
