import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, mensagem } from '../api';
import { CATALOGO, creditoDe, novoMapa, semMaisDetalhe } from '../comum/catalogo';
import { buscar, type Resultado } from '../busca';
import { medir } from '../comum/medidas';
import {
  erroUrlMapa, formatarAltura, formatarArea, formatarCoordenadas, formatarDistancia, MINIMO,
  type Lugar, type Mapa, type Posicao, type Projeto, type TipoLugar,
} from '../comum/projeto';
import { GloboVivo, type Ponto } from '../globo';
import { Icone } from './Icone';
import { Opcoes } from './Opcoes';

type Estado = 'salvo' | 'salvando' | 'erro';

/** Grava sozinho pouco depois de cada mudança; `agora` grava o que estiver pendente. */
function useSalvamento(projeto: React.RefObject<Projeto>) {
  const [estado, setEstado] = useState<Estado>('salvo');
  const [erro, setErro] = useState('');
  const pendente = useRef(false);
  const relogio = useRef(0);
  const agora = useCallback(async () => {
    clearTimeout(relogio.current);
    if (!pendente.current) return;
    pendente.current = false;
    try {
      await api.salvar(projeto.current);
      if (!pendente.current) setEstado('salvo');
    } catch (e) {
      pendente.current = true;
      setEstado('erro');
      setErro(mensagem(e));
      throw e;
    }
  }, [projeto]);
  const agendar = useCallback(() => {
    pendente.current = true;
    setEstado('salvando');
    clearTimeout(relogio.current);
    relogio.current = window.setTimeout(() => void agora().catch(() => {}), 800);
  }, [agora]);
  return { estado, erro, agora, agendar };
}

type Ferramenta = TipoLugar | 'medir';
const FERRAMENTAS: { tipo: Ferramenta; nome: string; dica: string }[] = [
  { tipo: 'ponto', nome: 'Marcador', dica: 'Clique no lugar que quer marcar.' },
  { tipo: 'caminho', nome: 'Caminho', dica: 'Clique para traçar o caminho.' },
  { tipo: 'poligono', nome: 'Polígono', dica: 'Clique para contornar a área.' },
  { tipo: 'medir', nome: 'Medir', dica: 'Clique em dois ou mais pontos.' },
];

