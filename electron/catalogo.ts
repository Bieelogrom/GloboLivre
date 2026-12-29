// Consulta o catálogo público de mapas (NextGIS QMS). Só quando a pessoa procura; nada dela vai junto além do texto
// procurado. Sem dependência do Electron: quem faz o pedido e resolve nomes é o processo principal.
import { servidores } from './porteiro.ts';
import { lerDetalhe, lerLista, MAX_PAGINA, POR_PAGINA, PROCURA_CANCELADA, type DetalheBruto, type ItemCatalogo } from '../src/comum/catalogo.ts';

export const BASE = 'https://qms.nextgis.com/api/v1/geoservices/';
export const MAX_RESPOSTA = 2 * 1024 * 1024;
export const PRAZO = 15_000;
const MAX_GUARDADOS = 100;
/** Na lista completa: itens por página (o máximo do catálogo) e teto de páginas por tipo, hoje 5 (TMS) e 1 (WMS). */
export const PAGINA_COMPLETA = 200;
export const MAX_PAGINAS = 20;
export const PRAZO_COMPLETO = 60_000; // a lista toda, não cada página
const DEMOROU = 'O catálogo demorou demais para responder.';
const INCOMPREENSIVEL = 'O catálogo respondeu algo que o programa não entende.';

type Consultar = (url: string, sinal: AbortSignal) => Promise<unknown>;
type Pedir = (url: string, opcoes: { signal: AbortSignal; redirect: 'error'; credentials: 'omit'; cache: 'no-store' }) => Promise<Response>;

/** Um pedido, sem seguir redirecionamento, com prazo e tamanho limitados. `pedir` é o net.fetch. */
export function consultarPelaRede(pedir: Pedir, prazo = PRAZO): Consultar {
  return async (url, cancelar) => {
    const limite = AbortSignal.timeout(prazo);
    let texto: string;
    try {
      const r = await pedir(url, { signal: AbortSignal.any([cancelar, limite]), redirect: 'error', credentials: 'omit', cache: 'no-store' });
      if (!r.ok) throw new Error(r.status === 404 ? 'Este mapa não está mais no catálogo.' : `O catálogo respondeu com erro ${r.status}.`);
      const partes: Uint8Array[] = [];
      let total = 0;
      for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
        total += p.length;
        if (total > MAX_RESPOSTA) throw new Error(INCOMPREENSIVEL);
        partes.push(p);
      }
      texto = Buffer.concat(partes).toString('utf8');
    } catch (e) {
      if (cancelar.aborted) throw new Error(PROCURA_CANCELADA);
      if (limite.aborted) throw new Error(DEMOROU);
      if (e instanceof Error && /catálogo/.test(e.message)) throw e;
      throw new Error('Não foi possível consultar o catálogo de mapas. Confira a conexão.');
    }
    try { return JSON.parse(texto) as unknown; } catch { throw new Error(INCOMPREENSIVEL); }
  };
}

/**
 * Servidores de endereços que vieram do catálogo, agora ou em um favorito guardado antes: a pessoa não os digitou,
 * e gravar o projeto não os permite. A lista só cresce: tirar o favorito não faz o endereço virar digitado.
 */
export class DoCatalogo {
  private vistos = new Set<string>();

  anotar(...urls: (string | undefined)[]): void {
    for (const url of urls) if (url) for (const s of servidores(url)) this.vistos.add(s);
  }

  /** Só os favoritos com número de catálogo: os demais a própria pessoa digitou ou vêm com o programa. */
  favoritos(lista: readonly { url: string; id?: number }[]): void {
    this.anotar(...lista.filter((f) => f.id !== undefined).map((f) => f.url));
  }

  /** Dos `urls` do projeto, os que podem contar como digitados pela pessoa. */
  digitaveis(urls: string[]): string[] {
    return urls.filter((u) => !servidores(u).some((s) => this.vistos.has(s)));
  }
}

export interface Completo { itens: ItemCatalogo[]; total: number; incompleto: boolean }

export class Catalogo {
  private lista: Promise<Completo> | null = null; // em andamento, ou inteira
  private guardados = new Map<string, unknown>(); // por endereço, só nesta execução
  private procura: AbortController | null = null;
  private consultar: Consultar;
  private apontaParaLocal: (url: string) => Promise<boolean>;
  private prazoCompleto: number;
  constructor(consultar: Consultar, apontaParaLocal: (url: string) => Promise<boolean>, prazoCompleto = PRAZO_COMPLETO) {
    this.consultar = consultar; this.apontaParaLocal = apontaParaLocal; this.prazoCompleto = prazoCompleto;
  }

