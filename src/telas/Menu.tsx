import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export type Item = { nome: string; atalho?: string; marcado?: boolean; desativado?: boolean; devolveFoco?: boolean; acao(): void } | '-';
export interface GrupoMenu { nome: string; itens: Item[] }

/** Barra de menus: clique ou setas para andar, Esc para fechar. */
export function Menu({ grupos }: { grupos: GrupoMenu[] }) {
  const [aberto, setAberto] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (aberto === null) return;
    const fora = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(null); };
    addEventListener('pointerdown', fora, true);
    return () => removeEventListener('pointerdown', fora, true);
  }, [aberto]);
  const focar = (seletor: string) => requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(seletor)?.focus());

  function tecla(e: KeyboardEvent) {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (passo) {
      const atual = aberto ?? grupos.findIndex((g) => g.nome === (e.target as HTMLElement).textContent);
      const novo = (atual + passo + grupos.length) % grupos.length;
      if (aberto !== null) setAberto(novo);
      focar(aberto !== null ? '.itens button:not(:disabled)' : `[data-grupo="${novo}"]`);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const itens = [...(ref.current?.querySelectorAll<HTMLElement>('.itens button:not(:disabled)') ?? [])];
      if (itens.length) itens[(itens.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length].focus();
      else { setAberto(Number((e.target as HTMLElement).dataset.grupo)); focar('.itens button:not(:disabled)'); }
    } else if (e.key === 'Escape' && aberto !== null) { focar(`[data-grupo="${aberto}"]`); setAberto(null); } else return;
    e.preventDefault();
  }

  return (
    <div className="menu" role="menubar" ref={ref} onKeyDown={tecla}>
      {grupos.map((g, i) => (
        <div key={g.nome}>
          <button role="menuitem" aria-haspopup="menu" aria-expanded={aberto === i} data-grupo={i}
            onClick={() => setAberto(aberto === i ? null : i)} onPointerEnter={() => { if (aberto !== null) setAberto(i); }}>{g.nome}</button>
          {aberto === i && (
            <div className="itens" role="menu" aria-label={g.nome}>
              {g.itens.map((it, k) => it === '-' ? <hr key={k} /> : (
                <button key={it.nome} disabled={it.desativado} role={it.marcado === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.marcado} aria-keyshortcuts={it.atalho}
                  onClick={() => {
                    // Quem abre uma janela deixa o foco no menu, para ele voltar ali quando ela fechar.
                    if (it.devolveFoco) ref.current?.querySelector<HTMLElement>(`[data-grupo="${i}"]`)?.focus();
                    setAberto(null);
                    it.acao();
                  }}>
                  <i aria-hidden="true">{it.marcado ? '✓' : ''}</i>{it.nome}{it.atalho && <kbd data-atalho={it.atalho} />}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
