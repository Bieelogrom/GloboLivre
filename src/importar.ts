import { api, mensagem } from './api';
import type { Conteudo } from './comum/dados';

const MAX_LINKS = 20;
const MAX_NIVEL = 3;

function ler(bytes: Uint8Array, nome: string, sinal: AbortSignal): Promise<Conteudo> {
  return new Promise((ok, falha) => {
    const w = new Worker(new URL('./leitor.worker.ts', import.meta.url), { type: 'module' });
    const fim = () => { w.terminate(); sinal.removeEventListener('abort', parar); };
    const parar = () => { fim(); falha(sinal.reason); };
    if (sinal.aborted) { parar(); return; }
    sinal.addEventListener('abort', parar);
    w.onmessage = (e: MessageEvent<{ ok?: Conteudo; erro?: string }>) => { fim(); if (e.data.ok) ok(e.data.ok); else falha(new Error(e.data.erro)); };
    w.onerror = () => { fim(); falha(new Error('Não foi possível ler os dados.')); };
    w.postMessage({ bytes, nome });
  });
}

/** Baixa e junta, dentro das pastas de origem, os KML apontados pelo primeiro, com limite de quantidade e profundidade. */
async function seguirLinks(raiz: Conteudo, base: string | null, sinal: AbortSignal) {
  const vistos = new Set(base ? [base] : []);
  const falhas: string[] = [];
  let fila = raiz.links.map((l) => ({ ...l, base }));
  let feitos = 0;
  for (let nivel = 0; fila.length && nivel < MAX_NIVEL; nivel++) {
    const proxima: typeof fila = [];
    for (const l of fila) {
      sinal.throwIfAborted();
      let url: string;
      try { url = new URL(l.href, l.base ?? undefined).href; } catch { falhas.push(l.nome); continue; }
      if (vistos.has(url)) continue;
      if (feitos >= MAX_LINKS) { falhas.push(l.nome); continue; }
      vistos.add(url);
      feitos++;
      try {
        const r = await api.baixar(url, l.base ?? 'arquivo:');
        const c = await ler(new Uint8Array(r.bytes), l.nome, sinal);
        const id = crypto.randomUUID();
        raiz.pastas.push({ id, nome: l.nome, pai: l.pasta, visivel: true }, ...c.pastas.map((p) => ({ ...p, pai: p.pai ?? id })));
        for (const x of c.lugares) raiz.lugares.push({ ...x, pasta: x.pasta ?? id });
        raiz.avisos.push(...c.avisos.filter((a) => !raiz.avisos.includes(a)));
        proxima.push(...c.links.map((x) => ({ ...x, pasta: x.pasta ?? id, base: r.url })));
      } catch (e) { sinal.throwIfAborted(); falhas.push(l.nome); console.warn('link de rede:', mensagem(e)); }
    }
    fila = proxima;
  }
  if (fila.length) falhas.push(...fila.map((l) => l.nome));
  if (falhas.length) raiz.avisos.push(`Links de rede que não abriram (${falhas.length}): ${falhas.slice(0, 5).join(', ')}`);
  raiz.links = [];
  return raiz;
}

export async function importarUrl(url: string, sinal: AbortSignal): Promise<Conteudo> {
  const r = await api.baixar(url, null);
  sinal.throwIfAborted();
  const nome = decodeURIComponent(new URL(r.url).pathname.split('/').pop() || new URL(r.url).hostname);
  return seguirLinks(await ler(new Uint8Array(r.bytes), nome, sinal), r.url, sinal);
}
export const importarArquivo = async (a: { nome: string; bytes: ArrayBuffer }, sinal: AbortSignal) =>
  seguirLinks(await ler(new Uint8Array(a.bytes), a.nome, sinal), null, sinal);
