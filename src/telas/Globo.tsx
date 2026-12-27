import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, mensagem } from '../api';
import { CATALOGO, creditoDe, novoMapa, semMaisDetalhe } from '../comum/catalogo';
import { buscar, type Resultado } from '../busca';
import { medir } from '../comum/medidas';
import {
  descendentes, MAX_LIGACOES, erroUrlMapa, escondidos, formatarAltura, formatarArea, formatarCoordenadas, formatarDistancia, MINIMO,
  type Ligacao, type Lugar, type Mapa, type Pasta, type Posicao, type Projeto, type TipoLugar,
} from '../comum/projeto';
import { escreverKml, paraBytes, paraKmz, type Conteudo } from '../comum/dados';
import { enderecosLocais, semSegredo, temSegredo } from '../comum/enderecos';
import { GloboVivo, type Ponto } from '../globo';
import { importarArquivo, importarUrl, SistemaDesconhecido } from '../importar';
import { useLigacoes } from '../ligacoes';
import { Arvore } from './Arvore';
import { ExportarComSegredo, NotaSegredo } from './Avisos';
import { AdicionarDados, EditarLigacao, EditarPasta, EscolherSistema } from './Dados';
import { Icone } from './Icone';
import { Menu, type GrupoMenu } from './Menu';
import { Opcoes } from './Opcoes';

type Estado = 'salvo' | 'salvando' | 'erro';

/** Grava sozinho pouco depois de cada mudança; `agora` grava o que estiver pendente. */
function useSalvamento(projeto: React.RefObject<Projeto>, caminho: string) {
  const [estado, setEstado] = useState<Estado>('salvo');
  const [erro, setErro] = useState('');
  const pendente = useRef(false);
  const relogio = useRef(0);
  const emCurso = useRef<Promise<void> | null>(null);
  const agora = useCallback(async () => {
    clearTimeout(relogio.current);
    // Quem chama ao fechar precisa esperar também a gravação que já começou; se ela falhar, tenta de novo abaixo.
    while (emCurso.current) await emCurso.current.catch(() => {});
    if (!pendente.current) return;
    pendente.current = false;
    try {
      emCurso.current = api.salvar(projeto.current, caminho).finally(() => { emCurso.current = null; });
      await emCurso.current;
      if (!pendente.current) setEstado('salvo');
    } catch (e) {
      pendente.current = true;
      setEstado('erro');
      setErro(mensagem(e));
      throw e;
    }
  }, [projeto, caminho]);
  useEffect(() => () => clearTimeout(relogio.current), []);
  const agendar = useCallback(() => {
    pendente.current = true;
    setEstado('salvando');
    clearTimeout(relogio.current);
    relogio.current = window.setTimeout(() => void agora().catch(() => {}), 800);
  }, [agora]);
  return { estado, erro, agora, agendar };
}

const plural = (n: number) => (n === 1 ? '1 lugar' : `${n.toLocaleString('pt-BR')} lugares`);
type Ferramenta = TipoLugar | 'medir';
const FERRAMENTAS: { tipo: Ferramenta; nome: string; dica: string }[] = [
  { tipo: 'ponto', nome: 'Marcador', dica: 'Clique no lugar que quer marcar.' },
  { tipo: 'caminho', nome: 'Caminho', dica: 'Clique para traçar o caminho.' },
  { tipo: 'poligono', nome: 'Polígono', dica: 'Clique para contornar a área.' },
  { tipo: 'medir', nome: 'Medir', dica: 'Clique em dois ou mais pontos.' },
];

