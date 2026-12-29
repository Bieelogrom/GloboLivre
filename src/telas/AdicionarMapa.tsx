import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, mensagem } from '../api';
import { CATALOGO, novoMapa, POR_PAGINA, MAX_PAGINA, type DetalheCatalogo, type ItemCatalogo, type TipoBusca } from '../comum/catalogo';
import { MAX_FAVORITOS, type Favorito } from '../comum/config';
import { formatarContagem, type Mapa } from '../comum/projeto';
import type { CamadaWms } from '../comum/wms';
import { ColarEndereco } from './ColarEndereco';
import { DetalheMapa, SITUACOES, temLicenca, TIPOS, type Escolhido } from './DetalheMapa';
import './AdicionarMapa.css';

// Licença e termos conferidos nas páginas apontadas em `termosUrl` e `licencaUrl`.
const INFORMADO: Record<string, { tema: string; licenca: string; licencaUrl: string; termosUrl: string }> = {
  nasa: { tema: 'Satélite', licenca: 'Compartilhamento aberto da NASA, com pedido de crédito', licencaUrl: '', termosUrl: 'https://nasa-gibs.github.io/gibs-api-docs/' },
  osm: { tema: 'Ruas', licenca: 'Dados: ODbL', licencaUrl: 'https://www.openstreetmap.org/copyright', termosUrl: 'https://operations.osmfoundation.org/policies/tiles/' },
  topo: { tema: 'Topográfico', licenca: 'CC-BY-SA', licencaUrl: '', termosUrl: 'https://opentopomap.org/about' },
};
const PRONTOS: (Favorito & { tema: string })[] = CATALOGO.map((m) => ({
  nome: m.nome, tipo: 'tms', url: m.url, credito: m.credito, nivelMax: m.nivelMax, fonte: m.credito, descricao: `${m.resumo}.`, area: null, ...INFORMADO[m.chave],
}));
const TEMAS = [...new Set(PRONTOS.map((m) => m.tema))];
const FILTROS: [TipoBusca, string][] = [['todos', 'Todos'], ['tms', 'Por link'], ['wms', 'WMS']];
const SEM_CATALOGO = 'Não foi possível falar com o catálogo. Confira a internet.';
const falhaDoCatalogo = (e: unknown) => { const erro = mensagem(e); return erro.startsWith('Não foi possível consultar') ? SEM_CATALOGO : erro; };
const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

type Secao = 'colar' | 'prontos' | 'favoritos' | 'internet' | `tema:${string}`;
/** Uma linha da lista: um mapa guardado no programa (`local`) ou um item do catálogo (`item`). */
type Entrada = { chave: string; local: Favorito; item?: undefined } | { chave: string; item: ItemCatalogo; local?: undefined };
interface Busca { texto: string; tipo: TipoBusca; itens: ItemCatalogo[]; pagina: number; total: number; procurando: boolean; erro: string }

/** A lista completa, pedida quando a pessoa abre a parte do catálogo. */
interface Lista { itens: ItemCatalogo[]; incompleto: boolean; carregando: boolean; erro: string }

const local = (m: Favorito): Entrada => ({ chave: m.url, local: m });
const doItem = (item: ItemCatalogo): Entrada => ({ chave: `catalogo:${item.id}`, item });

