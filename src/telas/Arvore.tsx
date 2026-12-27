import { useMemo, useState, type DragEvent } from 'react';
import { descendentes, type Lugar, type Pasta, type Posicao } from '../comum/projeto';
import { Icone } from './Icone';

const MAX_LINHAS = 300;
/** Cores muito escuras somem no fundo ameixa do ícone; para elas o fundo é claro. */
const escura = (cor: string) => {
  const n = parseInt(cor.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 75;
};
export interface AcoesArvore {
  ir(pontos: Posicao[]): void; abrirLugar(l: Lugar): void;
  // Sem estas, a árvore é só de leitura.
  mostrarLugar?(l: Lugar, sim: boolean): void; mostrarPasta?(p: Pasta, sim: boolean): void;
  editarPasta?(p: Pasta): void; mover?(id: string, destino: string | null): void;
}

export function Arvore({ pastas, lugares, acoes }: { pastas: Pasta[]; lugares: Lugar[]; acoes: AcoesArvore }) {
  const [trocadas, setTrocadas] = useState<ReadonlySet<string>>(new Set());
  const [alvo, setAlvo] = useState<string | null | undefined>(undefined);
  const porPai = useMemo(() => {
    const m = new Map<string | null, { pastas: Pasta[]; lugares: Lugar[] }>();
    const de = (id: string | null) => { let g = m.get(id); if (!g) m.set(id, (g = { pastas: [], lugares: [] })); return g; };
    for (const p of pastas) de(p.pai).pastas.push(p);
    for (const l of lugares) de(l.pasta).lugares.push(l);
    return m;
  }, [pastas, lugares]);

  const solta = (destino: string | null) => acoes.mover && {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('application/x-globolivre')) { e.preventDefault(); e.stopPropagation(); setAlvo(destino); } },
    onDragLeave: () => setAlvo(undefined),
    onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setAlvo(undefined); acoes.mover!(e.dataTransfer.getData('application/x-globolivre'), destino); },
  };
  const pega = (id: string) => acoes.mover && { draggable: true, onDragStart: (e: DragEvent) => { e.stopPropagation(); e.dataTransfer.setData('application/x-globolivre', id); } };

  const nivel = (pai: string | null) => {
    const g = porPai.get(pai);
    if (!g) return null;
    return (
      <ul className="lugares">
        {g.pastas.map((p) => {
          const filhos = porPai.get(p.id);
          const total = (filhos?.pastas.length ?? 0) + (filhos?.lugares.length ?? 0);
          const aberta = total <= 40 !== trocadas.has(p.id);
          return (
            <li key={p.id} {...pega(p.id)} {...solta(p.id)} className={alvo === p.id ? 'alvo' : ''}>
              <div className="linha">
                <button className="seta" aria-expanded={aberta} aria-label={`${aberta ? 'Fechar' : 'Abrir'} pasta ${p.nome}`}
                  onClick={() => setTrocadas((s) => { const n = new Set(s); if (!n.delete(p.id)) n.add(p.id); return n; })}>{aberta ? '▾' : '▸'}</button>
                {acoes.mostrarPasta && <input type="checkbox" checked={p.visivel} aria-label={`Mostrar pasta ${p.nome}`} onChange={(e) => acoes.mostrarPasta!(p, e.target.checked)} />}
                <button className="ir" title="Ver tudo que está na pasta" onClick={() => {
                  const ids = descendentes(pastas, p.id);
                  acoes.ir(lugares.filter((l) => l.pasta && ids.has(l.pasta)).flatMap((l) => l.pontos));
                }}><Icone nome="pasta" /><span>{p.nome}</span></button>
                {acoes.editarPasta && <button className="icone" aria-label={`Editar pasta ${p.nome}`} title="Editar pasta" onClick={() => acoes.editarPasta!(p)}><Icone nome="editar" /></button>}
              </div>
              {aberta && nivel(p.id)}
            </li>
          );
        })}
        {g.lugares.slice(0, MAX_LINHAS).map((l) => (
          <li key={l.id} {...pega(l.id)}>
            <div className={pastas.length ? 'linha recuo' : 'linha'}>
              {acoes.mostrarLugar && <input type="checkbox" checked={l.visivel} aria-label={`Mostrar ${l.nome}`} onChange={(e) => acoes.mostrarLugar!(l, e.target.checked)} />}
              <button className="ir" title="Ir até o lugar" onClick={() => acoes.ir(l.pontos)}>
                <span className={escura(l.cor) ? 'cor clara' : 'cor'} style={{ color: l.cor }}><Icone nome={l.tipo} /></span><span>{l.nome}</span>
              </button>
              <button className="icone" aria-label={`${acoes.mostrarLugar ? 'Editar' : 'Ver'} ${l.nome}`} title={acoes.mostrarLugar ? 'Editar' : 'Ver informações'} onClick={() => acoes.abrirLugar(l)}><Icone nome={acoes.mostrarLugar ? 'editar' : 'info'} /></button>
            </div>
          </li>
        ))}
        {g.lugares.length > MAX_LINHAS && <li className="vazio">e mais {(g.lugares.length - MAX_LINHAS).toLocaleString('pt-BR')} no globo</li>}
      </ul>
    );
  };
  return <div {...solta(null)} className={alvo === null ? 'alvo' : ''}>{nivel(null)}</div>;
}
