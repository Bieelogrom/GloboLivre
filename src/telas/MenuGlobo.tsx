import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** `sub` troca o conteúdo do menu por outra lista, em vez de fechar. */
export type ItemGlobo = { nome: string; detalhe?: string; id?: string; acao?(): void; sub?: ItemGlobo[] } | '-';

/** Menu do botão direito. `aoFechar(true)` pede para o foco voltar para onde estava. */
export function MenuGlobo({ x, y, titulo, itens, aoFechar }: { x: number; y: number; titulo?: string; itens: ItemGlobo[]; aoFechar(devolverFoco: boolean): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [lugar, setLugar] = useState({ left: x, top: y });
  const [sub, setSub] = useState<string | null>(null);
  const aberto = itens.find((i): i is Exclude<ItemGlobo, '-'> => i !== '-' && i.nome === sub);
  const lista: ItemGlobo[] = aberto?.sub ? [{ nome: '‹ Voltar', id: 'voltar', acao: () => {} }, '-', ...aberto.sub] : itens;
  const veioDe = useRef<string | null>(null);
  const voltar = () => { veioDe.current = sub; setSub(null); };
  const fechar = useRef(aoFechar);
  useEffect(() => { fechar.current = aoFechar; });
  const botoes = () => [...ref.current!.querySelectorAll('button')];
  // Perto da borda, o menu abre para o outro lado do ponteiro e nunca sai da janela.
  useLayoutEffect(() => {
    const { offsetWidth: l, offsetHeight: a } = ref.current!;
    const caber = (p: number, tamanho: number, janela: number) => Math.max(4, p + tamanho > janela - 4 ? Math.min(p - tamanho, janela - tamanho - 4) : p);
    setLugar({ left: caber(x, l, innerWidth), top: caber(y, a, innerHeight) });
    const b = botoes();
    (b.find((e) => !sub && e.dataset.nome === veioDe.current) ?? b[sub ? 1 : 0])?.focus({ preventScroll: true });
  }, [x, y, sub]);
  useEffect(() => {
    const fora = (e: Event) => { if (!ref.current?.contains(e.target as Node)) fechar.current(false); };
    const sair = () => fechar.current(false);
    addEventListener('pointerdown', fora, true);
    addEventListener('wheel', fora, true);
    addEventListener('resize', sair);
    addEventListener('blur', sair);
    return () => {
      removeEventListener('pointerdown', fora, true);
      removeEventListener('wheel', fora, true);
      removeEventListener('resize', sair);
      removeEventListener('blur', sair);
    };
  }, []);
  function tecla(e: globalThis.KeyboardEvent) {
    const lista = botoes(), i = lista.indexOf(document.activeElement as HTMLButtonElement);
    const destino = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: lista.length - 1 }[e.key];
    if (destino !== undefined) lista[(destino + lista.length) % lista.length].focus();
    else if (sub && (e.key === 'Escape' || e.key === 'ArrowLeft')) voltar();
    else if (e.key === 'ArrowRight' && (e.target as HTMLElement).ariaHasPopup) (e.target as HTMLElement).click();
    else if (e.key === 'Escape' || e.key === 'Tab') aoFechar(true);
    else return; // Enter e espaço acionam o botão sozinhos
    e.preventDefault();
    e.stopPropagation();
  }
  // Na janela, para as teclas valerem mesmo que o foco saia do menu.
  const teclar = useRef(tecla);
  useEffect(() => { teclar.current = tecla; });
  useEffect(() => {
    const ouvir = (e: globalThis.KeyboardEvent) => teclar.current(e);
    addEventListener('keydown', ouvir, true);
    return () => removeEventListener('keydown', ouvir, true);
  }, []);
  return (
    <div ref={ref} className="itens menu-globo" role="menu" aria-label="Opções do ponto no globo" style={lugar}
      // Clicar no nome, em um traço ou na borda não tira o foco do item.
      onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      {titulo && <p role="presentation">{titulo}</p>}
      {lista.map((it, k) => it === '-' ? <hr key={k} /> : (
        <button key={it.id ?? it.nome} role="menuitem" tabIndex={-1} data-nome={it.nome} data-formato={it.id === 'voltar' ? undefined : it.id} aria-haspopup={it.sub ? 'menu' : undefined}
          onClick={() => { if (it.sub) setSub(it.nome); else if (it.id === 'voltar') voltar(); else { aoFechar(true); it.acao?.(); } }}>
          <span>{it.nome}{it.detalhe && <small>{it.detalhe}</small>}</span>
        </button>
      ))}
    </div>
  );
}