export function AdicionarMapa({ ref, mapas, aoAdicionar }: {
  ref: React.RefObject<HTMLDialogElement | null>; mapas: Mapa[]; aoAdicionar(m: Mapa, area?: CamadaWms['area']): void;
}) {
  const [secao, setSecao] = useState<Secao>('prontos');
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<TipoBusca>('todos');
  const [favoritos, setFavoritos] = useState<Favorito[]>([]);
  const [recado, setRecado] = useState('');
  const [busca, setBusca] = useState<Busca | null>(null);
  const [todos, setTodos] = useState<Lista | null>(null);
  const [escolha, setEscolha] = useState<Entrada | null>(null);
  const [detalhes, setDetalhes] = useState<Record<number, DetalheCatalogo | string>>({}); // texto: a falha
  const [tentativa, setTentativa] = useState(0);
  const [aberto, setAberto] = useState(false); // com uma coluna só: o detalhe no lugar da lista
  const pedido = useRef(0);
  const foco = useRef<'titulo' | 'titulo-se-uma-coluna' | 'lista' | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => { void api.favoritos().then(setFavoritos).catch(console.error); }, []);
  useEffect(() => () => { pedido.current++; }, []);

  // A janela fica montada o tempo todo: a lista só é pedida com ela aberta.
  const [janelaAberta, setJanelaAberta] = useState(false);
  const pedidoDaLista = useRef(0);
  useEffect(() => {
    const d = ref.current!;
    const olho = new MutationObserver(() => setJanelaAberta(d.open));
    olho.observe(d, { attributes: true, attributeFilter: ['open'] });
    return () => olho.disconnect();
  }, []);
  async function carregar() {
    const meu = ++pedidoDaLista.current;
    setTodos((l) => ({ itens: l?.itens ?? [], incompleto: false, carregando: true, erro: '' }));
    try {
      const r = await api.catalogoCompleto();
      if (meu !== pedidoDaLista.current) return;
      setTodos({ itens: r.itens, incompleto: r.incompleto, carregando: false, erro: '' });
    } catch (e) {
      if (meu !== pedidoDaLista.current) return;
      setTodos((l) => ({ itens: l?.itens ?? [], incompleto: false, carregando: false, erro: falhaDoCatalogo(e) }));
    }
  }
  const naLista = secao === 'internet' && !busca; // sem busca, a parte do catálogo mostra a lista completa
  useEffect(() => { if (naLista && !todos && ref.current?.open) void carregar(); }, [naLista, janelaAberta]);
  const erroNaTela = secao !== 'internet' ? '' : busca ? busca.erro : todos?.erro ?? '';

  const termo = semAcento(texto.trim());
  // Na falha da internet, os mapas guardados aparecem todos: é o que sobra para usar.
  const semFiltro = !!erroNaTela;
  const passa = (m: Favorito) => (tipo === 'todos' || m.tipo === tipo) && (semFiltro || !termo || semAcento(`${m.nome} ${m.descricao} ${m.fonte}`).includes(termo));
  // Um mapa pronto guardado como favorito usa os dados atuais do programa.
  const guardados = favoritos.map((f) => PRONTOS.find((p) => p.url === f.url) ?? f);
  const locaisVisiveis = secao !== 'internet' || !!busca || !!erroNaTela;
  const grupos: [string, Entrada[]][] = [];
  if (locaisVisiveis) {
    if (!secao.startsWith('tema:')) grupos.push(['Favoritos', guardados.filter(passa).map(local)]);
    if (secao !== 'favoritos') {
      for (const tema of TEMAS) {
        if (secao.startsWith('tema:') && secao !== `tema:${tema}`) continue;
        grupos.push([tema, PRONTOS.filter((m) => m.tema === tema && (secao.startsWith('tema:') || !favoritos.some((f) => f.url === m.url)) && passa(m)).map(local)]);
      }
    }
  }
  const nosLocais = grupos.reduce((n, [, l]) => n + l.length, 0);
  // Itens que o programa não abre ficam de fora; o total do catálogo os conta, por isso não é mostrado.
  const doCatalogo = secao !== 'internet' ? [] : busca?.itens ?? todos?.itens ?? [];
  const achados = doCatalogo.filter((i) => i.tipo !== 'outro' && (tipo === 'todos' || i.tipo === tipo));
  grupos.push(['No catálogo', achados.map(doItem)]);
  const temMais = !!busca && busca.pagina < MAX_PAGINA && busca.pagina * POR_PAGINA < busca.total;

  // Sem escolha, o primeiro mapa guardado; um item do catálogo só é consultado quando a pessoa o escolhe.
  const atual = escolha ?? (secao === 'internet' ? null : grupos.flatMap(([, l]) => l)[0] ?? null);
  const id = atual?.item?.id;
  const detalhe = id === undefined ? undefined : detalhes[id];
  const completo = typeof detalhe === 'object' && !!detalhe.mapa;

  useEffect(() => {
    if (id === undefined || completo) return;
    // Um instante de espera: passar pela lista com as setas não consulta item por item.
    const t = setTimeout(() => {
      // Uma resposta atrasada ou uma falha nunca tiram da tela um detalhe que já veio completo.
      const guardar = (novo: DetalheCatalogo | string) => setDetalhes((x) => {
        const antes = x[id];
        return typeof antes === 'object' && antes.mapa && (typeof novo === 'string' || !novo.mapa) ? x : { ...x, [id]: novo };
      });
      // Um pedido novo cancela o anterior: isso não é falha deste mapa.
      void api.detalharMapa(id).then(guardar, (e) => { const erro = mensagem(e); if (erro !== 'Procura cancelada.') guardar(erro); });
    }, 200);
    return () => clearTimeout(t);
  }, [id, tentativa]);

  useEffect(() => {
    const onde = foco.current;
    if (!onde) return;
    foco.current = null;
    if (onde === 'lista') (lista.current?.querySelector<HTMLInputElement>('input[name=mapa-catalogo]:checked') ?? campo.current)?.focus();
    else if (onde === 'titulo' || titulo.current?.parentElement?.querySelector<HTMLElement>('.cat-voltar')?.offsetParent) titulo.current?.focus();
  });

  function dadosDe(e: Entrada): Favorito | undefined {
    if (e.local) return e.local;
    const d = detalhes[e.item.id];
    if (typeof d !== 'object' || !d.mapa) return;
    return { ...d.mapa, tipo: d.tipo === 'wms' ? 'wms' : 'tms', fonte: d.fonte, licenca: d.licenca, licencaUrl: d.licencaUrl, termosUrl: d.termosUrl, descricao: d.descricao, area: d.area, id: d.id };
  }
  const noProjeto = (url: string) => mapas.some((m) => m.url === url);
  const ehFavorito = (url: string) => favoritos.some((f) => f.url === url);

  function ir(s: Secao) {
    setSecao(s);
    setEscolha(null);
    setAberto(false);
    setRecado('');
  }
  function escolher(e: Entrada) {
    setEscolha(e);
    setRecado('');
  }
  function abrirDetalhe(e: Entrada, onde: 'titulo' | 'titulo-se-uma-coluna') {
    escolher(e);
    setAberto(true);
    foco.current = onde;
  }
  async function procurar(t: string, filtro: TipoBusca, pagina: number) {
    const meu = ++pedido.current;
    const antes = pagina > 1 ? busca?.itens ?? [] : [];
    setBusca({ texto: t, tipo: filtro, itens: antes, pagina: pagina - 1, total: pagina > 1 ? busca!.total : 0, procurando: true, erro: '' });
    try {
      const r = await api.procurarMapas(t, filtro, pagina);
      if (meu !== pedido.current) return;
      const vistos = new Set(antes.map((i) => i.id));
      setBusca({ texto: t, tipo: filtro, itens: [...antes, ...r.itens.filter((i) => !vistos.has(i.id))], pagina, total: r.total, procurando: false, erro: '' });
    } catch (e) {
      const erro = mensagem(e);
      if (meu !== pedido.current || erro === 'Procura cancelada.') return;
      setBusca((b) => b && { ...b, procurando: false, erro: falhaDoCatalogo(e) });
    }
  }
  function buscar() {
    if (!texto.trim()) return;
    ir('internet');
    void procurar(texto.trim(), tipo, 1);
  }
  const tentarBusca = () => void procurar(busca!.texto, busca!.tipo, busca!.pagina + 1);
  function digitar(t: string) {
    setTexto(t);
    if (secao === 'colar') ir('prontos');
    if (t || !busca) return;
    pedido.current++;
    setBusca(null);
    setEscolha(null);
    setAberto(false);
  }
  /** Ao fechar, o que ainda vem da internet é descartado; ao reabrir, a lista é pedida de novo. */
  function largarLista() {
    if (!todos?.carregando) return;
    pedidoDaLista.current++;
    setTodos(todos.itens.length ? { ...todos, carregando: false, incompleto: true } : null);
  }
  function cancelarBusca() {
    pedido.current++;
    setBusca(busca?.itens.length ? { ...busca, procurando: false } : null);
    campo.current?.focus();
  }

  function favoritar(d: Favorito) {
    const tinha = ehFavorito(d.url);
    setEscolha(atual); // o detalhe continua neste mapa, mesmo que ele mude de grupo
    if (!tinha && favoritos.length >= MAX_FAVORITOS) { setRecado(`Cabem até ${MAX_FAVORITOS} favoritos. Retire um para guardar outro.`); return; }
    const novos = tinha ? favoritos.filter((f) => f.url !== d.url) : [...favoritos, { ...d }];
    setFavoritos(novos);
    setRecado('');
    api.guardarFavoritos(novos).catch((e) => setRecado(`Não foi possível guardar os favoritos: ${mensagem(e)}`));
  }
  function adicionar(mapa: Mapa, area?: CamadaWms['area']) {
    aoAdicionar(mapa, area);
    ref.current?.close();
  }

  function tecla(ev: KeyboardEvent, e: Entrada) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    abrirDetalhe(e, 'titulo');
  }

  function linha(e: Entrada) {
    const d = dadosDe(e);
    const det = e.item && detalhes[e.item.id];
    const info = e.local ?? (typeof det === 'object' ? det : undefined);
    const partes = [TIPOS[e.local?.tipo ?? e.item!.tipo]];
    if (e.item) partes.push(SITUACOES[e.item.situacao]);
    if (info && !temLicenca(info)) partes.push('Sem licença informada');
    return (
      // O clique do mouse abre o detalhe; o que as setas disparam chega com detail 0.
      <label key={e.chave} className="cat-item" onClick={(ev) => { if (ev.detail > 0) abrirDetalhe(e, 'titulo-se-uma-coluna'); }}>
        <input type="radio" name="mapa-catalogo" checked={atual?.chave === e.chave} onChange={() => escolher(e)} onKeyDown={(ev) => tecla(ev, e)} />
        <span>{d && ehFavorito(d.url) ? '★ ' : ''}{e.local?.nome ?? e.item!.nome}
          <small>{partes.join(' · ')}{d && noProjeto(d.url) && <> · <b>No projeto</b></>}{typeof det === 'object' && !det.mapa && <> · <b>Não abre aqui</b></>}</small></span>
      </label>
    );
  }

  let mapa: Escolhido | null = null;
  if (atual?.local) {
    const m = atual.local;
    const pronto = PRONTOS.some((p) => p.url === m.url);
    mapa = { nome: m.nome, sub: `${pronto ? 'Mapa pronto' : 'Favorito'} · ${TIPOS[m.tipo]}`, descricao: m.descricao, dados: m, pronto };
  } else if (atual?.item) {
    const i = atual.item;
    mapa = { nome: i.nome, sub: `${TIPOS[i.tipo]} · ${SITUACOES[i.situacao]}, segundo o catálogo`, descricao: typeof detalhe === 'object' ? detalhe.descricao : '',
      dados: dadosDe(atual), detalhe: typeof detalhe === 'object' ? detalhe : undefined };
  }

  const contagem = () => {
    if (secao !== 'internet') return '';
    if (!busca) {
      if (!todos || todos.carregando) return 'Carregando o catálogo…';
      const n = achados.length;
      return n ? `${formatarContagem(n)} ${n === 1 ? 'mapa' : 'mapas'} no catálogo.` : todos.itens.length ? 'Nenhum mapa desse tipo no catálogo.' : '';
    }
    if (busca.procurando) return 'Procurando no catálogo…';
    const n = achados.length, quantos = n === 1 ? '1 mapa' : `${n} mapas`;
    // O texto mudou e a busca não: diz de que busca é o que está na tela.
    const de = texto.trim() === busca.texto ? '' : `Resultados de “${busca.texto}”. `;
    if (!n) return de.trim();
    return de + (temMais ? `Mostrando ${quantos}. Escreva mais para afinar.` : `${quantos} do catálogo.`);
  };
  // Só diz que não há nada depois de uma busca feita com o tipo marcado.
  const vazioNaInternet = secao === 'internet' && !!busca && !busca.procurando && !busca.erro && !achados.length && tipo === busca.tipo;
  const vazioLocal = secao !== 'internet' && !nosLocais;
  const botaoColar = <button type="button" className="contorno" onClick={() => ir('colar')}>Colar um endereço</button>;
  const indice = (s: Secao, nome: string) => <button type="button" aria-current={secao === s ? 'true' : undefined} onClick={() => ir(s)}>{nome}</button>;
  const fechar = () => ref.current?.close(); // fechar pela janela devolve o foco a quem a abriu

  return (
    <dialog ref={ref} className="janela-dupla catalogo adicionar-mapa" aria-label="Adicionar mapa" onClose={() => { setAberto(false); setRecado(''); if (busca?.procurando) cancelarBusca(); largarLista(); }}
      // Em um campo de busca, o primeiro Esc só limparia o texto: aqui ele fecha a janela.
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); fechar(); } }}>
      <header>
        <h2>Adicionar mapa</h2>
        <input ref={campo} type="search" name="busca-mapas" aria-label="Buscar mapas" placeholder="Buscar mapas por nome ou lugar" value={texto} maxLength={100} spellCheck={false}
          onChange={(e) => digitar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } }} />
        <button type="button" className="contorno" onClick={buscar}>Buscar</button>
        <button type="button" className="contorno" onClick={fechar}>Fechar</button>
      </header>
      <nav aria-label="Grupos de mapas">
        {indice('colar', 'Colar um endereço')}
        <hr />
        {indice('prontos', 'Mapas prontos')}
        {indice('favoritos', 'Favoritos')}
        <p className="grupo">Por tema</p>
        {TEMAS.map((t) => <span key={t} style={{ display: 'contents' }}>{indice(`tema:${t}`, t)}</span>)}
        <hr />
        {indice('internet', 'Catálogo na internet')}
        <p className="credito">Catálogo: <a href="https://qms.nextgis.com/" target="_blank" rel="noreferrer">NextGIS QMS</a></p>
      </nav>
      <div className="cat-conteudo">
        <div className={`cat-duas${aberto ? ' aberto' : ''}`} hidden={secao === 'colar'}>
          <div className="cat-lista" ref={lista}>
            <fieldset className="cat-tipo">
              <legend className="nota">Tipo</legend>
              <div className="cat-tipos">
                {FILTROS.map(([v, nome]) => <label key={v}><input type="radio" name="tipo-mapa" value={v} checked={tipo === v} onChange={() => setTipo(v)} />{nome}</label>)}
              </div>
            </fieldset>
            {/* Sempre montada: o leitor de tela só anuncia mudanças em uma área que já estava na tela. */}
            <p className="nota cat-contagem" role="status">{contagem()}</p>
            {secao === 'internet' && busca && tipo !== busca.tipo && <p className="nota cat-contagem">Aperte Buscar para procurar com esse tipo.</p>}
            {grupos.map(([nome, l]) => l.length > 0 && <div key={nome} className={l.length > 100 ? 'cat-longa' : undefined}><h3>{nome}</h3>{l.map(linha)}</div>)}
            {naLista && texto.trim() && !todos?.erro && <p className="nota cat-contagem">Aperte Buscar para procurar esse texto no catálogo.</p>}
            {naLista && (!todos || todos.carregando) && <p className="nota cat-contagem">A lista vem do catálogo NextGIS QMS. A busca envia a ele só o texto digitado.</p>}
            {naLista && todos?.incompleto && <div className="cat-recado">
              <p className="erro" role="alert">A lista veio incompleta: faltam mapas.</p>
              <button type="button" className="contorno" onClick={() => { campo.current?.focus(); void carregar(); }}>Tentar de novo</button>
            </div>}
            {secao === 'internet' && busca?.procurando && <div className="cat-recado"><button type="button" className="contorno" onClick={cancelarBusca}>Cancelar busca</button></div>}
            {erroNaTela && <div className="cat-recado">
              <p className="erro" role="alert">{erroNaTela}</p>
              <p>Os mapas prontos e os favoritos continuam na lista.</p>
              <button type="button" className="contorno" onClick={() => (busca ? tentarBusca() : void carregar())}>Tentar de novo</button>
              {botaoColar}
            </div>}
            {vazioNaInternet && <div className="cat-recado">
              <p role="status"><strong>{temMais ? 'Nada para mostrar nesta parte do catálogo.' : 'Nenhum mapa encontrado.'}</strong></p>
              {!temMais && <><p>Tente outra palavra, mude o tipo ou cole o endereço do mapa.</p>{botaoColar}</>}
            </div>}
            {secao === 'internet' && busca && !busca.procurando && !busca.erro && temMais && <button type="button" className="contorno" onClick={tentarBusca}>Mostrar mais</button>}
            {vazioLocal && (secao === 'favoritos' && !favoritos.length ? <div className="cat-recado">
              <p><strong>Nenhum favorito ainda.</strong></p>
              <p>Abra um mapa da lista e escolha Favoritar.</p>
              <button type="button" className="contorno" onClick={() => ir('prontos')}>Ver mapas prontos</button>
            </div> : <div className="cat-recado">
              <p role="status"><strong>Nenhum mapa pronto ou favorito com esse texto e tipo.</strong></p>
              <p>Aperte Buscar para procurar no catálogo da internet.</p>
              {botaoColar}
            </div>)}
          </div>
          <section className="cat-detalhe" aria-label="Detalhes do mapa">
            <DetalheMapa mapa={mapa} carregando={id !== undefined && detalhe === undefined} falha={typeof detalhe === 'string' ? detalhe : ''}
              noProjeto={!!mapa?.dados && noProjeto(mapa.dados.url)} favorito={!!mapa?.dados && ehFavorito(mapa.dados.url)} recado={recado} titulo={titulo}
              aoVoltar={() => { setAberto(false); foco.current = 'lista'; }}
              aoTentar={() => { setDetalhes(({ [id!]: _, ...resto }) => resto); setTentativa((n) => n + 1); }}
              aoAdicionar={(d) => adicionar(novoMapa(d), d.area)} aoFavoritar={favoritar} />
          </section>
        </div>
        <div className="cat-colar" hidden={secao !== 'colar'}>
          <ColarEndereco janela={ref} aoAdicionar={adicionar} />
        </div>
      </div>
    </dialog>
  );
}
