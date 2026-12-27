import { api, mensagem, type ArquivoEscolhido } from './api';
import { SistemaDesconhecido } from './comum/coordenadas.ts';
import type { Conteudo } from './comum/dados.ts';
import { decodificarUrl, juntar, LIMITE_LUGARES } from './comum/montagem.ts';
import type { Pedido } from './leitor.worker';

export { SistemaDesconhecido };

const MAX_LINKS = 20;
const MAX_NIVEL = 3;
// A leitura não avisa o andamento; o prazo é o total, folgado para 100 MB em um computador lento.
const PRAZO = 5 * 60_000;

function ler(pedido: Pedido, sinal: AbortSignal): Promise<Conteudo> {
  return new Promise((ok, falha) => {
    const w = new Worker(new URL('./leitor.worker.ts', import.meta.url), { type: 'module' });
    const fim = () => { clearTimeout(prazo); w.terminate(); sinal.removeEventListener('abort', parar); };
    const parar = () => { fim(); falha(sinal.reason); };
    const prazo = setTimeout(() => { fim(); falha(new Error('A leitura passou de 5 minutos e foi interrompida. O arquivo pode estar danificado; se não estiver, divida-o em partes menores.')); }, PRAZO);
    if (sinal.aborted) { parar(); return; }
    sinal.addEventListener('abort', parar);
    w.onmessage = (e: MessageEvent<{ ok?: Conteudo; erro?: string; semSistema?: boolean }>) => {
      fim();
      if (e.data.ok) ok(e.data.ok);
      else falha(e.data.semSistema ? new SistemaDesconhecido(e.data.erro) : new Error(e.data.erro));
    };
    w.onerror = () => { fim(); falha(new Error('Não foi possível ler os dados. O arquivo pode ser grande demais para a memória.')); };
    w.postMessage(pedido);
  });
}

/** Baixa e junta, dentro das pastas de origem, os KML apontados pelo primeiro, com limite de quantidade e profundidade. */
async function seguirLinks(raiz: Conteudo, base: string | null, sinal: AbortSignal, epsg?: number) {
  const vistos = new Set(base ? [base] : []);
  const falhas: string[] = [];
  let fila = raiz.links.map((l) => ({ ...l, base }));
  let feitos = 0;
  for (let nivel = 0; fila.length && nivel < MAX_NIVEL; nivel++) {
    const proxima: typeof fila = [];
    for (const l of fila) {
      sinal.throwIfAborted();
      if (raiz.lugares.length >= LIMITE_LUGARES) { falhas.push(l.nome); continue; }
      let url: string;
      try { url = new URL(l.href, l.base ?? undefined).href; } catch { falhas.push(l.nome); continue; }
      if (vistos.has(url)) continue;
      if (feitos >= MAX_LINKS) { falhas.push(l.nome); continue; }
      vistos.add(url);
      feitos++;
      try {
        const r = await api.baixar(url, l.base ?? 'arquivo:');
        const c = await ler({ bytes: new Uint8Array(r.bytes), nome: l.nome, epsg }, sinal);
        const id = juntar(raiz, c, l);
        if (id) proxima.push(...c.links.map((x) => ({ ...x, pasta: x.pasta ?? id, base: r.url })));
      } catch (e) { sinal.throwIfAborted(); falhas.push(l.nome); console.warn('link de rede:', mensagem(e)); }
    }
    fila = proxima;
  }
  if (fila.length) falhas.push(...fila.map((l) => l.nome));
  if (falhas.length) raiz.avisos.push(`Links de rede que não abriram (${falhas.length}): ${falhas.slice(0, 5).join(', ')}`);
  raiz.links = [];
  return raiz;
}

export async function importarUrl(url: string, sinal: AbortSignal, epsg?: number): Promise<Conteudo> {
  const r = await api.baixar(url, null);
  sinal.throwIfAborted();
  const nome = decodificarUrl(new URL(r.url).pathname.split('/').pop() || new URL(r.url).hostname);
  return seguirLinks(await ler({ bytes: new Uint8Array(r.bytes), nome, epsg }, sinal), r.url, sinal, epsg);
}
export const importarArquivo = async (a: ArquivoEscolhido, sinal: AbortSignal, epsg?: number) =>
  seguirLinks(await ler({
    bytes: new Uint8Array(a.bytes), nome: a.nome, epsg,
    extras: a.extras?.map((e) => ({ nome: e.nome, bytes: new Uint8Array(e.bytes) })),
  }, sinal), null, sinal, epsg);
