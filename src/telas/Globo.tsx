import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, mensagem } from '../api';
import { LOCAIS, creditoDe, semMaisDetalhe } from '../comum/catalogo';
import { buscar, enderecoDe, type Resultado } from '../busca';
import { atalhoDe, type IdAtalho } from '../comum/atalhos';
import { ESCALAS, type Config } from '../comum/config';
import { copiar } from '../comum/copiar';
import { medir } from '../comum/medidas';
import {
  mesmaVista,
  coordenadasParaCopiar, descendentes, nomeEmFrase, MAX_LIGACOES, escondidos, formatarAltura, formatarArea, formatarCoordenadas, formatarDistancia, lerAltura, MINIMO,
  type CopiaCoordenadas, type Ligacao, type Lugar, type Mapa, type Pasta, type Posicao, type Projeto, type TipoLugar,
} from '../comum/projeto';
import { escreverKml, paraBytes, paraKmz, type Conteudo } from '../comum/dados';
import { semSegredo, temSegredo } from '../comum/enderecos';
import { Historico, type Passo } from './historico';
import { ICONES_MARCADOR } from '../comum/icones-marcador';
import { GloboVivo, type PedidoDeMenu, type Ponto } from '../globo';
import { importarArquivo, importarUrl, SistemaDesconhecido } from '../importar';
import { useLigacoes } from '../ligacoes';
import { AdicionarMapa } from './AdicionarMapa';
import { Arvore, type ComandoPastas } from './Arvore';
import { ExportarComSegredo } from './Avisos';
import { Documentacao } from './Documentacao';
import { AdicionarDados, EditarLigacao, EditarPasta, EscolherSistema } from './Dados';
import { Icone } from './Icone';
import { Menu, type GrupoMenu } from './Menu';
import { MenuGlobo, type ItemGlobo } from './MenuGlobo';
import { FORMATOS_COPIA, Opcoes } from './Opcoes';
import { useAtalhos } from './useAtalhos';
import { version } from '../../package.json';

/** Formulário de relatos, já com a versão do programa preenchida. */
const RELATAR = `https://docs.google.com/forms/d/e/1FAIpQLSf5C4d7w_G5gj0notBQvO0Jwiw-pBjzGNsQ4q2OBTLdNf3a2g/viewform?usp=pp_url&entry.914073988=${encodeURIComponent(version)}`;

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

// Acompanha o separador decimal escolhido; é atualizado a cada desenho da tela.
let localNumeros = 'pt-BR';
const plural = (n: number) => (n === 1 ? '1 lugar' : `${n.toLocaleString(localNumeros)} lugares`);
type Ferramenta = TipoLugar | 'medir';
/** A câmera está sobre a área do mapa e perto o bastante para ele ser percebido. */
function naVista([oeste, sul, leste, norte]: [number, number, number, number], c: { lat: number; lon: number; altura: number }) {
  const dentro = c.lat >= sul && c.lat <= norte && (oeste <= leste ? c.lon >= oeste && c.lon <= leste : c.lon >= oeste || c.lon <= leste);
  const tamanho = Math.max((leste - oeste + 360) % 360 || leste - oeste, norte - sul) * 111_000; // em metros, aproximado
  return dentro && c.altura <= Math.max(tamanho * 4, 20_000);
}
const FERRAMENTAS: { tipo: Ferramenta; nome: string; dica: string }[] = [
  { tipo: 'ponto', nome: 'Marcador', dica: 'Clique no lugar que quer marcar.' },
  { tipo: 'caminho', nome: 'Caminho', dica: 'Clique para traçar o caminho.' },
  { tipo: 'poligono', nome: 'Polígono', dica: 'Clique para contornar a área.' },
  { tipo: 'medir', nome: 'Medir', dica: 'Clique em dois ou mais pontos.' },
];