export default function Globo({ inicial, aoSair, aoConfigurar }: { inicial: Projeto; aoSair(): void; aoConfigurar(): void }) {
  const [projeto, setProjeto] = useState(inicial);
  const atual = useRef(inicial);
  const { estado, erro, agora, agendar } = useSalvamento(atual);
  const alvo = useRef<HTMLDivElement>(null);
  const globo = useRef<GloboVivo | null>(null);
  const configuracoes = useRef<HTMLDialogElement>(null);
  const adicionar = useRef<HTMLDialogElement>(null);
  const [vista, setVista] = useState({ altura: inicial.camera.altura, direcao: inicial.camera.direcao, lat: inicial.camera.lat });
  const [ponto, setPonto] = useState<Ponto | null>(null);
  const [falhas, setFalhas] = useState<ReadonlySet<string>>(new Set());
  const [painel, setPainel] = useState(true);
  const [ferramenta, setFerramenta] = useState<Ferramenta | null>(null);
  const [pontos, setPontos] = useState<Posicao[]>([]);
  const [editando, setEditando] = useState<Lugar | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => void } | null>(null);

  const mudar = useCallback((p: Partial<Projeto>) => {
    atual.current = { ...atual.current, ...p };
    setProjeto(atual.current);
    agendar();
  }, [agendar]);

  const usar = (f: Ferramenta | null) => { setFerramenta(f); setPontos([]); };
  function concluir(lista = pontos) {
    if (!ferramenta || ferramenta === 'medir') return;
    if (lista.length < MINIMO[ferramenta]) return;
    const nome = FERRAMENTAS.find((f) => f.tipo === ferramenta)!.nome;
    setEditando({ id: crypto.randomUUID(), tipo: ferramenta, nome: `${nome} ${atual.current.lugares.length + 1}`, descricao: '', cor: '#FF5230', visivel: true, pontos: lista });
    usar(null);
  }
  function marcar(p: Posicao) {
    if (ferramenta === 'ponto') { concluir([p]); return; }
    // O clique duplo chega como dois cliques no mesmo lugar: o segundo não vira ponto.
    setPontos((l) => { const u = l.at(-1); return u && u[0] === p[0] && u[1] === p[1] ? l : [...l, p]; });
  }

  // O globo é criado uma vez; por aqui ele sempre chama a versão mais recente das funções.
  const acoes = useRef({ marcar, concluir });
  useEffect(() => { acoes.current = { marcar, concluir }; });

  useEffect(() => {
    let primeira = true; // o primeiro aviso é a própria abertura, não um movimento
    const g = new GloboVivo(alvo.current!, inicial.camera, {
      vista: (altura, direcao, lat) => setVista({ altura, direcao, lat }), ponteiro: setPonto,
      falhaNoMapa: (id) => setFalhas((f) => (f.has(id) ? f : new Set(f).add(id))),
      camera: (camera) => {
        if (primeira) { primeira = false; return; }
        atual.current = { ...atual.current, camera };
        agendar();
      },
      desenho: (p) => acoes.current.marcar(p), fimDoDesenho: () => acoes.current.concluir(),
      lugar: (id) => setEditando(atual.current.lugares.find((l) => l.id === id) ?? null),
    });
    globo.current = g;
    return () => { globo.current = null; g.destruir(); };
  }, [inicial, agendar]);
  useEffect(() => { globo.current?.mapas(projeto.mapas); }, [projeto.mapas]);
  useEffect(() => { globo.current?.relevo(projeto.relevo); }, [projeto.relevo]);
  useEffect(() => { globo.current?.lugares(projeto.lugares); }, [projeto.lugares]);
  useEffect(() => { globo.current?.rascunho(ferramenta ? pontos : null, ferramenta === 'poligono'); }, [ferramenta, pontos]);
  useEffect(() => api.aoFechar(agora), [agora]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void agora().catch(() => {}); return; }
      if (!ferramenta || (e.target as HTMLElement).closest('input, select, textarea, button, dialog')) return;
      if (e.key === 'Escape') usar(null);
      else if (e.key === 'Enter') acoes.current.concluir();
      else if (e.key === 'Backspace') setPontos((l) => l.slice(0, -1));
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [agora, ferramenta]);

  async function sair() {
    try { await agora(); } catch {
      if (!confirm('Não foi possível salvar as últimas mudanças. Sair mesmo assim?')) return;
    }
    await api.sair();
    aoSair();
  }
  async function foto() {
    try {
      const creditos = projeto.mapas.filter((m) => m.visivel && m.alfa > 0 && creditoDe(m)).map(creditoDe);
      if (projeto.relevo) creditos.push('Relevo: Terrain Tiles (Mapzen, AWS Open Data)');
      const salvo = await api.salvarImagem(await globo.current!.imagem(creditos.join('  |  ')), projeto.nome);
      if (salvo) setAviso({ texto: 'Imagem salva.' });
    } catch (e) { setAviso({ texto: mensagem(e) }); }
  }

  const mudarMapa = (id: string, p: Partial<Mapa>) => mudar({ mapas: projeto.mapas.map((m) => (m.id === id ? { ...m, ...p } : m)) });
  const mover = (i: number, passo: number) => {
    const m = [...projeto.mapas];
    [m[i], m[i + passo]] = [m[i + passo], m[i]];
    mudar({ mapas: m });
  };
  function guardar(l: Lugar) {
    const lista = atual.current.lugares;
    mudar({ lugares: lista.some((x) => x.id === l.id) ? lista.map((x) => (x.id === l.id ? l : x)) : [...lista, l] });
    setEditando(null);
  }
  function remover(l: Lugar) {
    const i = atual.current.lugares.findIndex((x) => x.id === l.id);
    mudar({ lugares: atual.current.lugares.filter((x) => x.id !== l.id) });
    setEditando(null);
    setAviso({ texto: `“${l.nome}” foi removido.`, desfazer: () => { mudar({ lugares: atual.current.lugares.toSpliced(i, 0, l) }); setAviso(null); } });
  }
  const area = ferramenta === 'poligono' || (ferramenta === 'medir' && pontos.length > 2);

  return (
    <div className={`globo${painel ? '' : ' sem-painel'}`}>
      <header>
        <button className="icone" aria-pressed={painel} aria-label="Mostrar painel" title="Mostrar ou ocultar o painel" onClick={() => setPainel(!painel)}><Icone nome="painel" /></button>
        <button onClick={() => void sair()}>← Projetos</button>
        <h1>{projeto.nome}</h1>
        <span className={`estado ${estado}`} role="status" title={erro}>
          {estado === 'salvo' ? 'Salvo' : estado === 'salvando' ? 'Salvando…' : 'Não foi possível salvar'}
        </span>
        {estado === 'erro' && <button onClick={() => void agora().catch(() => {})}>Tentar de novo</button>}
        <Busca aoEscolher={(r) => (r.area ? globo.current?.voarParaArea(r.area) : globo.current?.voarPara([[r.lon, r.lat]]))} />
        <button className="icone" aria-label="Configurações" title="Configurações do projeto" onClick={() => configuracoes.current?.showModal()}><Icone nome="ajustes" /></button>
      </header>

      {painel && <section className="lateral">
        <div className="titulo"><h2>Lugares</h2></div>
        {projeto.lugares.length === 0 && <p className="vazio">Use Marcador, Caminho ou Polígono para guardar lugares aqui.</p>}
        <ul className="lugares">
          {projeto.lugares.map((l) => (
            <li key={l.id}>
              <input type="checkbox" checked={l.visivel} aria-label={`Mostrar ${l.nome}`} onChange={(e) => guardar({ ...l, visivel: e.target.checked })} />
              <button className="ir" title="Ir até o lugar" onClick={() => globo.current?.voarPara(l.pontos)}>
                <span className="cor" style={{ color: l.cor }}><Icone nome={l.tipo} /></span>{l.nome}
              </button>
              <button className="icone" aria-label={`Editar ${l.nome}`} title="Editar" onClick={() => setEditando(l)}><Icone nome="editar" /></button>
            </li>
          ))}
        </ul>

        <div className="titulo"><h2>Mapas</h2><button onClick={() => adicionar.current?.showModal()}>Adicionar mapa</button></div>
        {projeto.mapas.length === 0 && <p className="vazio">Nenhum mapa. Adicione um para cobrir o globo.</p>}
        <ul className="mapas">
          {projeto.mapas.map((m, i) => (
            <li key={m.id}>
              <label className="marcar">
                <input type="checkbox" checked={m.visivel} onChange={(e) => mudarMapa(m.id, { visivel: e.target.checked })} />
                <span>{m.nome}</span>
              </label>
              <div className="acoes">
                <input type="range" min="0" max="1" step="0.05" value={m.alfa} aria-label={`Opacidade de ${m.nome}`} title="Opacidade"
                  onChange={(e) => mudarMapa(m.id, { alfa: Number(e.target.value) })} />
                <button disabled={i === 0} aria-label={`Subir ${m.nome}`} title="Subir" onClick={() => mover(i, -1)}>↑</button>
                <button disabled={i === projeto.mapas.length - 1} aria-label={`Descer ${m.nome}`} title="Descer" onClick={() => mover(i, 1)}>↓</button>
                <button aria-label={`Remover ${m.nome}`} title="Remover" onClick={() => mudar({ mapas: projeto.mapas.filter((x) => x.id !== m.id) })}>×</button>
              </div>
              {falhas.has(m.id) && <p className="erro">Parte deste mapa não carregou.</p>}
            </li>
          ))}
        </ul>
        <label className="marcar relevo"><input type="checkbox" checked={projeto.relevo} onChange={(e) => mudar({ relevo: e.target.checked })} />Relevo 3D</label>
      </section>}

      <div className="palco">
        <div className="cena" ref={alvo} />
        <div className="ferramentas" role="toolbar" aria-label="Ferramentas">
          {FERRAMENTAS.map((f) => (
            <button key={f.tipo} aria-pressed={ferramenta === f.tipo} onClick={() => usar(ferramenta === f.tipo ? null : f.tipo)}>
              <Icone nome={f.tipo} />{f.nome}
            </button>
          ))}
          <button onClick={() => void foto()}><Icone nome="imagem" />Salvar imagem</button>
        </div>

        {ferramenta && (
          <div className="desenho" role="status">
            {pontos.length < 2 ? <p>{FERRAMENTAS.find((f) => f.tipo === ferramenta)!.dica}</p> : (
              <dl>
                <div><dt>{ferramenta === 'poligono' ? 'Perímetro' : 'Distância'}</dt><dd>{formatarDistancia(medir(pontos, ferramenta === 'poligono').comprimento, projeto.unidades)}</dd></div>
                {area && pontos.length > 2 && <div><dt>{ferramenta === 'medir' ? 'Área, se fechar' : 'Área'}</dt><dd>{formatarArea(medir(pontos, true).area, projeto.unidades)}</dd></div>}
              </dl>
            )}
            <div className="acoes">
              {pontos.length > 0 && <button onClick={() => setPontos(pontos.slice(0, -1))}>Desfazer ponto</button>}
              {ferramenta === 'medir' && pontos.length > 0 && <button onClick={() => setPontos([])}>Limpar</button>}
              <button onClick={() => usar(null)}>{ferramenta === 'medir' ? 'Fechar' : 'Cancelar'}</button>
              {ferramenta !== 'medir' && ferramenta !== 'ponto' && <button className="principal" disabled={pontos.length < MINIMO[ferramenta]} onClick={() => concluir()}>Concluir</button>}
            </div>
          </div>
        )}
        {aviso && <div className="aviso" role="status">{aviso.texto}{aviso.desfazer && <button onClick={aviso.desfazer}>Desfazer</button>}</div>}

        <nav className="controles" aria-label="Navegação">
          <button aria-label="Apontar para o norte" title="Apontar para o norte" onClick={() => globo.current?.olhar(0, globo.current.camera().inclinacao)}>
            <span className="agulha" style={{ transform: `rotate(${-vista.direcao}deg)` }}>▲<small>N</small></span>
          </button>
          <button aria-label="Inclinar" title="Ver inclinado ou de cima" onClick={() => {
            const c = globo.current!.camera();
            globo.current!.olhar(c.direcao, c.inclinacao < -80 ? -40 : -89.9);
          }}>3D</button>
          <button aria-label="Aproximar" title="Aproximar" onClick={() => globo.current?.zoom(0.5)}>+</button>
          <button aria-label="Afastar" title="Afastar" onClick={() => globo.current?.zoom(2)}>−</button>
        </nav>
      </div>

      <footer>
        <span className="coordenadas">{ponto ? formatarCoordenadas(ponto.lat, ponto.lon, projeto.coordenadas) : 'Passe o mouse sobre o globo'}</span>
        {ponto?.elevacao != null && <span>Elevação: {formatarAltura(ponto.elevacao, projeto.unidades)}</span>}
        {semMaisDetalhe(projeto.mapas, vista.altura - (ponto?.elevacao ?? 0), vista.lat) && <span className="limite" role="status">Este mapa não tem mais detalhe. Afaste ou adicione outro mapa.</span>}
        <span className="direita">Altitude da câmera: {formatarAltura(vista.altura, projeto.unidades)}</span>
      </footer>

      <dialog ref={configuracoes} aria-label="Configurações do projeto">
        <form method="dialog">
          <h2>Configurações do projeto</h2>
          <label>Nome
            <input defaultValue={projeto.nome} maxLength={120} onChange={(e) => { if (e.target.value.trim()) mudar({ nome: e.target.value }); }} />
          </label>
          <Opcoes valores={projeto} mudar={mudar} />
          <div className="acoes"><button className="esquerda" onClick={aoConfigurar}>Configurações do programa</button><button className="principal">Concluir</button></div>
        </form>
      </dialog>
      <AdicionarMapa ref={adicionar} aoAdicionar={(m) => mudar({ mapas: [m, ...projeto.mapas] })} />
      {editando && <EditarLugar key={editando.id} lugar={editando} projeto={projeto} novo={!projeto.lugares.some((l) => l.id === editando.id)}
        aoGuardar={guardar} aoRemover={remover} aoCancelar={() => setEditando(null)} />}
    </div>
  );
}

