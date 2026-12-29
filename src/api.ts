import { umWmsPorVez, type DetalheBruto, type DetalheCatalogo, type ItemCatalogo, type TipoBusca } from './comum/catalogo';
import { decodificadorDe } from './comum/codificacao';
import type { Atualizacao, Config, Favorito } from './comum/config';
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
  /** Mapas guardados para todos os projetos, em um arquivo à parte da configuração. */
  favoritos(): Promise<Favorito[]>;
  /** Troca a lista inteira. Falha se não der para gravar. */
  guardarFavoritos(lista: Favorito[]): Promise<void>;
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
  /**
   * Procura no catálogo público de mapas (só quando a pessoa procura). `pagina` começa em 1, com 20 itens. Uma procura
   * nova cancela a anterior, que falha com "Procura cancelada.": a tela deve ignorar esse erro.
   */
  procurarMapas(texto: string, tipo: TipoBusca, pagina: number): Promise<{ itens: ItemCatalogo[]; total: number }>;
  /**
   * Fonte, licença e o mapa pronto para `novoMapa`; quando não dá para usar, `mapa` é null e `motivo` diz por quê.
   * Um WMS por vez: o pedido novo faz o anterior falhar com "Procura cancelada.", que a tela deve ignorar.
   */
  detalharMapa(id: number): Promise<DetalheCatalogo>;
  /**
   * Todos os mapas TMS e WMS do catálogo, em ordem alfabética, sem repetidos. Só chamar quando a pessoa abrir o
   * catálogo. `incompleto`: parte das páginas falhou (chamar de novo tenta outra vez); sem nada, falha com o motivo.
   */
  catalogoCompleto(): Promise<{ itens: ItemCatalogo[]; total: number; incompleto: boolean }>;
}
declare global { interface Window { globolivre: Api } }
/** Para um WMS, lê aqui a lista de camadas do serviço (o processo principal não carrega o leitor de XML). */
async function lerServico(url: string) {
  const { lerCapacidades, urlCapacidades } = await import('./comum/wms');
  // A origem "catalogo:" diz que o endereço não foi digitado: nada da rede local é acessado.
  const { bytes } = await window.globolivre.baixar(urlCapacidades(url), 'catalogo:');
  const dados = new Uint8Array(bytes);
  const declarada = /^[^>]*encoding=["']([\w.-]+)["']/.exec(new TextDecoder('windows-1252').decode(dados.subarray(0, 200)))?.[1];
  return lerCapacidades(decodificadorDe(declarada ?? 'utf-8')(dados), url);
}
const detalharMapa = umWmsPorVez(async (id) => await window.globolivre.detalharMapa(id) as DetalheBruto, lerServico, (e) => mensagem(e));
export const api: Api = { ...window.globolivre, detalharMapa };
/** O Electron acrescenta um prefixo técnico às mensagens de erro; aqui ele é retirado. */
export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
