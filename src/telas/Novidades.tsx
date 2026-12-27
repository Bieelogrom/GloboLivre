import { useState } from 'react';
import arquivo from '../../NOVIDADES.md?raw';
import { emSecoes, lerMarkdown, textoDe } from '../comum/markdown';
import { Markdown } from './Markdown';

// Cada ## do arquivo é uma versão; a primeira é a mais recente.
const { secoes: versoes } = emSecoes(lerMarkdown(arquivo));
const destaques = (versoes[0]?.blocos ?? []).flatMap((b) => (b.tipo === 'lista' ? b.itens.map(textoDe) : []));
const NO_RESUMO = 2;

export function Novidades() {
  const [todas, setTodas] = useState(false);
  if (!versoes.length) return null;
  return (
    <section className="novidades" aria-labelledby="titulo-novidades">
      <header>
        <h2 id="titulo-novidades">Novidades <small>Versão {versoes[0].titulo}</small></h2>
        <button type="button" className="contorno" aria-expanded={todas} onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : 'Ver todas'}</button>
      </header>
      {todas ? versoes.map((v) => (
        <div key={v.titulo} className="versao">
          <h3>Versão {v.titulo}</h3>
          <Markdown blocos={v.blocos} />
        </div>
      )) : <ul>{destaques.slice(0, NO_RESUMO).map((d) => <li key={d}><span>{d}</span></li>)}</ul>}
    </section>
  );
}
