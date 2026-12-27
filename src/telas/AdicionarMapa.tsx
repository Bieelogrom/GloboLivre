import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { mensagem } from '../api';
import { CATALOGO, novoMapa } from '../comum/catalogo';
import { erroUrlMapa, type Mapa } from '../comum/projeto';
import { pareceWms, type CamadaWms } from '../comum/wms';
import { abrirWms } from '../wms';
import { NotaSegredo } from './Avisos';

type Servico = Awaited<ReturnType<typeof abrirWms>>;

// Há serviços com centenas de mapas: a lista mostra uma parte e o filtro alcança o resto.
const MAXIMO_NA_LISTA = 200;
const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function AdicionarMapa({ ref, aoAdicionar }: { ref: React.RefObject<HTMLDialogElement | null>; aoAdicionar(m: Mapa, area?: CamadaWms['area']): void }) {
  const [erro, setErro] = useState('');
  const [endereco, setEndereco] = useState('');
  const [nome, setNome] = useState('');
  const [credito, setCredito] = useState('');
  const [nivel, setNivel] = useState('19');
  const [consultando, setConsultando] = useState(false);
  const [servico, setServico] = useState<Servico | null>(null);
  const [escolhida, setEscolhida] = useState<CamadaWms | null>(null);
  const [filtro, setFiltro] = useState('');
  const pedido = useRef<AbortController | null>(null);
  const lista = useRef<HTMLFieldSetElement>(null);
  // Último texto preenchido sozinho: o que a pessoa mudou não é trocado ao escolher outro mapa.
  const automatico = useRef({ nome: '', credito: '' });
  const wms = pareceWms(endereco.trim());

  function cancelarConsulta() {
    pedido.current?.abort();
    pedido.current = null;
    setConsultando(false);
  }
  useEffect(() => () => pedido.current?.abort(), []); // sair do projeto também cancela

  // Leva o foco ao começo da lista, que também a traz para a parte visível do diálogo.
  useEffect(() => {
    if (!servico) return;
    lista.current?.scrollIntoView({ block: 'nearest' });
    lista.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [servico]);

  const encontradas = useMemo(() => {
    const t = semAcento(filtro.trim());
    return (servico?.camadas ?? []).filter((c) => !t || semAcento(`${c.titulo} ${c.nome} ${c.resumo}`).includes(t));
  }, [servico, filtro]);

  // O escolhido continua na lista mesmo que o limite de itens o deixasse de fora; só o filtro o esconde.
  const mostradas = encontradas.slice(0, MAXIMO_NA_LISTA);
  if (escolhida && encontradas.includes(escolhida) && !mostradas.includes(escolhida)) mostradas.push(escolhida);
  const escondida = !!escolhida && !encontradas.includes(escolhida);
  const omitidas = servico?.omitidas ?? 0;

  function escolher(s: Servico, c: CamadaWms) {
    const antes = automatico.current;
    const novo = { nome: (c.titulo || c.nome).slice(0, 120), credito: (c.credito || s.credito || s.titulo).slice(0, 300) };
    automatico.current = novo;
    setEscolhida(c);
    setNome((atual) => (!atual || atual === antes.nome ? novo.nome : atual));
    setCredito((atual) => (!atual || atual === antes.credito ? novo.credito : atual));
    setErro('');
  }
  function esquecerServico() {
    cancelarConsulta();
    if (servico) { setNome(''); setCredito(''); }
    automatico.current = { nome: '', credito: '' };
    setServico(null);
    setEscolhida(null);
    setFiltro('');
    setErro('');
  }
  async function consultar(url: string) {
    cancelarConsulta();
    const controle = new AbortController();
    pedido.current = controle;
    setConsultando(true);
    setErro('');
    try {
      const s = await abrirWms(url, controle.signal);
      if (controle.signal.aborted) return;
      if (!s.camadas.length) throw new Error('Este serviço não oferece mapas que possam ser mostrados.');
      setServico(s);
      if (s.camadas.length === 1) escolher(s, s.camadas[0]);
    } catch (e) {
      if (!controle.signal.aborted) setErro(mensagem(e));
    }
    if (pedido.current === controle) { pedido.current = null; setConsultando(false); }
  }
  function limpar() {
    esquecerServico();
    setEndereco('');
    setNome('');
    setCredito('');
    setNivel('19');
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    const url = endereco.trim();
    try {
      let mapa: Mapa;
      if (wms) {
        if (!servico) { if (!consultando) void consultar(url); return; }
        if (!escolhida) { setErro('Escolha um mapa da lista.'); return; }
        if (escondida) return;
        mapa = novoMapa({ nome: nome.trim() || (escolhida.titulo || escolhida.nome).slice(0, 120), url: servico.modelo(escolhida), credito: credito.trim(), nivelMax: 21 });
      } else {
        const problema = erroUrlMapa(url);
        if (problema) { setErro(problema); return; }
        mapa = novoMapa({ nome: nome.trim() || new URL(url).hostname, url, credito: credito.trim(), nivelMax: Number(nivel) });
      }
      aoAdicionar(mapa, wms ? escolhida!.area : null);
      limpar();
      ref.current?.close();
    } catch (falha) { setErro(mensagem(falha)); }
  }

  const fechar = () => ref.current?.close();
  return (
    <dialog ref={ref} className="adicionar-mapa" aria-label="Adicionar mapa" onClose={cancelarConsulta}>
      <h2>Adicionar mapa</h2>
      <div className="prontos">
        {CATALOGO.map((m) => <button key={m.chave} onClick={() => { aoAdicionar(novoMapa(m)); fechar(); }}>{m.nome}</button>)}
      </div>
      <form onSubmit={enviar} noValidate>
        <h3>Ou cole o endereço de um mapa da web</h3>
        <label>Endereço
          <input name="url" value={endereco} spellCheck={false} placeholder="https://servidor/{z}/{x}/{y}.png" aria-describedby="ajuda-endereco"
            onChange={(e) => { setEndereco(e.target.value); esquecerServico(); }} />
        </label>
        <p className="nota" id="ajuda-endereco">Vale um link com {'{z}/{x}/{y}'} ou o endereço de um serviço de mapas WMS, comum em prefeituras e órgãos públicos.</p>
        <NotaSegredo url={endereco} />

        {servico && <>
          {servico.camadas.length > 8 && <label>Filtrar mapas
            <input name="filtro" type="search" value={filtro} spellCheck={false} onChange={(e) => setFiltro(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
          </label>}
          <fieldset ref={lista}>
            <legend>{servico.camadas.length === 1 ? 'Mapa do serviço' : 'Escolha um mapa do serviço'}</legend>
            <div className="camadas">
              {mostradas.map((c) => (
                <label key={c.nome}>
                  <input type="radio" name="camada" checked={escolhida?.nome === c.nome} onChange={() => escolher(servico, c)} />
                  <span>{c.titulo || c.nome}<small>{c.nome}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="nota contagem" role="status">
            {!encontradas.length ? 'Nenhum mapa com esse texto.'
              : encontradas.length > MAXIMO_NA_LISTA ? `Mostrando ${MAXIMO_NA_LISTA} de ${encontradas.length.toLocaleString('pt-BR')} mapas. Filtre para achar os outros.`
                : encontradas.length === 1 ? '1 mapa' : `${encontradas.length} mapas`}
          </p>
          {omitidas > 0 && <p className="nota contagem">
            Este serviço tem mapas demais: a lista traz {servico.camadas.length.toLocaleString('pt-BR')} de {(servico.camadas.length + omitidas).toLocaleString('pt-BR')}; {omitidas === 1 ? '1 ficou de fora' : `${omitidas.toLocaleString('pt-BR')} ficaram de fora`}.
          </p>}
        </>}

        {(!wms || escolhida) && <>
          <label>Nome<input name="nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></label>
          <label>Autor ou fonte<input name="credito" value={credito} maxLength={300} onChange={(e) => setCredito(e.target.value)} /></label>
        </>}
        {!wms && <label>Nível máximo de detalhe<input name="nivel" type="number" min="0" max="24" value={nivel} onChange={(e) => setNivel(e.target.value)} /></label>}
        {servico && (servico.taxas || servico.restricoes) && <div className="condicoes">
          {servico.taxas && <p><strong>Taxas informadas pelo serviço:</strong> {servico.taxas}</p>}
          {servico.restricoes && <p><strong>Restrições de uso informadas pelo serviço:</strong> {servico.restricoes}</p>}
        </div>}

        <p className="erro" role="alert">{erro}</p>
        {escondida && <p className="nota" id="motivo-adicionar" role="status">O filtro está escondendo o mapa escolhido. Apague o filtro ou escolha outro mapa.</p>}
        {consultando && <div className="consulta">
          <p role="status">Consultando o serviço…</p>
          <button type="button" className="contorno" onClick={() => { cancelarConsulta(); ref.current?.querySelector<HTMLInputElement>('[name=url]')?.focus(); }}>Cancelar consulta</button>
        </div>}
        <div className="acoes">
          <button type="button" onClick={fechar}>Cancelar</button>
          <button className="principal" disabled={consultando || (!!servico && (!escolhida || escondida))} aria-describedby={escondida ? 'motivo-adicionar' : undefined}>{wms && !servico ? 'Ver mapas do serviço' : 'Adicionar'}</button>
        </div>
      </form>
    </dialog>
  );
}