function Busca({ aoEscolher }: { aoEscolher(r: Resultado): void }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<Resultado[] | null>(null);
  const [recado, setRecado] = useState('');
  const pedido = useRef(0);
  const fechar = () => { pedido.current++; setResultados(null); setRecado(''); };
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    const meu = ++pedido.current;
    setResultados(null);
    setRecado('Buscando…');
    try {
      const r = await buscar(texto);
      if (meu !== pedido.current) return;
      setRecado(r.length ? '' : 'Nada encontrado. Tente outro nome.');
      if (r.length === 1) { aoEscolher(r[0]); fechar(); } else setResultados(r);
    } catch (erro) { if (meu === pedido.current) setRecado(mensagem(erro)); }
  }
  return (
    <form className="busca" role="search" onSubmit={(e) => void enviar(e)} onKeyDown={(e) => { if (e.key === 'Escape') fechar(); }}>
      <Icone nome="busca" />
      <input name="busca" aria-label="Buscar lugar ou coordenadas" placeholder="Buscar lugar ou coordenadas" value={texto} onChange={(e) => { setTexto(e.target.value); fechar(); }} />
      {(recado || resultados?.length) && (
        <div className="resultados">
          {recado && <p role="status">{recado}</p>}
          {resultados?.map((r, i) => <button type="button" key={i} onClick={() => { aoEscolher(r); fechar(); }}><strong>{r.nome}</strong><span>{r.detalhe}</span></button>)}
          {!!resultados?.length && <small>Busca: Nominatim, © colaboradores do OpenStreetMap</small>}
        </div>
      )}
    </form>
  );
}

