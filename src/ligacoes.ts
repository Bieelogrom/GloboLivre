import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagem } from './api';
import type { Conteudo } from './comum/dados';
import type { Ligacao } from './comum/projeto';
import { importarUrl } from './importar';

export interface EstadoLigacao { carregando: boolean; erro: string; em: number; conteudo: Conteudo | null }
const VAZIO: EstadoLigacao = { carregando: false, erro: '', em: 0, conteudo: null };

/** Mantém em memória o conteúdo das ligações: baixa ao abrir, no intervalo escolhido e quando se pede. */
export function useLigacoes(ligacoes: Ligacao[]) {
  const [estados, setEstados] = useState<Record<string, EstadoLigacao>>({});
  const ativos = useRef(new Map<string, AbortController>());
  const baixados = useRef(new Map<string, string>());

  const atualizar = useCallback(async (l: Ligacao) => {
    ativos.current.get(l.id)?.abort();
    const c = new AbortController();
    ativos.current.set(l.id, c);
    const por = (p: Partial<EstadoLigacao>) => { if (!c.signal.aborted) setEstados((e) => ({ ...e, [l.id]: { ...(e[l.id] ?? VAZIO), ...p } })); };
    por({ carregando: true });
    // Se a atualização falhar, os dados anteriores continuam na tela.
    try { por({ conteudo: await importarUrl(l.url, c.signal), carregando: false, erro: '', em: Date.now() }); }
    catch (e) { por({ carregando: false, erro: mensagem(e) }); }
    finally { if (ativos.current.get(l.id) === c) ativos.current.delete(l.id); }
  }, []);

  useEffect(() => {
    const ids = new Set(ligacoes.map((l) => l.id));
    for (const l of ligacoes) if (baixados.current.get(l.id) !== l.url) { baixados.current.set(l.id, l.url); void atualizar(l); }
    for (const id of baixados.current.keys()) if (!ids.has(id)) { baixados.current.delete(id); ativos.current.get(id)?.abort(); }
  }, [ligacoes, atualizar]);
  const agenda = JSON.stringify(ligacoes.filter((l) => l.intervalo).map((l) => [l.id, l.intervalo]));
  const lista = useRef(ligacoes);
  useEffect(() => { lista.current = ligacoes; });
  useEffect(() => {
    const t = (JSON.parse(agenda) as [string, number][]).map(([id, min]) => setInterval(() => {
      const l = lista.current.find((x) => x.id === id);
      if (l?.visivel && !ativos.current.has(l.id)) void atualizar(l); // fonte lenta: termina a carga antes de começar outra
    }, min * 60_000));
    return () => t.forEach(clearInterval);
  }, [agenda, atualizar]);
  useEffect(() => { const a = ativos.current; const b = baixados.current; return () => { a.forEach((c) => c.abort()); b.clear(); }; }, []);
  return { estados, atualizar };
}
