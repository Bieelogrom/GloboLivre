import type { ReactNode } from 'react';
import { textoDe, type Bloco, type Trecho } from '../comum/markdown';

/** Para onde um “Veja **Nome**” pode levar; `undefined` deixa o negrito como está. */
type Salto = (nome: string) => (() => void) | undefined;

function trechos(lista: Trecho[], salto?: Salto): ReactNode {
  return lista.map((t, i) => {
    if (t.tipo === 'texto') return t.texto;
    if (t.tipo === 'codigo') return <code key={i}>{t.texto}</code>;
    // Abre no navegador: a janela do programa recusa abrir a página nela mesma.
    if (t.tipo === 'link') return <a key={i} href={t.url} target="_blank" rel="noreferrer">{t.texto}</a>;
    const antes = lista[i - 1];
    const ir = antes?.tipo === 'texto' && /\bveja $/i.test(antes.texto) ? salto?.(textoDe(t.filhos)) : undefined;
    return ir ? <button key={i} type="button" className="salto" onClick={ir}>{trechos(t.filhos)}</button> : <strong key={i}>{trechos(t.filhos, salto)}</strong>;
  });
}

export function Markdown({ blocos, salto }: { blocos: Bloco[]; salto?: Salto }) {
  return blocos.map((b, i) => {
    if (b.tipo === 'titulo') { const H = b.nivel <= 2 ? 'h3' : 'h4'; return <H key={i} tabIndex={-1} data-titulo={textoDe(b.texto)}>{trechos(b.texto)}</H>; }
    if (b.tipo === 'paragrafo') return <p key={i}>{trechos(b.texto, salto)}</p>;
    if (b.tipo === 'lista') {
      const L = b.numerada ? 'ol' : 'ul';
      return <L key={i}>{b.itens.map((x, k) => <li key={k}>{trechos(x, salto)}</li>)}</L>;
    }
    return (
      <table key={i}>
        <thead><tr>{b.cabeca.map((c, k) => <th key={k} scope="col">{trechos(c)}</th>)}</tr></thead>
        <tbody>{b.linhas.map((l, n) => <tr key={n}>{l.map((c, k) => <td key={k}>{trechos(c, salto)}</td>)}</tr>)}</tbody>
      </table>
    );
  });
}
