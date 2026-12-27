import { useEffect, useRef, useState } from 'react';
import ajuda from '../../docs/ajuda.md?raw';
import { achar, emSecoes, lerMarkdown, simplificar, textoDe } from '../comum/markdown';
import { Markdown } from './Markdown';

const { abertura, secoes } = emSecoes(lerMarkdown(ajuda));
const MAXIMO = 60;

interface Achado { alvo: HTMLElement; secao: string; antes: string; trecho: string; depois: string; onde: [number, number] }

/** Pinta o trecho sem mexer no que o React desenhou. */
function pintar(alvo: HTMLElement, [inicio, fim]: [number, number]) {
  const faixa = document.createRange(), nos = document.createTreeWalker(alvo, NodeFilter.SHOW_TEXT);
  let passado = 0, comecou = false;
  for (let no = nos.nextNode() as Text | null; no; no = nos.nextNode() as Text | null) {
    const ate = passado + no.length;
    if (!comecou && inicio < ate) { faixa.setStart(no, inicio - passado); comecou = true; }
    if (comecou && fim <= ate) { faixa.setEnd(no, fim - passado); break; }
    passado = ate;
  }
  CSS.highlights.set('busca', new Highlight(faixa));
  return faixa;
}

/** A ajuda do programa, que vai dentro dele: abre sem internet. */
export function Documentacao({ aoFechar }: { aoFechar(): void }) {
  const janela = useRef<HTMLDialogElement>(null);
  const texto = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const marcado = useRef<HTMLElement | null>(null);
  const [termo, setTermo] = useState('');
  const [achados, setAchados] = useState<Achado[]>([]);
  const [atual, setAtual] = useState(0);
  const parada = useRef(-1);
  useEffect(() => { janela.current?.showModal(); campo.current?.focus(); return () => { CSS.highlights.delete('busca'); }; }, []);

  const desmarcar = () => { CSS.highlights.delete('busca'); marcado.current?.classList.remove('achado'); marcado.current = null; };
  /** Leva o texto até o elemento, que fica no alto da área de leitura. */
  function mostrar(alvo: HTMLElement, meio = false) {
    const area = texto.current!;
    area.scrollTop += alvo.getBoundingClientRect().top - area.getBoundingClientRect().top - (meio ? area.clientHeight / 4 : 8);
  }
  function irPara(titulo: string) {
    const h = [...texto.current!.querySelectorAll<HTMLElement>('[data-titulo]')].find((x) => simplificar(x.dataset.titulo!) === simplificar(titulo));
    if (!h) return;
    desmarcar();
    mostrar(h);
    h.focus({ preventScroll: true });
    const i = secoes.findIndex((s) => h.closest('section')?.dataset.secao === s.titulo);
    parada.current = texto.current!.scrollTop;
    if (i >= 0) setAtual(i);
  }
  const titulos = new Set(secoes.flatMap((s) => [s.titulo, ...s.blocos.flatMap((b) => (b.tipo === 'titulo' ? [textoDe(b.texto)] : []))]).map(simplificar));
  const salto = (nome: string) => (titulos.has(simplificar(nome)) ? () => irPara(nome) : undefined);

  function buscar(valor: string) {
    setTermo(valor);
    desmarcar();
    const lista: Achado[] = [];
    if (valor.trim()) for (const alvo of texto.current!.querySelectorAll<HTMLElement>('h3, h4, p, li, th, td')) {
      const t = alvo.textContent ?? '', onde = achar(t, valor);
      if (!onde) continue;
      const [i, f] = onde;
      lista.push({ alvo, secao: alvo.closest('section')!.dataset.secao!, onde, antes: (i > 40 ? '…' : '') + t.slice(Math.max(0, i - 40), i), trecho: t.slice(i, f), depois: t.slice(f, f + 60) + (t.length > f + 60 ? '…' : '') });
    }
    setAchados(lista);
  }
  function abrirAchado({ alvo, onde }: Achado) {
    desmarcar();
    marcado.current = alvo;
    alvo.classList.add('achado');
    pintar(alvo, onde);
    mostrar(alvo, true);
    alvo.tabIndex = -1; // como no índice, a leitura continua dali
    alvo.focus({ preventScroll: true });
  }
  /** O índice acompanha a leitura: vale a última seção que já passou do alto. */
  function rolou() {
    const area = texto.current!;
    if (area.scrollTop === parada.current) return; // foi o clique no índice: as últimas seções podem caber juntas na tela
    parada.current = -1;
    const limite = area.getBoundingClientRect().top + area.clientHeight / 4;
    const partes = [...area.querySelectorAll<HTMLElement>('section.parte')];
    const fim = area.scrollTop + area.clientHeight >= area.scrollHeight - 2;
    setAtual(fim ? partes.length - 1 : Math.max(0, partes.findLastIndex((p) => p.getBoundingClientRect().top <= limite)));
  }
  const fechar = () => janela.current?.close(); // fechar pela janela devolve o foco a quem a abriu

  return (
    <dialog ref={janela} className="janela-dupla documentacao" aria-label="Documentação" onClose={aoFechar}
      // Em um campo de busca, o primeiro Esc só limparia o texto: aqui ele fecha a janela.
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); fechar(); } }}>
      <header>
        <h2>Documentação</h2>
        <input ref={campo} type="search" name="busca-ajuda" aria-label="Buscar na documentação" placeholder="Buscar na documentação" value={termo} spellCheck={false}
          onChange={(e) => buscar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && achados[0]) abrirAchado(achados[0]); }} />
        <button type="button" className="contorno" onClick={fechar}>Fechar</button>
      </header>
      <nav aria-label={termo.trim() ? 'Resultados da busca' : 'Índice'}>
        {/* Existe desde o começo: o leitor de tela só anuncia mudanças em uma área que já estava na tela. */}
        <p className="nota" role="status" style={termo.trim() ? undefined : { padding: 0 }}>
          {!termo.trim() ? '' : !achados.length ? 'Nada foi encontrado. Tente outra palavra.' : achados.length > MAXIMO ? `Mostrando ${MAXIMO} de ${achados.length} resultados. Escreva mais para afinar.`
            : achados.length === 1 ? '1 resultado' : `${achados.length} resultados`}
        </p>
        {termo.trim()
          ? achados.slice(0, MAXIMO).map((a, i) => (
            <button key={i} type="button" className="resultado" onClick={() => abrirAchado(a)}><strong>{a.secao}</strong><span>{a.antes}<mark>{a.trecho}</mark>{a.depois}</span></button>
          ))
          : secoes.map((s, i) => <button key={s.titulo} type="button" aria-current={i === atual ? 'true' : undefined} onClick={() => irPara(s.titulo)}>{s.titulo}</button>)}
      </nav>
      <div className="texto" ref={texto} onScroll={rolou} tabIndex={0} role="region" aria-label="Texto da documentação">
        <section data-secao="Início"><Markdown blocos={abertura} salto={salto} /></section>
        {secoes.map((s) => (
          <section key={s.titulo} className="parte" data-secao={s.titulo}>
            <h3 tabIndex={-1} data-titulo={s.titulo}>{s.titulo}</h3>
            <Markdown blocos={s.blocos} salto={salto} />
          </section>
        ))}
      </div>
    </dialog>
  );
}
