import { memo, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { descendentes, formatarContagem, nomeEmFrase, type Lugar, type Pasta, type Posicao } from '../comum/projeto';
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

/** "Abrir todas" ou "fechar todas". Cada pedido é um objeto novo, para valer mesmo se repetido. */
export interface ComandoPastas { abrir: boolean }

interface Props { pastas: Pasta[]; lugares: Lugar[]; acoes: AcoesArvore; comando?: ComandoPastas | null }

/**
 * A tela em volta se redesenha a cada movimento do mouse sobre o globo, e a lista pode ter milhares de linhas:
 * ela só é refeita quando muda o que aparece. `acoes` chega com funções novas a cada desenho, então a lista
 * recebe intermediárias fixas, que sempre chamam as mais recentes.
 */
export function Arvore({ acoes, ...dados }: Props) {
  const atuais = useRef(acoes);
  useLayoutEffect(() => { atuais.current = acoes; });
  // Quais ações existem decide o que é desenhado (só leitura ou não).
  const nomes = Object.entries(acoes).filter(([, f]) => f).map(([n]) => n).join();
  const fixas = useMemo(() => Object.fromEntries(nomes.split(',').map((n) => [n, (...args: unknown[]) =>
    (atuais.current[n as keyof AcoesArvore] as (...a: unknown[]) => void)(...args)])) as unknown as AcoesArvore, [nomes]);
  // O separador dos números é global; uma amostra faz a lista ser refeita quando ele muda.
  return <Lista {...dados} acoes={fixas} amostra={formatarContagem(1000)} />;
}

const Lista = memo(function Lista({ pastas, lugares, acoes, comando = null }: Props & { amostra: string }) {
  // `trocadas` são as pastas que a pessoa abriu ou fechou depois do último pedido geral.
  const [estado, setEstado] = useState<{ comando: ComandoPastas | null; trocadas: ReadonlySet<string> }>(() => ({ comando, trocadas: new Set() }));
  if (estado.comando !== comando) setEstado({ comando, trocadas: new Set() });
  const { trocadas } = estado;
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

  // Em dados ligados (só leitura), a própria fonte pode mandar ocultar itens: aí as caixas mostram o estado, sem deixar mudar.
  const fonteOculta = useMemo(() => !acoes.mostrarLugar && [...pastas, ...lugares].some((x) => !x.visivel), [pastas, lugares, acoes]);
  const estadoDaFonte = (nome: string, visivel: boolean) => (
    <input type="checkbox" checked={visivel} disabled title={visivel ? 'Mostrado pela fonte' : 'Oculto pela fonte'} aria-label={`${nome}: ${visivel ? 'mostrado' : 'oculto'} pela fonte`} />
  );

  const nivel = (pai: string | null) => {
    const g = porPai.get(pai);
    if (!g) return null;
    return (
      <ul className="lugares">
        {g.pastas.map((p) => {
          const filhos = porPai.get(p.id);
          const total = (filhos?.pastas.length ?? 0) + (filhos?.lugares.length ?? 0);
          const aberta = (comando ? comando.abrir : total <= 40) !== trocadas.has(p.id);
          return (
            <li key={p.id} {...pega(p.id)} {...solta(p.id)} className={alvo === p.id ? 'alvo' : ''}>
              <div className="linha">
                <button className="seta" aria-expanded={aberta} aria-label={`${aberta ? 'Fechar' : 'Abrir'} pasta ${p.nome}`}
                  onClick={() => setEstado((s) => { const n = new Set(s.trocadas); if (!n.delete(p.id)) n.add(p.id); return { ...s, trocadas: n }; })}>{aberta ? '▾' : '▸'}</button>
                {acoes.mostrarPasta && <input type="checkbox" checked={p.visivel} aria-label={`Mostrar pasta ${p.nome}`} onChange={(e) => acoes.mostrarPasta!(p, e.target.checked)} />}
                {fonteOculta && estadoDaFonte(p.nome, p.visivel)}
                <button className="ir" title="Ver tudo que está na pasta" onClick={() => {
                  const ids = descendentes(pastas, p.id);
                  acoes.ir(lugares.filter((l) => l.pasta && ids.has(l.pasta)).flatMap((l) => l.pontos));
                }}><Icone nome="pasta" /><span>{nomeEmFrase(p.nome)}</span></button>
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
              {fonteOculta && estadoDaFonte(l.nome, l.visivel)}
              <button className="ir" title="Ir até o lugar" onClick={() => acoes.ir(l.pontos)}>
                <span className={escura(l.cor) ? 'cor clara' : 'cor'} style={{ color: l.cor }}><Icone nome={l.tipo} /></span><span>{nomeEmFrase(l.nome)}</span>
              </button>
              <button className="icone" aria-label={`${acoes.mostrarLugar ? 'Editar' : 'Ver'} ${l.nome}`} title={acoes.mostrarLugar ? 'Editar' : 'Ver informações'} onClick={() => acoes.abrirLugar(l)}><Icone nome={acoes.mostrarLugar ? 'editar' : 'info'} /></button>
            </div>
          </li>
        ))}
        {g.lugares.length > MAX_LINHAS && <li className="vazio">e mais {formatarContagem(g.lugares.length - MAX_LINHAS)} no globo</li>}
      </ul>
    );
  };
  return <div {...solta(null)} className={alvo === null ? 'alvo' : ''}>{nivel(null)}</div>;
});