const CORES = ['#FF5230', '#FFB915', '#2F9E6E', '#2F7FD1', '#8B4FC2', '#FFF3DC'];
function EditarLugar({ lugar, projeto, novo, aoGuardar, aoRemover, aoCancelar }: {
  lugar: Lugar; projeto: Projeto; novo: boolean; aoGuardar(l: Lugar): void; aoRemover(l: Lugar): void; aoCancelar(): void;
}) {
  const [l, setL] = useState(lugar);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); ref.current?.querySelector('input')?.select(); }, []);
  const m = medir(l.pontos, l.tipo === 'poligono');
  return (
    <dialog ref={ref} aria-label="Lugar" onCancel={(e) => { e.preventDefault(); aoCancelar(); }}>
      <form onSubmit={(e) => { e.preventDefault(); aoGuardar({ ...l, nome: l.nome.trim() || lugar.nome }); }}>
        <h2>{novo ? 'Novo lugar' : 'Editar lugar'}</h2>
        <label>Nome<input name="nome" value={l.nome} maxLength={120} onChange={(e) => setL({ ...l, nome: e.target.value })} /></label>
        <label>Descrição<textarea name="descricao" rows={3} value={l.descricao} maxLength={5000} onChange={(e) => setL({ ...l, descricao: e.target.value })} /></label>
        <fieldset className="cores"><legend>Cor</legend>
          {CORES.map((c) => <input key={c} type="radio" name="cor" aria-label={c} value={c} checked={l.cor === c} style={{ background: c }} onChange={() => setL({ ...l, cor: c })} />)}
        </fieldset>
        <p className="medidas">
          {l.tipo === 'ponto' ? formatarCoordenadas(l.pontos[0][1], l.pontos[0][0], projeto.coordenadas)
            : `${l.tipo === 'poligono' ? 'Perímetro' : 'Distância'}: ${formatarDistancia(m.comprimento, projeto.unidades)}`}
          {l.tipo === 'poligono' && ` | Área: ${formatarArea(m.area, projeto.unidades)}`}
        </p>
        <div className="acoes">
          {!novo && <button type="button" className="esquerda" onClick={() => aoRemover(lugar)}>Remover</button>}
          <button type="button" onClick={aoCancelar}>{novo ? 'Descartar' : 'Cancelar'}</button>
          <button className="principal">Guardar</button>
        </div>
      </form>
    </dialog>
  );
}