export default function Globo({ config, inicial, caminho, bloqueados = [], aoSair, aoConfigurar }: { config: Config; inicial: Projeto; caminho: string; bloqueados?: string[]; aoSair(): void; aoConfigurar(): void }) {
  localNumeros = config.separador === 'ponto' ? 'en-US' : 'pt-BR';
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
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => void; ir?: () => void; mapa?: { id: string; area: [number, number, number, number] }; fixo?: boolean } | null>(null);
  // Recado das cópias, em lugar próprio para nunca tirar da tela um aviso com Desfazer.
  const [copiado, setCopiado] = useState<{ texto: string; copiar?: () => void; fixo?: boolean } | null>(null);
  const [menu, setMenu] = useState<PedidoDeMenu | null>(null);
  const [comandoPastas, setComandoPastas] = useState<ComandoPastas | null>(null);
  // Número do pedido de cópia mais novo: o resultado de um pedido antigo é descartado.
  const copia = useRef(0);
  useEffect(() => () => { copia.current++; }, []);
  const [vendo, setVendo] = useState<Lugar | null>(null);
  const [pasta, setPasta] = useState<Pasta | null>(null);
  const [ligacao, setLigacao] = useState<Ligacao | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  const [focoNoGlobo, setFocoNoGlobo] = useState(false);
  const [documentacao, setDocumentacao] = useState(false);
  const [lendo, setLendo] = useState<AbortController | null>(null);
  // Importação parada à espera do sistema de coordenadas; `repetir` lê os mesmos dados de novo.
  const [semSistema, setSemSistema] = useState<{ repetir(epsg: number): void } | null>(null);
  const [segredo, setSegredo] = useState<{ tipo: 'kml' | 'kmz'; ligacoes: Ligacao[] } | null>(null);
  // Mapas e ligações que não podem ser carregados nesta sessão. Continuam no projeto como estão.
  const [barrados] = useState<ReadonlySet<string>>(() => {
    // Pelo endereço, e não pelo que o texto aparenta: um nome público pode ter sido retido por apontar para a rede local.
    const nao = new Set(bloqueados);
    return new Set([...inicial.mapas, ...inicial.ligacoes].filter((x) => nao.has(x.url)).map((x) => x.id));
  });
  // Endereços com pedidos barrados pelo processo principal durante o uso: continuam ligados, mas com o aviso.
  const [naRede, setNaRede] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const receber = (urls: string[]) => setNaRede(new Set(urls));
    const parar = api.aoBarrar(receber);
    void api.barrados().then(receber);
    return parar;
  }, []);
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

  const [historico] = useState(() => new Historico());
  // Muda a cada desfazer ou refazer, para os campos que guardam o próprio texto serem refeitos.
  const [voltas, setVoltas] = useState(0);
  const aplicar = useCallback((p: Partial<Projeto>) => {
    atual.current = { ...atual.current, ...p };
    setProjeto(atual.current);
    agendar();
  }, [agendar]);
  /** `junta`: mudanças seguidas com a mesma marca contam como um passo só no desfazer. */
  const mudar = useCallback((p: Partial<Projeto>, junta?: string) => {
    const passo = historico.registrar(atual.current, p, junta);
    aplicar(p);
    return passo;
  }, [historico, aplicar]);
  /** "Desfazer" do aviso: se o passo dele ainda é o último, volta pelo histórico (e Ctrl+Y refaz); senão, mexe só naquele item. */
  const desfazerDoAviso = (passo: Passo | undefined, soDoItem: () => void) => () => {
    if (passo && historico.proximoDesfazer === passo) voltar(false);
    else { soDoItem(); setAviso(null); }
  };
  function voltar(refazer: boolean) {
    const passo = refazer ? historico.refazer() : historico.desfazer();
    if (!passo) return;
    aplicar(refazer ? passo.depois : passo.antes);
    setVoltas((n) => n + 1);
    // Troca o aviso que estiver na tela: o "Desfazer" dele agiria sobre algo que já mudou.
    setAviso({ texto: `${refazer ? 'Refeito' : 'Desfeito'}: ${passo.descricao}.` });
  }

  const usar = (f: Ferramenta | null) => { setFerramenta(f); setPontos([]); };
  function concluir(lista = pontos) {
    if (!ferramenta || ferramenta === 'medir') return;
    if (lista.length < MINIMO[ferramenta]) return;
    novoLugar(ferramenta, lista);
    usar(null);
  }
  /** Abre a ficha de um lugar novo, já com os pontos. */
  function novoLugar(tipo: TipoLugar, pontos: Posicao[]) {
    const nome = FERRAMENTAS.find((f) => f.tipo === tipo)!.nome;
    setEditando({ id: crypto.randomUUID(), tipo, nome: `${nome} ${atual.current.lugares.length + 1}`, descricao: '', cor: '#FF5230', visivel: true, pontos, pasta: null });
  }
  function marcar(p: Posicao) {
    if (ferramenta === 'ponto') { concluir([p]); return; }
    // O clique duplo chega como dois cliques no mesmo lugar: o segundo não vira ponto.
    setPontos((l) => { const u = l.at(-1); return u && u[0] === p[0] && u[1] === p[1] ? l : [...l, p]; });
  }

  // O globo é criado uma vez; por aqui ele sempre chama a versão mais recente das funções.
  const acoes = useRef({ marcar, concluir });
  useEffect(() => { acoes.current = { marcar, concluir }; });

  const guardarCamera = useCallback((camera: Projeto['camera']) => {
    // Ao abrir, o globo avisa que parou na posição já gravada: isso não é uma mudança.
    // Um globo com defeito pode devolver números sem sentido: vale a última câmera conhecida.
    if (!Object.values(camera).every(Number.isFinite) || mesmaVista(atual.current.camera, camera)) return;
    atual.current = { ...atual.current, camera };
    agendar();
  }, [agendar]);
  /** O globo só avisa que parou meio segundo depois, ou mais se o relevo ainda ajusta a câmera: ao sair, lê a posição na hora. */
  const gravarAoSair = useCallback(async () => {
    // Nada do globo pode impedir a gravação do que está pendente.
    try { if (globo.current) guardarCamera(globo.current.camera()); } catch (e) { console.warn('Câmera não lida ao gravar:', e); }
    await agora();
  }, [guardarCamera, agora]);

  useEffect(() => {
    const g = new GloboVivo(alvo.current!, inicial.camera, {
      vista: (altura, direcao, lat) => setVista({ altura, direcao, lat }), ponteiro: setPonto,
      falhaNoMapa: (id) => setFalhas((f) => (f.has(id) ? f : new Set(f).add(id))),
      camera: (camera) => {
        // Chegou à área do mapa por qualquer caminho: o aviso de que ele está fora da vista perde o sentido.
        setAviso((x) => (x?.mapa && naVista(x.mapa.area, camera) ? null : x));
        guardarCamera(camera);
      },
      desenho: (p) => acoes.current.marcar(p), fimDoDesenho: () => acoes.current.concluir(),
      lugar: (id) => {
        const meu = atual.current.lugares.find((l) => l.id === id);
        if (meu) setEditando(meu); else setVendo(visiveis.current.find((l) => l.id === id) ?? null);
      },
      menu: setMenu,
      desenhoFalhou: (situacao) => setAviso({ fixo: true, texto: situacao === 'recuperado'
        ? 'O desenho do globo falhou e foi refeito. Nada do seu projeto foi perdido.'
        : 'O globo teve um problema e pode não estar mostrando tudo. Nada do seu projeto foi perdido. Se faltar algo na tela, feche e abra o projeto de novo.' }),
    });
    globo.current = g;
    return () => { globo.current = null; g.destruir(); };
  }, [inicial, guardarCamera]);
  useEffect(() => { globo.current?.mapas(mapasNoGlobo); }, [mapasNoGlobo]);
  // O aviso sobre um mapa sai junto com ele.
  useEffect(() => { setAviso((x) => (x?.mapa && !projeto.mapas.some((m) => m.id === x.mapa!.id) ? null : x)); }, [projeto.mapas]);
  useEffect(() => { globo.current?.relevo(projeto.relevo); }, [projeto.relevo]);
  useEffect(() => { globo.current?.lugares(noGlobo, ocultos); }, [noGlobo, ocultos]);
  useEffect(() => { globo.current?.rascunho(ferramenta ? pontos : null, ferramenta === 'poligono'); }, [ferramenta, pontos]);
  useEffect(() => { globo.current?.fonte(ESCALAS[config.fonte]); }, [config.fonte]);
  useEffect(() => (menu ? globo.current?.aoMoverCamera(() => setMenu(null)) : undefined), [menu]);
  useEffect(() => api.aoFechar(gravarAoSair), [gravarAoSair]);
  useEffect(() => {
    if (!aviso || aviso.fixo) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);
  useEffect(() => {
    if (!copiado || copiado.fixo) return;
    const t = setTimeout(() => setCopiado(null), 8000);
    return () => clearTimeout(t);
  }, [copiado]);
  // Ctrl+Z e Ctrl+Y são fixos. Em um campo de texto, valem para o texto; com janela aberta, nada muda por baixo dela.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const letra = e.key.toLowerCase();
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || (letra !== 'z' && letra !== 'y')) return;
      if ((e.target as HTMLElement).closest('input:not([type=checkbox], [type=radio], [type=range]), textarea, [contenteditable]') || document.querySelector('dialog[open], .menu-globo')) return;
      e.preventDefault();
      const refazer = letra === 'y' || e.shiftKey;
      // Durante um desenho, desfazer tira o último ponto.
      if (ferramenta) { if (!refazer) setPontos(pontos.slice(0, -1)); return; }
      voltar(refazer);
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!ferramenta || (e.target as HTMLElement).closest('input, select, textarea, button, dialog')) return;
      if (e.key === 'Escape') usar(null);
      else if (e.key === 'Enter') acoes.current.concluir();
      else if (e.key === 'Backspace') setPontos((l) => l.slice(0, -1));
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [ferramenta]);

  async function sair() {
    try { await gravarAoSair(); } catch {
      if (!confirm('Não foi possível salvar as últimas mudanças. Sair mesmo assim?')) return;
    }
    await api.sair();
    aoSair();
  }
  useEffect(() => api.aoPedirAbertura(() => void sair()));
  // Antes de abrir outro projeto ou atualizar, o processo principal pergunta se pode descartar isto.
  const rascunho = !!editando || (!!ferramenta && ferramenta !== 'medir' && pontos.length > 0);
  useEffect(() => {
    void api.avisarRascunho(rascunho);
    return () => { if (rascunho) void api.avisarRascunho(false); };
  }, [rascunho]);
  async function foto() {
    try {
      const creditos = mapasNoGlobo.filter((m) => m.visivel && m.alfa > 0 && creditoDe(m)).map(creditoDe);
      if (projeto.relevo) creditos.push('Relevo: Terrain Tiles (Mapzen, AWS Open Data)');
      const salvo = await api.salvarArquivo(await globo.current!.imagem(creditos.join('  |  ')), projeto.nome, 'png');
      if (salvo) setAviso({ texto: 'Imagem salva.' });
    } catch (e) { setAviso({ texto: mensagem(e) }); }
  }

  const mudarMapa = (id: string, p: Partial<Mapa>, junta?: string) => mudar({ mapas: projeto.mapas.map((m) => (m.id === id ? { ...m, ...p } : m)) }, junta);
  const fimDoGesto = () => historico.fechar();
  const mover = (i: number, passo: number) => {
    const m = [...projeto.mapas];
    [m[i], m[i + passo]] = [m[i + passo], m[i]];
    mudar({ mapas: m });
  };
  function guardar(l: Lugar) {
    const lista = atual.current.lugares;
    const passo = mudar({ lugares: lista.some((x) => x.id === l.id) ? lista.map((x) => (x.id === l.id ? l : x)) : [...lista, l] });
    setEditando(null);
    return passo;
  }
  function remover(l: Lugar) {
    const i = atual.current.lugares.findIndex((x) => x.id === l.id);
    const passo = mudar({ lugares: atual.current.lugares.filter((x) => x.id !== l.id) });
    setEditando(null);
    setAviso({ texto: `“${nomeEmFrase(l.nome)}” foi removido.`, desfazer: desfazerDoAviso(passo, () => mudar({ lugares: atual.current.lugares.toSpliced(i, 0, l) })) });
  }
  const ir = (p: Posicao[]) => { void globo.current?.voarPara(p); };
  /** Um mapa que só cobre uma região pode ficar fora da vista, e pareceria não funcionar. */
  function adicionarMapa(m: Mapa, area?: [number, number, number, number] | null) {
    mudar({ mapas: [m, ...atual.current.mapas] });
    if (!area || !globo.current || naVista(area, globo.current.camera())) return;
    setAviso({ texto: `“${nomeEmFrase(m.nome)}” foi adicionado, mas fica fora do que você está vendo.`, fixo: true, mapa: { id: m.id, area },
      ir: () => { globo.current?.voarParaArea(area); setAviso(null); } });
  }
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
    const passo = mudar({ pastas: pastas.filter((x) => !ids.has(x.id)), lugares: lugares.filter((l) => !dentro(l)) });
    setPasta(null);
    setAviso({ texto: `A pasta “${nomeEmFrase(p.nome)}” foi removida.`, desfazer: desfazerDoAviso(passo, () => {
      const existe = new Set(atual.current.pastas.map((x) => x.id));
      mudar({ pastas: [...atual.current.pastas, ...saemP.map((x) => (x.id === p.id && x.pai && !existe.has(x.pai) ? { ...x, pai: null } : x))], lugares: [...atual.current.lugares, ...saemL] });
    }) });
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
    const passo = mudar({ ligacoes: atual.current.ligacoes.filter((x) => x.id !== l.id) });
    setLigacao(null);
    setAviso({ texto: `“${nomeEmFrase(l.nome)}” foi removido.`, desfazer: desfazerDoAviso(passo, () => guardarLigacao(l)) });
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
      const passo = mudar({ pastas: [...atual.current.pastas, ...novas], lugares: [...atual.current.lugares, ...c.lugares.map((l) => ({ ...l, pasta: l.pasta ?? raiz.id }))] });
      ir(c.lugares.flatMap((l) => l.pontos));
      setAviso({
        texto: `${plural(c.lugares.length)} em “${nomeEmFrase(raiz.nome)}”.${c.avisos.length ? ` Não mostrado: ${c.avisos.join('; ')}.` : ''}`, fixo: c.avisos.length > 0,
        desfazer: desfazerDoAviso(passo, () => {
          // Só sai o que veio nesta importação; o que a pessoa moveu para dentro dela sobe para o primeiro nível.
          const pastas = new Set(novas.map((p) => p.id)), lugares = new Set(c.lugares.map((l) => l.id));
          mudar({
            pastas: atual.current.pastas.filter((p) => !pastas.has(p.id)).map((p) => (p.pai && pastas.has(p.pai) ? { ...p, pai: null } : p)),
            lugares: atual.current.lugares.filter((l) => !lugares.has(l.id)).map((l) => (l.pasta && pastas.has(l.pasta) ? { ...l, pasta: null } : l)),
          });
        }),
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
  /** Volta ao local inicial do projeto, de cima e com o norte para cima. É câmera: não entra no desfazer. */
  const visaoPadrao = () => globo.current?.irPara({ ...(atual.current.inicio ?? LOCAIS.brasil!.camera), direcao: 0, inclinacao: -90 });
  const inclinar = () => { const c = globo.current?.camera(); if (c) globo.current!.olhar(c.direcao, c.inclinacao < -80 ? -40 : -89.9); };
  /** Marca ou desmarca tudo de uma vez: lugares, pastas e dados ligados (os bloqueados ficam como estão). */
  function marcarTodos(sim: boolean) {
    const { lugares, pastas, ligacoes } = atual.current;
    const vaiMudar = (x: { id: string; visivel: boolean }) => x.visivel !== sim && !barrados.has(x.id);
    const mudam = new Set<{ id: string; visivel: boolean }>([...lugares, ...pastas, ...ligacoes].filter(vaiMudar));
    if (!mudam.size) return;
    const ids = (l: { id: string; visivel: boolean }[]) => new Set(l.filter((x) => mudam.has(x)).map((x) => x.id));
    const trocados = { lugares: ids(lugares), pastas: ids(pastas), ligacoes: ids(ligacoes) };
    // Só o que mudou é trocado, e o resto do que a pessoa fizer depois continua ao desfazer.
    const por = (valor: boolean) => {
      const em = <T extends { id: string; visivel: boolean }>(l: T[], quais: Set<string>) => l.map((x) => (quais.has(x.id) ? { ...x, visivel: valor } : x));
      return mudar({ lugares: em(atual.current.lugares, trocados.lugares), pastas: em(atual.current.pastas, trocados.pastas), ligacoes: em(atual.current.ligacoes, trocados.ligacoes) });
    };
    const passo = por(sim);
    setAviso({ texto: sim ? 'Todos os lugares foram marcados.' : 'Todos os lugares foram desmarcados.', desfazer: desfazerDoAviso(passo, () => por(!sim)) });
  }
  function abrirPastas(abrir: boolean) {
    setPainel(true);
    setComandoPastas({ abrir });
  }
  function buscarLugar() {
    setPainel(true);
    requestAnimationFrame(() => {
      const campo = document.querySelector<HTMLInputElement>('.busca input');
      const secao = campo?.closest('details');
      if (secao) secao.open = true;
      campo?.focus();
      campo?.select();
    });
  }
  const tudo = [...projeto.lugares, ...projeto.pastas, ...projeto.ligacoes.filter((l) => !barrados.has(l.id))];
  const marcados = tudo.filter((x) => x.visivel).length;
  const todosMarcados = tudo.length > 0 && marcados === tudo.length;
  // Itens que um dado ligado manda ocultar não são da pessoa: marcar todos não os mostra, e a caixa diz que falta algo.
  const ocultosPelaFonte = (id: string) => { const c = estados[id]?.conteudo; return !!c && [...c.pastas, ...c.lugares].some((x) => !x.visivel); };
  const faltaPelaFonte = projeto.ligacoes.some((l) => l.visivel && !barrados.has(l.id) && ocultosPelaFonte(l.id));
  const temPastas = projeto.pastas.length > 0 || Object.values(estados).some((e) => !!e?.conteudo?.pastas.length);

  /** `avisar` monta o recado mostrado depois de copiar; `falhou` é o que aparece junto do botão Copiar. */
  async function copiarTexto(texto: string, avisar: (t: string) => string, falhou = texto, pedido = ++copia.current) {
    const copiou = await copiar(texto);
    if (pedido !== copia.current) return;
    if (copiou) setCopiado({ texto: avisar(texto) });
    // A busca do endereço pode demorar mais do que o sistema aceita para copiar sozinho: um clique resolve.
    else setCopiado({ texto: falhou, fixo: true, copiar: () => void copiarTexto(texto, avisar, falhou) });
  }
  const copiarCoordenadas = (lat: number, lon: number, formato: CopiaCoordenadas) =>
    void copiarTexto(coordenadasParaCopiar(lat, lon, formato, projeto.coordenadas), (t) => `Coordenadas copiadas: ${t}`);
  async function copiarEndereco(lat: number, lon: number) {
    const meu = ++copia.current;
    setCopiado({ texto: 'Procurando o endereço…', fixo: true });
    try {
      const endereco = await enderecoDe(lat, lon, config.copiarEndereco);
      const credito = '© colaboradores do OpenStreetMap';
      if (meu === copia.current) await copiarTexto(endereco, (t) => `Endereço aproximado copiado: ${t} (${credito})`, `Endereço aproximado: ${endereco} (${credito})`, meu);
    } catch (e) { if (meu === copia.current) setCopiado({ texto: mensagem(e), fixo: true }); }
  }
  /** Fechar o recado também desiste da busca em andamento. */
  const fecharCopiado = () => { copia.current++; setCopiado(null); };
  function itensDoMenu({ lat, lon, lugar }: PedidoDeMenu): ItemGlobo[] {
    const meu = projeto.lugares.find((l) => l.id === lugar); // lugar de dados ligados é só leitura
    const sobre: ItemGlobo[] = meu ? ['-',
      { nome: 'Editar', acao: () => setEditando(meu) },
      { nome: 'Ocultar', acao: () => {
        const passo = guardar({ ...meu, visivel: false });
        setAviso({ texto: `“${nomeEmFrase(meu.nome)}” foi ocultado.`, desfazer: desfazerDoAviso(passo, () => mudar({ lugares: atual.current.lugares.map((l) => (l.id === meu.id ? { ...l, visivel: true } : l)) })) });
      } },
      { nome: 'Remover', acao: () => remover(meu) }] : [];
    return [
      { nome: 'Criar marcador aqui', acao: () => { usar(null); novoLugar('ponto', [[lon, lat]]); } },
      { nome: 'Copiar coordenadas', acao: () => copiarCoordenadas(lat, lon, config.copiarCoordenadas) },
      { nome: 'Copiar em outro formato…', sub: FORMATOS_COPIA.map(([id, nome]) => ({ id, nome, detalhe: coordenadasParaCopiar(lat, lon, id, projeto.coordenadas), acao: () => copiarCoordenadas(lat, lon, id) })) },
      { nome: 'Copiar endereço', acao: () => void copiarEndereco(lat, lon) },
      { nome: 'Medir a partir daqui', acao: () => { usar('medir'); setPontos([[lon, lat]]); } },
      { nome: 'Centralizar aqui', acao: () => globo.current?.centralizar(lat, lon) },
      ...sobre];
  }
  const fecharMenu = (devolverFoco: boolean) => {
    const antes = menu?.antes;
    if (devolverFoco) {
      if (antes instanceof HTMLElement && antes.isConnected && antes !== document.body) antes.focus({ preventScroll: true });
      else (document.activeElement as HTMLElement | null)?.blur();
    }
    setMenu(null);
  };

  /** Com o foco no globo: setas movem, Shift com as setas gira e inclina, + e - aproximam, Shift+F10 abre o menu. */
  function teclaNoGlobo(e: React.KeyboardEvent) {
    const g = globo.current;
    if (!g || e.ctrlKey || e.altKey || e.metaKey) return;
    const seta = ({ ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (seta) { if (e.shiftKey) g.girar(seta[1] * 10, seta[0] * 10); else g.andar(...seta); }
    else if (e.key === '+' || e.key === '=' || e.key === 'PageUp') g.zoom(0.7);
    else if (e.key === '-' || e.key === '_' || e.key === 'PageDown') g.zoom(1.4);
    else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') g.menuNoCentro(alvo.current);
    else return;
    e.preventDefault();
    setFocoNoGlobo(true);
  }

  const salvarAgora = () => void agora().catch(() => {});
  const alternar = (f: Ferramenta) => usar(ferramenta === f ? null : f);
  useAtalhos(config.atalhos, {
    salvar: salvarAgora, marcador: () => alternar('ponto'), caminho: () => alternar('caminho'), poligono: () => alternar('poligono'), medir: () => alternar('medir'),
    documentacao: () => setDocumentacao(true), buscar: buscarLugar, adicionarDados: () => setAdicionando(true), painel: () => setPainel((p) => !p), norte, inclinar,
    aproximar: () => globo.current?.zoom(0.5), afastar: () => globo.current?.zoom(2), configuracoes: aoConfigurar,
    marcarTodos: () => marcarTodos(true), desmarcarTodos: () => marcarTodos(false), abrirPastas: () => abrirPastas(true), fecharPastas: () => abrirPastas(false),
  });
  const tecla = (id: IdAtalho) => atalhoDe(config.atalhos, id);
  const site = (caminho: string) => () => { window.open(`https://github.com/Bieelogrom/GloboLivre${caminho}`); };
  const menus: GrupoMenu[] = [
    { nome: 'Arquivo', itens: [
      { nome: 'Salvar agora', atalho: tecla('salvar'), acao: salvarAgora }, { nome: 'Exportar imagem…', acao: () => void foto() }, '-',
      { nome: 'Abrir arquivo de dados…', acao: () => void importarDoComputador() }, { nome: 'Exportar lugares em KML…', acao: () => pedirExportacao('kml') }, { nome: 'Exportar lugares em KMZ…', acao: () => pedirExportacao('kmz') }, '-',
      { nome: 'Voltar aos projetos', acao: () => void sair() }] },
    { nome: 'Editar', itens: [
      { nome: ferramenta ? (pontos.length ? 'Desfazer: último ponto' : 'Desfazer') : historico.proximoDesfazer ? `Desfazer: ${historico.proximoDesfazer.descricao}` : 'Desfazer', atalho: 'Ctrl+Z', desativado: ferramenta ? !pontos.length : !historico.proximoDesfazer, acao: () => (ferramenta ? setPontos(pontos.slice(0, -1)) : voltar(false)) },
      { nome: !ferramenta && historico.proximoRefazer ? `Refazer: ${historico.proximoRefazer.descricao}` : 'Refazer', atalho: 'Ctrl+Y', desativado: !!ferramenta || !historico.proximoRefazer, acao: () => voltar(true) }] },
    { nome: 'Adicionar', itens: [
      { nome: 'Novo marcador', atalho: tecla('marcador'), acao: () => usar('ponto') }, { nome: 'Novo caminho', atalho: tecla('caminho'), acao: () => usar('caminho') }, { nome: 'Novo polígono', atalho: tecla('poligono'), acao: () => usar('poligono') }, '-',
      { nome: 'Dados de arquivo ou endereço…', atalho: tecla('adicionarDados'), acao: () => setAdicionando(true) }, { nome: 'Pasta de lugares…', acao: novaPasta },
      { nome: 'Mapa da web…', acao: () => adicionar.current?.showModal() }] },
    { nome: 'Ver', itens: [
      { nome: 'Painel lateral', atalho: tecla('painel'), marcado: painel, acao: () => setPainel(!painel) }, { nome: 'Relevo', marcado: projeto.relevo, acao: () => mudar({ relevo: !projeto.relevo }) }, '-',
      { nome: 'Visão padrão', acao: visaoPadrao },
      { nome: 'Norte para cima', atalho: tecla('norte'), acao: norte }, { nome: 'Inclinar ou ver de cima', atalho: tecla('inclinar'), acao: inclinar },
      { nome: 'Aproximar', atalho: tecla('aproximar'), acao: () => globo.current?.zoom(0.5) }, { nome: 'Afastar', atalho: tecla('afastar'), acao: () => globo.current?.zoom(2) }, '-',
      { nome: 'Marcar todos os lugares', atalho: tecla('marcarTodos'), acao: () => marcarTodos(true) }, { nome: 'Desmarcar todos os lugares', atalho: tecla('desmarcarTodos'), acao: () => marcarTodos(false) },
      { nome: 'Abrir todas as pastas', atalho: tecla('abrirPastas'), acao: () => abrirPastas(true) }, { nome: 'Fechar todas as pastas', atalho: tecla('fecharPastas'), acao: () => abrirPastas(false) }] },
    { nome: 'Ferramentas', itens: [
      { nome: 'Medir distância e área', atalho: tecla('medir'), acao: () => usar('medir') }, { nome: 'Buscar lugar', atalho: tecla('buscar'), acao: buscarLugar }, '-',
      { nome: 'Configurações do projeto…', acao: () => configuracoes.current?.showModal() }, { nome: 'Configurações do programa…', atalho: tecla('configuracoes'), acao: aoConfigurar }] },
    { nome: 'Ajuda', itens: [
      { nome: 'Documentação', atalho: tecla('documentacao'), devolveFoco: true, acao: () => setDocumentacao(true) }, '-',
      { nome: 'Mapas de satélite para importar', acao: site('/blob/main/docs/mapas.md') }, { nome: 'Página do projeto', acao: site('') }, { nome: 'Relatar um problema', acao: () => { window.open(RELATAR); } }] },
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
        {tudo.length > 0 && <div className={projeto.pastas.length ? 'linha todos recuo' : 'linha todos'}>
          <label className="marcar" title={faltaPelaFonte ? 'Há itens ocultos pela fonte ligada' : undefined}>
            <input type="checkbox" name="todos" checked={todosMarcados && !faltaPelaFonte} aria-label={faltaPelaFonte ? 'Marcar todos os lugares (há itens ocultos pela fonte ligada)' : 'Marcar todos os lugares'}
              ref={(e) => { if (e) e.indeterminate = marcados > 0 && (!todosMarcados || faltaPelaFonte); }} onChange={() => marcarTodos(!todosMarcados)} />
            Todos
          </label>
          {temPastas && <>
            <button className="icone direita" aria-label="Abrir todas as pastas" title="Abrir todas as pastas" onClick={() => abrirPastas(true)}><Icone nome="abrirPastas" /></button>
            <button className="icone" aria-label="Fechar todas as pastas" title="Fechar todas as pastas" onClick={() => abrirPastas(false)}><Icone nome="fecharPastas" /></button>
          </>}
        </div>}
        <Arvore comando={comandoPastas} pastas={projeto.pastas} lugares={projeto.lugares} acoes={{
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
                <button className="ir" title={semSegredo(l.url)} onClick={() => ir(e?.conteudo?.lugares.flatMap((x) => x.pontos) ?? [])}><Icone nome="dados" /><span>{nomeEmFrase(l.nome)}</span></button>
                <button className="icone" disabled={barrada || e?.carregando} aria-label={`Atualizar ${l.nome}`} title="Atualizar" onClick={() => void atualizar(l)}><Icone nome="atualizar" /></button>
                <button className="icone" aria-label={`Editar ${l.nome}`} title="Editar" onClick={() => setLigacao(l)}><Icone nome="editar" /></button>
              </div>
              {(barrada || naRede.has(l.url)) && <p className="nota">Bloqueado: rede local</p>}
              <p className={e?.erro ? 'erro' : 'nota'} role="status">{e?.carregando ? 'Baixando…' : e?.erro || (e?.conteudo ? `${plural(e.conteudo.lugares.length)}, às ${new Date(e.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '')}</p>
              {ocultosPelaFonte(l.id) && <p className="nota">Há itens ocultos pela própria fonte.</p>}
              {!!e?.conteudo?.avisos.length && <p className="nota">Não mostrado: {e.conteudo.avisos.join('; ')}.</p>}
              {l.visivel && e?.conteudo && <Arvore comando={comandoPastas} pastas={e.conteudo.pastas} lugares={e.conteudo.lugares} acoes={{ ir, abrirLugar: setVendo }} />}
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
                <span>{nomeEmFrase(m.nome)}</span>
              </label>
              <div className="acoes">
                <input type="range" min="0" max="1" step="0.05" value={m.alfa} disabled={barrados.has(m.id)} aria-label={`Opacidade de ${m.nome}`} title="Opacidade"
                  onChange={(e) => mudarMapa(m.id, { alfa: Number(e.target.value) }, `alfa:${m.id}`)} onPointerUp={fimDoGesto} onKeyUp={fimDoGesto} onBlur={fimDoGesto} />
                <button disabled={i === 0} aria-label={`Subir ${m.nome}`} title="Subir" onClick={() => mover(i, -1)}>↑</button>
                <button disabled={i === projeto.mapas.length - 1} aria-label={`Descer ${m.nome}`} title="Descer" onClick={() => mover(i, 1)}>↓</button>
                <button aria-label={`Remover ${m.nome}`} title="Remover" onClick={() => mudar({ mapas: projeto.mapas.filter((x) => x.id !== m.id) })}>×</button>
              </div>
              {(barrados.has(m.id) || naRede.has(m.url)) && <p className="nota">Bloqueado: rede local</p>}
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
          <button className="direita" aria-label="Configurações do projeto" title="Configurações do projeto" onClick={() => configuracoes.current?.showModal()}><Icone nome="ajustes" />Projeto</button>
          <button aria-label="Configurações do programa" title={`Configurações do programa (${tecla('configuracoes')})`} onClick={aoConfigurar}><Icone nome="configurarPrograma" />Programa</button>
        </div>
        <div className="vista">
        <div className="cena" ref={alvo} tabIndex={0} role="application" aria-label="Globo. Setas movem; Shift com setas gira e inclina; mais e menos aproximam e afastam; Shift+F10 abre o menu."
          onKeyDown={teclaNoGlobo} onPointerDown={() => { alvo.current?.focus({ preventScroll: true }); setFocoNoGlobo(false); }}
          onFocus={() => setFocoNoGlobo(!!alvo.current?.matches(':focus-visible'))} onBlur={() => setFocoNoGlobo(false)} />
        {/* Por cima do desenho do globo, que cobriria o contorno da própria área. */}
        {focoNoGlobo && <div className="foco-do-globo" aria-hidden="true" style={{ position: 'absolute', inset: 0, border: '3px solid var(--sol)', pointerEvents: 'none' }} />}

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
        <div className="avisos">
          {copiado && <div className="aviso aviso-copia" role="status">{copiado.texto}{copiado.copiar && <button onClick={copiado.copiar}>Copiar</button>}{copiado.fixo && <button onClick={fecharCopiado}>Fechar</button>}</div>}
          {aviso && <div className="aviso" role="status">{aviso.texto}{aviso.desfazer && <button onClick={aviso.desfazer}>Desfazer</button>}{aviso.ir && <button onClick={aviso.ir}>Ir até o mapa</button>}{aviso.fixo && <button onClick={() => setAviso(null)}>Fechar</button>}</div>}
          {lendo && <div className="aviso" role="status">Lendo os dados…<button onClick={() => { lendo.abort(); setLendo(null); }}>Cancelar</button></div>}
        </div>

        <nav className="controles" aria-label="Navegação">
          <button aria-label="Apontar para o norte" title="Apontar para o norte" onClick={norte}>
            <span className="agulha" style={{ transform: `rotate(${-vista.direcao}deg)` }}>▲<small>N</small></span>
          </button>
          <button aria-label="Inclinar" title="Ver inclinado ou de cima" onClick={inclinar}>3D</button>
          <button aria-label="Aproximar" title="Aproximar" onClick={() => globo.current?.zoom(0.5)}>+</button>
          <button aria-label="Afastar" title="Afastar" onClick={() => globo.current?.zoom(2)}>−</button>
          <button aria-label="Visão padrão" title="Visão padrão: voltar ao local inicial do projeto" onClick={visaoPadrao}><Icone nome="visaoPadrao" /></button>
        </nav>
        </div>
      </div>

      <footer>
        <span className="coordenadas">{ponto ? formatarCoordenadas(ponto.lat, ponto.lon, projeto.coordenadas) : 'Passe o mouse sobre o globo'}</span>
        {ponto?.elevacao != null && <span>Elevação: {formatarAltura(ponto.elevacao, projeto.unidades)}</span>}
        {semMaisDetalhe(mapasNoGlobo, vista.altura - (ponto?.elevacao ?? 0), vista.lat) && <span className="limite" role="status">Este mapa não tem mais detalhe. Afaste ou adicione outro mapa.</span>}
        <span className="direita">Altitude da câmera: {formatarAltura(vista.altura, projeto.unidades)}</span>
      </footer>

      {menu && <MenuGlobo key={`${menu.x} ${menu.y} ${menu.lat}`} x={menu.x} y={menu.y} titulo={nomeEmFrase(noGlobo.find((l) => l.id === menu.lugar)?.nome ?? '')}
        itens={itensDoMenu(menu)} aoFechar={fecharMenu} />}

      <dialog ref={configuracoes} aria-label="Configurações do projeto">
        <form method="dialog" key={voltas} onBlur={fimDoGesto}>
          <h2>Configurações do projeto</h2>
          <label>Nome
            <input defaultValue={projeto.nome} maxLength={120} onChange={(e) => { if (e.target.value.trim()) mudar({ nome: e.target.value }, 'nome'); }} />
          </label>
          <Opcoes valores={projeto} mudar={mudar} />
          <div className="acoes"><button className="principal">Concluir</button></div>
        </form>
      </dialog>
      <AdicionarMapa ref={adicionar} mapas={projeto.mapas} aoAdicionar={adicionarMapa} />
      {editando && <EditarLugar key={editando.id} lugar={editando} projeto={projeto} novo={!projeto.lugares.some((l) => l.id === editando.id)}
        aoGuardar={guardar} aoRemover={remover} aoCancelar={() => setEditando(null)} />}
      {vendo && <EditarLugar key={vendo.id} lugar={vendo} projeto={projeto} leitura novo={false} aoGuardar={() => {}} aoRemover={() => {}} aoCancelar={() => setVendo(null)} />}
      {pasta && <EditarPasta key={pasta.id} pasta={pasta} nova={!projeto.pastas.some((p) => p.id === pasta.id)} aoGuardar={guardarPasta} aoRemover={() => removerPasta(pasta)} aoFechar={() => setPasta(null)} />}
      {ligacao && <EditarLigacao key={ligacao.id} ligacao={ligacao} aoGuardar={guardarLigacao} aoRemover={() => removerLigacao(ligacao)} aoFechar={() => setLigacao(null)} />}
      {segredo && <ExportarComSegredo ligacoes={segredo.ligacoes} aoFechar={() => setSegredo(null)}
        aoExportar={(comSegredo) => { setSegredo(null); void exportar(segredo.tipo, comSegredo); }} />}
      {semSistema && <EscolherSistema aoConfirmar={(epsg) => { setSemSistema(null); semSistema.repetir(epsg); }} aoFechar={() => setSemSistema(null)} />}
      {documentacao && <Documentacao aoFechar={() => setDocumentacao(false)} />}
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
  const emTexto = (metros: number) => (metros / fator).toLocaleString(localNumeros, { maximumFractionDigits: 2, useGrouping: false });
  const [altura, setAltura] = useState(lugar.altura ? emTexto(lugar.altura) : '');
  const [erroAltura, setErroAltura] = useState('');
  const m = medir(l.pontos, l.tipo === 'poligono');
  function guardarLugar(e: FormEvent) {
    e.preventDefault();
    const novoLugar = { ...l, nome: l.nome.trim() || lugar.nome };
    // Sem mexer no campo, o valor em metros fica como está, sem arredondar na ida e volta da unidade.
    if (l.tipo === 'poligono' && altura !== (lugar.altura ? emTexto(lugar.altura) : '')) {
      const lida = lerAltura(altura, projeto.unidades);
      if ('erro' in lida) { setErroAltura(lida.erro); return; }
      if (lida.metros) novoLugar.altura = lida.metros; else delete novoLugar.altura;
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
        {l.tipo === 'ponto' && <fieldset className="icones" aria-describedby="nome-icone"><legend>Ícone</legend>
          <div>{ICONES_MARCADOR.map((i) => <label key={i.id} title={i.nome}>
            <input type="radio" name="icone" value={i.id} aria-label={i.nome} checked={(l.icone ?? 'padrao') === i.id}
              onChange={() => setL(({ icone: _, ...resto }) => (i.id === 'padrao' ? resto : { ...resto, icone: i.id }))} />
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={i.caminho} /></svg>
          </label>)}</div>
          <p className="nota" id="nome-icone">Escolhido: {ICONES_MARCADOR.find((i) => i.id === (l.icone ?? 'padrao'))!.nome}</p>
        </fieldset>}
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
