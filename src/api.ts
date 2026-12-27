import type { Atualizacao, Config } from './comum/config';
import type { Aberto, Projeto, Recente } from './comum/projeto';

export interface ArquivoEscolhido {
  nome: string; bytes: ArrayBuffer;
  /** Arquivos de mesmo nome que completam um .shp ou .mif. */
  extras?: { nome: string; bytes: ArrayBuffer }[];
}

export interface Api {
  recentes(): Promise<Recente[]>;
  esquecer(caminho: string): Promise<Recente[]>;
  criar(projeto: Projeto): Promise<Aberto | null>;
  abrir(caminho?: string): Promise<Aberto | null>;
  /** `caminho` é o do projeto que se quer gravar: se outro estiver aberto, a gravação é recusada. */
  salvar(projeto: Projeto, caminho: string): Promise<void>;
  sair(): Promise<void>;
  /** Abre o projeto pedido por dois cliques no arquivo, se houver um esperando. */
  abrirPendente(): Promise<Aberto | null>;
  aoPedirAbertura(f: () => void): () => void;
  /** Há ficha de lugar ou desenho não guardado: o processo principal pergunta antes de descartar. */
  avisarRascunho(tem: boolean): Promise<void>;
  /** Guarda a permissão para os endereços que vieram em `Aberto.locais`. */
  permitirLocais(): Promise<void>;
  config(): Promise<Config>;
  mudarConfig(p: Partial<Config>): Promise<void>;
  procurarAtualizacao(): Promise<Atualizacao>;
  aplicarAtualizacao(): Promise<void>;
  salvarArquivo(bytes: ArrayBuffer | Uint8Array, nome: string, tipo: 'png' | 'kml' | 'kmz'): Promise<string | null>;
  escolherDados(): Promise<ArquivoEscolhido | null>;
  /** `origem` é o endereço do arquivo que apontou para este; null quando foi digitado pela pessoa. */
  baixar(url: string, origem: string | null): Promise<{ url: string; bytes: ArrayBuffer }>;
  /** Endereços do projeto aberto cujos pedidos foram barrados por irem à rede local. */
  barrados(): Promise<string[]>;
  aoBarrar(f: (urls: string[]) => void): () => void;
  aoFechar(salvarAgora: () => Promise<void>): () => void;
}
declare global { interface Window { globolivre: Api } }
export const api = window.globolivre;
/** O Electron acrescenta um prefixo técnico às mensagens de erro; aqui ele é retirado. */
export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