export default function Globo({ inicial, caminho, bloqueados = [], aoSair, aoConfigurar }: { inicial: Projeto; caminho: string; bloqueados?: string[]; aoSair(): void; aoConfigurar(): void }) {
  const [projeto, setProjeto] = useState(inicial);
  const atual = useRef(inicial);
  const { estado, erro, agora, agendar } = useSalvamento(atual, caminho);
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
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => void; fixo?: boolean } | null>(null);
  const [vendo, setVendo] = useState<Lugar | null>(null);
  const [pasta, setPasta] = useState<Pasta | null>(null);
  const [ligacao, setLigacao] = useState<Ligacao | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  const [lendo, setLendo] = useState<AbortController | null>(null);
  // Importação parada à espera do sistema de coordenadas; `repetir` lê os mesmos dados de novo.
  const [semSistema, setSemSistema] = useState<{ repetir(epsg: number): void } | null>(null);
  const [segredo, setSegredo] = useState<{ tipo: 'kml' | 'kmz'; ligacoes: Ligacao[] } | null>(null);
  // Mapas e ligações que não podem ser carregados nesta sessão. Continuam no projeto como estão.
  const [barrados] = useState<ReadonlySet<string>>(() => {
    const nao = new Set(bloqueados);
    const barrado = (mapas: Mapa[], ligacoes: Ligacao[]) => enderecosLocais({ ...inicial, mapas, ligacoes }).some((u) => nao.has(u));
    return new Set(nao.size ? [...inicial.mapas.filter((m) => barrado([m], [])), ...inicial.ligacoes.filter((l) => barrado([], [l]))].map((x) => x.id) : []);
  });
  const mapasNoGlobo = useMemo(() => projeto.mapas.filter((m) => !barrados.has(m.id)), [projeto.mapas, barrados]);
  const ligacoesPermitidas = useMemo(() => projeto.ligacoes.filter((l) => !barrados.has(l.id)), [projeto.ligacoes, barrados]);
  const { estados, atualizar } = useLigacoes(ligacoesPermitidas);
  // Tudo o que aparece no globo: lugares do projeto e os que vêm dos dados ligados.
  const [noGlobo, ocultos] = useMemo(() => {
    const todos = [...projeto.lugares], fora = escondidos(projeto.pastas, projeto.lugares);
    for (const l of projeto.ligacoes) {
      const c = estados[l.id]?.conteudo;
      if (!c) continue;
      for (const x of c.lugares) todos.push(x);
      for (const id of l.visivel ? escondidos(c.pastas, c.lugares) : c.lugares.map((x) => x.id)) fora.add(id);
    }
    return [todos, fora];
  }, [projeto.lugares, projeto.pastas, projeto.ligacoes, estados]);
  const visiveis = useRef(noGlobo);
  useEffect(() => { visiveis.current = noGlobo; });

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
    setEditando({ id: crypto.randomUUID(), tipo: ferramenta, nome: `${nome} ${atual.current.lugares.length + 1}`, descricao: '', cor: '#FF5230', visivel: true, pontos: lista, pasta: null });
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
    const g = new GloboVivo(alvo.current!, inicial.camera, {
      vista: (altura, direcao, lat) => setVista({ altura, direcao, lat }), ponteiro: setPonto,
      falhaNoMapa: (id) => setFalhas((f) => (f.has(id) ? f : new Set(f).add(id))),
      camera: (camera) => {
        // Ao abrir, o globo avisa que parou na posição já gravada: isso não é uma mudança.
        const c = atual.current.camera;
        if (Math.abs(c.lat - camera.lat) < 1e-6 && Math.abs(c.lon - camera.lon) < 1e-6 && Math.abs(c.altura / camera.altura - 1) < 1e-4
          && Math.abs(c.direcao - camera.direcao) < 0.01 && Math.abs(c.inclinacao - camera.inclinacao) < 0.01) return;
        atual.current = { ...atual.current, camera };
        agendar();
      },
      desenho: (p) => acoes.current.marcar(p), fimDoDesenho: () => acoes.current.concluir(),
      lugar: (id) => {
        const meu = atual.current.lugares.find((l) => l.id === id);
        if (meu) setEditando(meu); else setVendo(visiveis.current.find((l) => l.id === id) ?? null);
      },
    });
    globo.current = g;
    return () => { globo.current = null; g.destruir(); };
  }, [inicial, agendar]);
  useEffect(() => { globo.current?.mapas(mapasNoGlobo); }, [mapasNoGlobo]);
  useEffect(() => { globo.current?.relevo(projeto.relevo); }, [projeto.relevo]);
  useEffect(() => { globo.current?.lugares(noGlobo, ocultos); }, [noGlobo, ocultos]);
  useEffect(() => { globo.current?.rascunho(ferramenta ? pontos : null, ferramenta === 'poligono'); }, [ferramenta, pontos]);
  useEffect(() => api.aoFechar(agora), [agora]);
  useEffect(() => {
    if (!aviso || aviso.fixo) return;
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
      const creditos = mapasNoGlobo.filter((m) => m.visivel && m.alfa > 0 && creditoDe(m)).map(creditoDe);
      if (projeto.relevo) creditos.push('Relevo: Terrain Tiles (Mapzen, AWS Open Data)');
      const salvo = await api.salvarArquivo(await globo.current!.imagem(creditos.join('  |  ')), projeto.nome, 'png');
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
  const ir = (p: Posicao[]) => { void globo.current?.voarPara(p); };
  function guardarPasta(p: Pasta) {
    const l = atual.current.pastas;
    mudar({ pastas: l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p] });
    setPasta(null);
  }
  const novaPasta = () => setPasta({ id: crypto.randomUUID(), nome: 'Nova pasta', pai: null, visivel: true });
  function removerPasta(p: Pasta) {
    const { pastas, lugares } = atual.current;
    const ids = descendentes(pastas, p.id);
    const dentro = (l: Lugar) => l.pasta !== null && ids.has(l.pasta);
    const [saemP, saemL] = [pastas.filter((x) => ids.has(x.id)), lugares.filter(dentro)];
    mudar({ pastas: pastas.filter((x) => !ids.has(x.id)), lugares: lugares.filter((l) => !dentro(l)) });
    setPasta(null);
    setAviso({ texto: `A pasta “${p.nome}” foi removida.`, desfazer: () => {
      const existe = new Set(atual.current.pastas.map((x) => x.id));
      mudar({ pastas: [...atual.current.pastas, ...saemP.map((x) => (x.id === p.id && x.pai && !existe.has(x.pai) ? { ...x, pai: null } : x))], lugares: [...atual.current.lugares, ...saemL] });
      setAviso(null);
    } });
  }
  function moverPara(id: string, destino: string | null) {
    const { pastas, lugares } = atual.current;
    if (lugares.some((l) => l.id === id)) mudar({ lugares: lugares.map((l) => (l.id === id ? { ...l, pasta: destino } : l)) });
    else if (pastas.some((p) => p.id === id) && !(destino && descendentes(pastas, id).has(destino))) mudar({ pastas: pastas.map((p) => (p.id === id ? { ...p, pai: destino } : p)) });
  }
  function guardarLigacao(l: Ligacao) {
    const x = atual.current.ligacoes;
    if (x.length >= MAX_LIGACOES && !x.some((y) => y.id === l.id)) { setAviso({ texto: `Um projeto pode ter até ${MAX_LIGACOES} dados ligados.`, fixo: true }); return; }
    mudar({ ligacoes: x.some((y) => y.id === l.id) ? x.map((y) => (y.id === l.id ? l : y)) : [...x, l] });
    setLigacao(null);
  }
  function removerLigacao(l: Ligacao) {
    mudar({ ligacoes: atual.current.ligacoes.filter((x) => x.id !== l.id) });
    setLigacao(null);
    setAviso({ texto: `“${l.nome}” foi removido.`, desfazer: () => { guardarLigacao(l); setAviso(null); } });
  }

  /** Põe o conteúdo lido em uma pasta nova, com opção de desfazer. */
  const leitura = useRef<AbortController | null>(null);
  useEffect(() => () => leitura.current?.abort(), []); // sair do projeto cancela o que ainda está sendo lido
  async function importar(ler: (s: AbortSignal, epsg?: number) => Promise<Conteudo | null>, epsg?: number) {
    leitura.current?.abort();
    const controle = new AbortController();
    leitura.current = controle;
    setLendo(controle);
    try {
      const c = await ler(controle.signal, epsg);
      controle.signal.throwIfAborted();
      if (!c) return;
      if (!c.lugares.length) throw new Error(['Nenhum lugar foi encontrado nesses dados.', ...c.avisos].join(' '));
      const raiz: Pasta = { id: crypto.randomUUID(), nome: c.nome.slice(0, 120), pai: null, visivel: true };
      const novas = [raiz, ...c.pastas.map((p) => ({ ...p, pai: p.pai ?? raiz.id }))];
      mudar({ pastas: [...atual.current.pastas, ...novas], lugares: [...atual.current.lugares, ...c.lugares.map((l) => ({ ...l, pasta: l.pasta ?? raiz.id }))] });
      ir(c.lugares.flatMap((l) => l.pontos));
      setAviso({
        texto: `${plural(c.lugares.length)} em “${raiz.nome}”.${c.avisos.length ? ` Não mostrado: ${c.avisos.join('; ')}.` : ''}`, fixo: c.avisos.length > 0,
        desfazer: () => {
          // Só sai o que veio nesta importação; o que a pessoa moveu para dentro dela sobe para o primeiro nível.
          const pastas = new Set(novas.map((p) => p.id)), lugares = new Set(c.lugares.map((l) => l.id));
          mudar({
            pastas: atual.current.pastas.filter((p) => !pastas.has(p.id)).map((p) => (p.pai && pastas.has(p.pai) ? { ...p, pai: null } : p)),
            lugares: atual.current.lugares.filter((l) => !lugares.has(l.id)).map((l) => (l.pasta && pastas.has(l.pasta) ? { ...l, pasta: null } : l)),
          });
          setAviso(null);
        },
      });
    } catch (e) {
      if (controle.signal.aborted) return;
      if (e instanceof SistemaDesconhecido) setSemSistema({ repetir: (codigo) => void importar(ler, codigo) });
      else setAviso({ texto: mensagem(e), fixo: true });
    }
    finally { setLendo((x) => (x === controle ? null : x)); }
  }
  function importarDoComputador() {
    // O arquivo escolhido fica guardado: repetir a leitura não abre a janela de arquivo outra vez.
    let a: Awaited<ReturnType<typeof api.escolherDados>> = null;
    return importar(async (s, epsg) => { a ??= await api.escolherDados(); return a && importarArquivo(a, s, epsg); });
  }
  async function exportar(tipo: 'kml' | 'kmz', comSegredo = true) {
    try {
      const p = atual.current;
      const kml = escreverKml(comSegredo ? p : { ...p, ligacoes: p.ligacoes.filter((l) => !temSegredo(l.url)) });
      if (await api.salvarArquivo(tipo === 'kml' ? paraBytes(kml) : paraKmz(kml), projeto.nome, tipo)) setAviso({ texto: `${tipo.toUpperCase()} salvo.` });
    } catch (e) { setAviso({ texto: mensagem(e), fixo: true }); }
  }
  function pedirExportacao(tipo: 'kml' | 'kmz') {
    const ligacoes = atual.current.ligacoes.filter((l) => temSegredo(l.url));
    if (ligacoes.length) setSegredo({ tipo, ligacoes }); else void exportar(tipo);
  }
  const area = ferramenta === 'poligono' || (ferramenta === 'medir' && pontos.length > 2);

  const norte = () => globo.current?.olhar(0, globo.current.camera().inclinacao);
  const inclinar = () => { const c = globo.current?.camera(); if (c) globo.current!.olhar(c.direcao, c.inclinacao < -80 ? -40 : -89.9); };
  const site = (caminho: string) => () => { window.open(`https://github.com/Bieelogrom/GloboLivre${caminho}`); };
  const menus: GrupoMenu[] = [
    { nome: 'Arquivo', itens: [
      { nome: 'Salvar agora', atalho: 'Ctrl+S', acao: () => void agora().catch(() => {}) }, { nome: 'Exportar imagem…', acao: () => void foto() }, '-',
      { nome: 'Abrir arquivo de dados…', acao: () => void importarDoComputador() }, { nome: 'Exportar lugares em KML…', acao: () => pedirExportacao('kml') }, { nome: 'Exportar lugares em KMZ…', acao: () => pedirExportacao('kmz') }, '-',
      { nome: 'Voltar aos projetos', acao: () => void sair() }] },
    { nome: 'Adicionar', itens: [
      { nome: 'Novo marcador', acao: () => usar('ponto') }, { nome: 'Novo caminho', acao: () => usar('caminho') }, { nome: 'Novo polígono', acao: () => usar('poligono') }, '-',
      { nome: 'Dados de arquivo ou endereço…', acao: () => setAdicionando(true) }, { nome: 'Pasta de lugares…', acao: novaPasta },
      { nome: 'Mapa da web…', acao: () => adicionar.current?.showModal() }] },
    { nome: 'Ver', itens: [
      { nome: 'Painel lateral', marcado: painel, acao: () => setPainel(!painel) }, { nome: 'Relevo', marcado: projeto.relevo, acao: () => mudar({ relevo: !projeto.relevo }) }, '-',
      { nome: 'Norte para cima', acao: norte }, { nome: 'Inclinar ou ver de cima', acao: inclinar },
      { nome: 'Aproximar', acao: () => globo.current?.zoom(0.5) }, { nome: 'Afastar', acao: () => globo.current?.zoom(2) }] },
    { nome: 'Ferramentas', itens: [
      { nome: 'Medir distância e área', acao: () => usar('medir') }, '-',
      { nome: 'Configurações do projeto…', acao: () => configuracoes.current?.showModal() }, { nome: 'Configurações do programa…', acao: aoConfigurar }] },
    { nome: 'Ajuda', itens: [
      { nome: 'Mapas de satélite para importar', acao: site('/blob/main/docs/mapas.md') }, { nome: 'Página do projeto', acao: site('') }, { nome: 'Relatar um problema', acao: site('/issues') }] },
  ];

  return (
    <div className={`globo${painel ? '' : ' sem-painel'}`}>
      <header>
        <Menu grupos={menus} />
        <h1>{projeto.nome}</h1>
        <span className={`estado ${estado}`} role="status" title={erro}>
          {estado === 'salvo' ? 'Salvo' : estado === 'salvando' ? 'Salvando…' : 'Não foi possível salvar'}
        </span>
        {estado === 'erro' && <button onClick={() => void agora().catch(() => {})}>Tentar de novo</button>}
        <button className="direita" onClick={() => void sair()}>← Projetos</button>
      </header>

      {painel && <section className="lateral">
        <details open>
          <summary>Buscar</summary>
          <Busca aoEscolher={(r) => (r.area ? globo.current?.voarParaArea(r.area) : globo.current?.voarPara([[r.lon, r.lat]]))} />
        </details>
        <details open className="cresce">
        <summary>Lugares</summary>
        {!projeto.lugares.length && !projeto.pastas.length && !projeto.ligacoes.length && <p className="vazio">Desenhe com Marcador, Caminho ou Polígono, ou adicione um arquivo de dados (KML, Shapefile, GeoPackage e outros).</p>}
        <Arvore pastas={projeto.pastas} lugares={projeto.lugares} acoes={{
          ir, abrirLugar: setEditando, editarPasta: setPasta, mover: moverPara,
          mostrarLugar: (l, visivel) => guardar({ ...l, visivel }), mostrarPasta: (p, visivel) => guardarPasta({ ...p, visivel }),
        }} />
        {projeto.ligacoes.map((l) => {
          const e = estados[l.id];
          const barrada = barrados.has(l.id);
          return (
            <div className="ligacao" key={l.id}>
              <div className="linha">
                <input type="checkbox" checked={l.visivel} disabled={barrada} aria-label={`Mostrar ${l.nome}`} onChange={(ev) => guardarLigacao({ ...l, visivel: ev.target.checked })} />
                <button className="ir" title={semSegredo(l.url)} onClick={() => ir(e?.conteudo?.lugares.flatMap((x) => x.pontos) ?? [])}><Icone nome="dados" /><span>{l.nome}</span></button>
                <button className="icone" disabled={barrada || e?.carregando} aria-label={`Atualizar ${l.nome}`} title="Atualizar" onClick={() => void atualizar(l)}><Icone nome="atualizar" /></button>
                <button className="icone" aria-label={`Editar ${l.nome}`} title="Editar" onClick={() => setLigacao(l)}><Icone nome="editar" /></button>
              </div>
              {barrada && <p className="nota">Bloqueado: rede local</p>}
              <p className={e?.erro ? 'erro' : 'nota'} role="status">{e?.carregando ? 'Baixando…' : e?.erro || (e?.conteudo ? `${plural(e.conteudo.lugares.length)}, às ${new Date(e.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '')}</p>
              {!!e?.conteudo?.avisos.length && <p className="nota">Não mostrado: {e.conteudo.avisos.join('; ')}.</p>}
              {l.visivel && e?.conteudo && <Arvore pastas={e.conteudo.pastas} lugares={e.conteudo.lugares} acoes={{ ir, abrirLugar: setVendo }} />}
            </div>
          );
        })}
        <div className="botoes"><button className="contorno" onClick={() => setAdicionando(true)}>Adicionar dados</button><button className="contorno" onClick={novaPasta}>Nova pasta</button></div>
        </details>
        <details open>
        <summary>Mapas</summary>
        {projeto.mapas.length === 0 && <p className="vazio">Nenhum mapa. Adicione um para cobrir o globo.</p>}
        <ul className="mapas">
          {projeto.mapas.map((m, i) => (
            <li key={m.id}>
              <label className="marcar">
                <input type="checkbox" checked={m.visivel} disabled={barrados.has(m.id)} onChange={(e) => mudarMapa(m.id, { visivel: e.target.checked })} />
                <span>{m.nome}</span>
              </label>
              <div className="acoes">
                <input type="range" min="0" max="1" step="0.05" value={m.alfa} disabled={barrados.has(m.id)} aria-label={`Opacidade de ${m.nome}`} title="Opacidade"
                  onChange={(e) => mudarMapa(m.id, { alfa: Number(e.target.value) })} />
                <button disabled={i === 0} aria-label={`Subir ${m.nome}`} title="Subir" onClick={() => mover(i, -1)}>↑</button>
                <button disabled={i === projeto.mapas.length - 1} aria-label={`Descer ${m.nome}`} title="Descer" onClick={() => mover(i, 1)}>↓</button>
                <button aria-label={`Remover ${m.nome}`} title="Remover" onClick={() => mudar({ mapas: projeto.mapas.filter((x) => x.id !== m.id) })}>×</button>
              </div>
              {barrados.has(m.id) && <p className="nota">Bloqueado: rede local</p>}
              {falhas.has(m.id) && <p className="erro">Parte deste mapa não carregou.</p>}
            </li>
          ))}
        </ul>
        <label className="marcar relevo"><input type="checkbox" checked={projeto.relevo} onChange={(e) => mudar({ relevo: e.target.checked })} />Relevo 3D</label>
        <button className="contorno" onClick={() => adicionar.current?.showModal()}>Adicionar mapa</button>
        </details>
      </section>}

      <div className="palco">
        <div className="ferramentas" role="toolbar" aria-label="Ferramentas">
          <button aria-pressed={painel} aria-label="Painel lateral" title="Mostrar ou ocultar o painel lateral" onClick={() => setPainel(!painel)}><Icone nome="painel" /></button>
          <hr />
          {FERRAMENTAS.map((f) => (
            <button key={f.tipo} aria-pressed={ferramenta === f.tipo} onClick={() => usar(ferramenta === f.tipo ? null : f.tipo)}>
              <Icone nome={f.tipo} />{f.nome}
            </button>
          ))}
          <button onClick={() => void foto()}><Icone nome="imagem" />Salvar imagem</button>
          <button className="direita" aria-label="Configurações" title="Configurações do projeto" onClick={() => configuracoes.current?.showModal()}><Icone nome="ajustes" /></button>
        </div>
        <div className="vista">
        <div className="cena" ref={alvo} />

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
        {aviso && <div className="aviso" role="status">{aviso.texto}{aviso.desfazer && <button onClick={aviso.desfazer}>Desfazer</button>}{aviso.fixo && <button onClick={() => setAviso(null)}>Fechar</button>}</div>}
        {lendo && <div className="aviso" role="status">Lendo os dados…<button onClick={() => { lendo.abort(); setLendo(null); }}>Cancelar</button></div>}

        <nav className="controles" aria-label="Navegação">
          <button aria-label="Apontar para o norte" title="Apontar para o norte" onClick={norte}>
            <span className="agulha" style={{ transform: `rotate(${-vista.direcao}deg)` }}>▲<small>N</small></span>
          </button>
          <button aria-label="Inclinar" title="Ver inclinado ou de cima" onClick={inclinar}>3D</button>
          <button aria-label="Aproximar" title="Aproximar" onClick={() => globo.current?.zoom(0.5)}>+</button>
          <button aria-label="Afastar" title="Afastar" onClick={() => globo.current?.zoom(2)}>−</button>
        </nav>
        </div>
      </div>

      <footer>
        <span className="coordenadas">{ponto ? formatarCoordenadas(ponto.lat, ponto.lon, projeto.coordenadas) : 'Passe o mouse sobre o globo'}</span>
        {ponto?.elevacao != null && <span>Elevação: {formatarAltura(ponto.elevacao, projeto.unidades)}</span>}
        {semMaisDetalhe(mapasNoGlobo, vista.altura - (ponto?.elevacao ?? 0), vista.lat) && <span className="limite" role="status">Este mapa não tem mais detalhe. Afaste ou adicione outro mapa.</span>}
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
      {vendo && <EditarLugar key={vendo.id} lugar={vendo} projeto={projeto} leitura novo={false} aoGuardar={() => {}} aoRemover={() => {}} aoCancelar={() => setVendo(null)} />}
      {pasta && <EditarPasta key={pasta.id} pasta={pasta} nova={!projeto.pastas.some((p) => p.id === pasta.id)} aoGuardar={guardarPasta} aoRemover={() => removerPasta(pasta)} aoFechar={() => setPasta(null)} />}
      {ligacao && <EditarLigacao key={ligacao.id} ligacao={ligacao} aoGuardar={guardarLigacao} aoRemover={() => removerLigacao(ligacao)} aoFechar={() => setLigacao(null)} />}
      {segredo && <ExportarComSegredo ligacoes={segredo.ligacoes} aoFechar={() => setSegredo(null)}
        aoExportar={(comSegredo) => { setSegredo(null); void exportar(segredo.tipo, comSegredo); }} />}
      {semSistema && <EscolherSistema aoConfirmar={(epsg) => { setSemSistema(null); semSistema.repetir(epsg); }} aoFechar={() => setSemSistema(null)} />}
      {adicionando && <AdicionarDados aoArquivo={() => void importarDoComputador()} aoCopiar={(url) => void importar((s, epsg) => importarUrl(url, s, epsg))} aoLigar={guardarLigacao} aoFechar={() => setAdicionando(false)} />}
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
      <div className="campo"><Icone nome="busca" /><input name="busca" aria-label="Buscar lugar ou coordenadas" placeholder="Lugar ou coordenadas" value={texto} onChange={(e) => { setTexto(e.target.value); fechar(); }} />
        <button className="principal">Ir</button></div>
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
function EditarLugar({ lugar, projeto, novo, leitura = false, aoGuardar, aoRemover, aoCancelar }: {
  lugar: Lugar; projeto: Projeto; novo: boolean; leitura?: boolean; aoGuardar(l: Lugar): void; aoRemover(l: Lugar): void; aoCancelar(): void;
}) {
  const [l, setL] = useState(lugar);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); ref.current?.querySelector('input')?.select(); }, []);
  const [fator, unidade] = projeto.unidades === 'metrico' ? [1, 'm'] : [0.3048, 'pés'];
  const emTexto = (metros: number) => (metros / fator).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false });
  const [altura, setAltura] = useState(lugar.altura ? emTexto(lugar.altura) : '');
  const [erroAltura, setErroAltura] = useState('');
  const m = medir(l.pontos, l.tipo === 'poligono');
  function guardarLugar(e: FormEvent) {
    e.preventDefault();
    const novoLugar = { ...l, nome: l.nome.trim() || lugar.nome };
    // Sem mexer no campo, o valor em metros fica como está, sem arredondar na ida e volta da unidade.
    if (l.tipo === 'poligono' && altura !== (lugar.altura ? emTexto(lugar.altura) : '')) {
      const t = altura.trim();
      if (t && !/^\d+([.,]\d+)?$/.test(t)) { setErroAltura('Digite a altura só com números, como 12,5.'); return; }
      const metros = Number(t.replace(',', '.')) * fator;
      if (metros > 0) novoLugar.altura = metros; else delete novoLugar.altura;
    }
    aoGuardar(novoLugar);
  }
  return (
    <dialog ref={ref} aria-label="Lugar" onCancel={(e) => { e.preventDefault(); aoCancelar(); }}>
      <form onSubmit={guardarLugar}>
        <h2>{leitura ? l.nome : novo ? 'Novo lugar' : 'Editar lugar'}</h2>
        {leitura ? l.descricao && <p className="descricao">{l.descricao}</p> : <>
        <label>Nome<input name="nome" value={l.nome} maxLength={120} onChange={(e) => setL({ ...l, nome: e.target.value })} /></label>
        <label>Descrição<textarea name="descricao" rows={3} value={l.descricao} maxLength={5000} onChange={(e) => setL({ ...l, descricao: e.target.value })} /></label>
        <fieldset className="cores"><legend>Cor</legend>
          {[...new Set([...CORES, lugar.cor])].map((c) => <input key={c} type="radio" name="cor" aria-label={c} value={c} checked={l.cor === c} style={{ background: c }} onChange={() => setL({ ...l, cor: c })} />)}
        </fieldset>
        {l.tipo === 'poligono' && <label>Altura em {unidade} (opcional)
          <input name="altura" value={altura} inputMode="decimal" placeholder="Sem altura" aria-invalid={!!erroAltura} onChange={(e) => { setAltura(e.target.value); setErroAltura(''); }} />
        </label>}
        {erroAltura && <p className="erro" role="alert">{erroAltura}</p>}
        {projeto.pastas.length > 0 && <label>Pasta
          <select name="pasta" value={l.pasta ?? ''} onChange={(e) => setL({ ...l, pasta: e.target.value || null })}>
            <option value="">Nenhuma</option>{projeto.pastas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select></label>}
        </>}
        <p className="medidas">
          {l.tipo === 'ponto' ? formatarCoordenadas(l.pontos[0][1], l.pontos[0][0], projeto.coordenadas)
            : `${l.tipo === 'poligono' ? 'Perímetro' : 'Distância'}: ${formatarDistancia(m.comprimento, projeto.unidades)}`}
          {l.tipo === 'poligono' && ` | Área: ${formatarArea(m.area - (l.furos ?? []).reduce((t, f) => t + medir(f, true).area, 0), projeto.unidades)}`}
          {leitura && l.tipo === 'poligono' && !!l.altura && ` | Altura: ${emTexto(l.altura)} ${unidade}`}
        </p>
        {l.atributos && <div className="atributos"><table><tbody>{Object.entries(l.atributos).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table></div>}
        <div className="acoes">
          {!novo && !leitura && <button type="button" className="esquerda" onClick={() => aoRemover(lugar)}>Remover</button>}
          {leitura ? <button type="button" className="principal" onClick={aoCancelar}>Fechar</button> : <>
            <button type="button" onClick={aoCancelar}>{novo ? 'Descartar' : 'Cancelar'}</button>
            <button className="principal">Guardar</button></>}
        </div>
      </form>
    </dialog>
  );
}

function AdicionarMapa({ ref, aoAdicionar }: { ref: React.RefObject<HTMLDialogElement | null>; aoAdicionar(m: Mapa): void }) {
  const [erro, setErro] = useState('');
  const [endereco, setEndereco] = useState('');
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const campo = (n: string) => String(f.get(n) ?? '').trim();
    const problema = erroUrlMapa(campo('url'));
    if (problema) { setErro(problema); return; }
    aoAdicionar(novoMapa({ nome: campo('nome') || new URL(campo('url')).hostname, url: campo('url'), credito: campo('credito'), nivelMax: Number(campo('nivel')) }));
    e.currentTarget.reset();
    setEndereco('');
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
        <label>Endereço<input name="url" spellCheck={false} placeholder="https://servidor/{z}/{x}/{y}.png" onChange={(e) => setEndereco(e.target.value)} /></label>
        <NotaSegredo url={endereco} />
        <label>Nome<input name="nome" maxLength={120} /></label>
        <label>Autor ou fonte<input name="credito" maxLength={300} /></label>
        <label>Nível máximo de detalhe<input name="nivel" type="number" min="0" max="24" defaultValue="19" /></label>
        <p className="erro" role="alert">{erro}</p>
        <div className="acoes"><button type="button" onClick={() => ref.current?.close()}>Cancelar</button><button className="principal">Adicionar</button></div>
      </form>
    </dialog>
  );
}