  private async obter<T>(url: string, ler: (v: unknown) => T, sinal: AbortSignal): Promise<T> {
    const ja = this.guardados.get(url);
    if (ja !== undefined) return ja as T;
    const lido = ler(await this.consultar(url, sinal));
    if (this.guardados.size >= MAX_GUARDADOS) this.guardados.delete(this.guardados.keys().next().value!);
    this.guardados.set(url, lido);
    return lido;
  }

  procurar(texto: unknown, tipo: unknown, pagina: unknown): Promise<{ itens: ItemCatalogo[]; total: number }> {
    this.procura?.abort();
    this.procura = new AbortController();
    const n = typeof pagina === 'number' && Number.isInteger(pagina) ? Math.min(MAX_PAGINA, Math.max(1, pagina)) : 1;
    const q = new URLSearchParams({ format: 'json', search: (typeof texto === 'string' ? texto : '').trim().slice(0, 100), limit: String(POR_PAGINA), offset: String((n - 1) * POR_PAGINA) });
    if (tipo === 'tms' || tipo === 'wms') q.set('type', tipo);
    return this.obter(`${BASE}?${q}`, lerLista, this.procura.signal);
  }

  /** Todos os TMS e WMS. Quem pede enquanto a consulta anda espera a mesma; só a lista inteira fica guardada. */
  completo(): Promise<Completo> {
    this.lista ??= this.listar().then(
      (r) => { if (r.incompleto) this.lista = null; return r; },
      (e) => { this.lista = null; throw e; },
    );
    return this.lista;
  }

  private async listar(): Promise<Completo> {
    // Só o prazo total cancela a lista: procurar não. A espera termina nele mesmo que um pedido não atenda ao sinal.
    const prazo = new AbortController();
    let vencer!: (erro: Error) => void;
    const vencido = new Promise<never>((_, falha) => { vencer = falha; });
    vencido.catch(() => {});
    const relogio = setTimeout(() => { prazo.abort(); vencer(new Error(DEMOROU)); }, this.prazoCompleto);
    const achados = new Map<number, ItemCatalogo>();
    let falha: unknown;
    let incompleto = false;
    const pagina = async (tipo: 'tms' | 'wms', n: number): Promise<number> => {
      if (prazo.signal.aborted) { incompleto = true; return 0; }
      try {
        const q = new URLSearchParams({ format: 'json', type: tipo, limit: String(PAGINA_COMPLETA), offset: String(n * PAGINA_COMPLETA) });
        const r = lerLista(await Promise.race([vencido, this.consultar(`${BASE}?${q}`, prazo.signal)]), PAGINA_COMPLETA);
        for (const i of r.itens) if (i.tipo === tipo) achados.set(i.id, i);
        return r.total;
      } catch (e) { falha ??= prazo.signal.aborted ? new Error(DEMOROU) : e; incompleto = true; return 0; }
    };
    const tipos = ['tms', 'wms'] as const;
    // A primeira página de cada tipo diz quantas faltam. Nunca há mais de dois pedidos ao mesmo tempo.
    const totais = await Promise.all(tipos.map((t) => pagina(t, 0)));
    const resto = tipos.flatMap((tipo, i) => {
      const paginas = Math.ceil(totais[i] / PAGINA_COMPLETA);
      if (paginas > MAX_PAGINAS) incompleto = true;
      return Array.from({ length: Math.max(0, Math.min(paginas, MAX_PAGINAS) - 1) }, (_, n) => [tipo, n + 1] as const);
    });
    const trabalhar = async () => { for (let p = resto.shift(); p; p = resto.shift()) await pagina(...p); };
    await Promise.all([trabalhar(), trabalhar()]);
    clearTimeout(relogio);
    // Sem falha de pedido e sem nada: o catálogo anunciou mais do que se busca e não mandou item algum.
    if (!achados.size && incompleto) throw falha ?? new Error(INCOMPREENSIVEL);
    const ordem = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
    const itens = [...achados.values()].sort((a, b) => ordem.compare(a.nome, b.nome) || a.id - b.id);
    return { itens, total: itens.length, incompleto };
  }

  async detalhar(id: unknown): Promise<DetalheBruto> {
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) throw new Error('Mapa inválido.');
    const d = await this.obter(`${BASE}${id}/?format=json`, lerDetalhe, new AbortController().signal);
    const url = d.mapa?.url ?? d.wms?.url;
    // Um nome público que aponta para a rede local também fica de fora. Conferido a cada vez, fora do que se guarda.
    if (url && await this.apontaParaLocal(url)) return { ...d, mapa: null, wms: undefined, motivo: 'O endereço deste mapa aponta para uma rede local.' };
    return d;
  }
}