function AdicionarMapa({ ref, aoAdicionar }: { ref: React.RefObject<HTMLDialogElement | null>; aoAdicionar(m: Mapa): void }) {
  const [erro, setErro] = useState('');
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const campo = (n: string) => String(f.get(n) ?? '').trim();
    const problema = erroUrlMapa(campo('url'));
    if (problema) { setErro(problema); return; }
    aoAdicionar(novoMapa({ nome: campo('nome') || new URL(campo('url')).hostname, url: campo('url'), credito: campo('credito'), nivelMax: Number(campo('nivel')) }));
    e.currentTarget.reset();
    setErro('');
    ref.current?.close();
  }
  return (
    <dialog ref={ref} aria-label="Adicionar mapa">
      <h2>Adicionar mapa</h2>
      <div className="prontos">
        {CATALOGO.map((m) => <button key={m.chave} onClick={() => { aoAdicionar(novoMapa(m)); ref.current?.close(); }}>{m.nome}</button>)}
      </div>
      <form onSubmit={enviar} noValidate>
        <h3>Ou cole a URL de um mapa da web</h3>
        <label>Endereço<input name="url" spellCheck={false} placeholder="https://servidor/{z}/{x}/{y}.png" /></label>
        <label>Nome<input name="nome" maxLength={120} /></label>
        <label>Autor ou fonte<input name="credito" maxLength={300} /></label>
        <label>Nível máximo de detalhe<input name="nivel" type="number" min="0" max="24" defaultValue="19" /></label>
        <p className="erro" role="alert">{erro}</p>
        <div className="acoes"><button type="button" onClick={() => ref.current?.close()}>Cancelar</button><button className="principal">Adicionar</button></div>
      </form>
    </dialog>
  );
}
