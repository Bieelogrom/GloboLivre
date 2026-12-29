import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, session, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXTENSAO, lerProjeto, type Aberto } from '../src/comum/projeto';
import type { Atualizacao, Tema } from '../src/comum/config';
import { enderecosLocais } from '../src/comum/enderecos';
import { MAX_CAPACIDADES, PROCURA_CANCELADA } from '../src/comum/catalogo';
import { Catalogo, consultarPelaRede, DoCatalogo } from './catalogo';
import { Favoritos } from './favoritos';
import { carregarProjeto, Configuracao, esperarGravacoes, gravarProjeto, Recentes } from './arquivos';
import { Confianca } from './confianca';
import { lerIrmaos } from './irmaos';
import { ORIGEM, origemPermitida } from './origem';
import { Porteiro, Resolvedor } from './porteiro';
import { aplicar, verificar } from './atualizacao';
import { Agendada, ArquivoAlterado, baixarInstalador, consultar, PUBLICACOES, semEspaco, umaPorVez, type Buscar } from './publicacao';
import { ehDeRede, OPCOES_PROIBIDAS } from './protecoes';
import { baixar, MAX_DADOS } from './rede';

const raiz = app.getAppPath();
const FILTROS = [{ name: 'Projeto do GloboLivre', extensions: [EXTENSAO] }];

// O programa instalado não aceita opções que o abrem a controle de fora ou desligam proteções. A versão pelo
// código aceita (os testes usam). "paraTestes" só existe no pacote de teste, gerado à parte (criar.mjs).
const paraTestes = (require(path.join(raiz, 'package.json')) as { paraTestes?: boolean }).paraTestes === true;
if (app.isPackaged && !paraTestes && OPCOES_PROIBIDAS.some((o) => app.commandLine.hasSwitch(o))) process.exit(1);

// Os servidores de mapas pedem que o programa se identifique.
app.userAgentFallback = app.commandLine.getSwitchValue('user-agent') || `GloboLivre/${app.getVersion()}`;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let janela: BrowserWindow | null = null;
let caminhoAtual: string | null = null;
let recentes: Recentes;
let config: Configuracao;
let favoritos: Favoritos;
let confianca: Confianca;
/** Endereços locais do projeto aberto que a pessoa ainda não permitiu: sem resposta ou recusados. */
let retidos = new Set<string>();
/** Projeto pedido por dois cliques, esperando a tela ficar livre para abrir. */
let pendente: { caminho: string; confirmado: boolean } | null = null;
/** A tela tem uma ficha de lugar ou um desenho ainda não guardado. */
let temRascunho = false;
/** O instalador baixado, à espera de a janela fechar; e quem espera saber no que deu. */
const agendada = new Agendada();
let aoTerminar: ((erro?: string) => void) | null = null;

async function confirmar(message: string, detail: string, continuar: string): Promise<boolean> {
  const r = await dialog.showMessageBox(janela!, { type: 'warning', message, detail, buttons: ['Cancelar', continuar], defaultId: 0, cancelId: 0 });
  return r.response === 1;
}
const podeDescartar = async (acao: string) => !temRascunho
  || confirmar(`${acao} descarta o que você está editando.`, 'A ficha do lugar ou o desenho que está aberto ainda não foi guardado.', 'Descartar e continuar');
const podeAbrirDaRede = async (caminho: string) => !ehDeRede(caminho)
  || confirmar('Este projeto está em um servidor de rede.', `${caminho}\n\nAo abrir, o Windows se conecta a esse servidor e pode informar a ele o seu nome de usuário. Abra só se você conhece o servidor.`, 'Abrir');

const porteiro = new Porteiro(
  new Resolvedor(async (nome) => (await session.defaultSession.resolveHost(nome.replace(/^\[|\]$/g, ''))).endpoints.map((e) => e.address)),
  {
    lembrado: async (caminho, servidor) => (await confianca.pendentes(caminho, [`acesso:${servidor}`])).length === 0,
    lembrar: (caminho, servidor) => confianca.permitir(caminho, [`acesso:${servidor}`]),
    temProxy: async (url) => (await session.defaultSession.resolveProxy(url)).split(';').some((p) => !/^\s*(DIRECT)?\s*$/i.test(p)),
    avisar: (barradas) => janela?.webContents.send('barrados', barradas),
    perguntar: async (destino, veioDe, pedido) => {
      if (!janela) return false;
      const r = await dialog.showMessageBox(janela, {
        type: 'warning', message: `${pedido === 'imagens' ? 'Um mapa' : 'Este projeto'} quer acessar um aparelho da sua rede local.`,
        detail: `${pedido === 'imagens' ? 'Um mapa pediu imagens' : 'Os dados ligados deste projeto pediram informações'} a um aparelho da sua rede local (${destino})${veioDe === null ? '' : `, a mando do servidor ${veioDe}`}.\n\n`
          + 'Se você não conhece esse aparelho, bloqueie. Se permitir, o programa não pergunta de novo neste projeto.',
        buttons: ['Bloquear', 'Permitir'], defaultId: 0, cancelId: 0,
      });
      return r.response === 1;
    },
  },
);

const catalogo = new Catalogo(
  consultarPelaRede((url, opcoes) => net.fetch(url, opcoes)),
  async (url) => (await porteiro.locaisPorNome([url], [])).length > 0,
);
const doCatalogo = new DoCatalogo();
let capacidades: AbortController | null = null;

/** Lista de camadas de um WMS do catálogo: um download por vez, o novo cancela o anterior, e com limite menor. */
function limitesDoCatalogo() {
  capacidades?.abort(PROCURA_CANCELADA);
  capacidades = new AbortController();
  return {
    cancelar: capacidades.signal, maximo: MAX_CAPACIDADES,
    excesso: `A lista de camadas deste serviço passa de ${MAX_CAPACIDADES / 1024 / 1024} MB, grande demais para abrir pelo catálogo. Se você tiver o endereço do serviço, use Colar um endereço.`,
  };
}

/** Todos os endereços de mapas e dados ligados do projeto. */
const enderecos = (p: Aberto['projeto']) => [...p.mapas, ...p.ligacoes].map((x) => x.url);

/** Os pedidos do processo principal ficam de fora: `baixar` tem a própria conferência (rede.ts). */
function vigiarPedidos() {
  const filtro = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
  const pedidos = session.defaultSession.webRequest;
  pedidos.onBeforeRequest(filtro, (d, continuar) => {
    if (d.webContentsId === undefined) { continuar({}); return; }
    porteiro.conferir(d.id, d.url).then((pode) => continuar({ cancel: !pode }), () => continuar({ cancel: true }));
  });
  pedidos.onCompleted(filtro, (d) => porteiro.terminou(d.id));
  pedidos.onErrorOccurred(filtro, (d) => porteiro.terminou(d.id));
}

const TEMAS = { sistema: 'system', claro: 'light', escuro: 'dark' } as const satisfies Record<Tema, string>;
const aplicarTema = () => { nativeTheme.themeSource = TEMAS[config.atual.tema]; };

/** Abre o preparador à parte: ele espera esta janela fechar, instala o que mudou e abre a versão nova. */
function reabrirAtualizado() {
  const espera = `--espera=${process.pid}`;
  const [programa, args] = process.platform === 'win32'
    ? ['cmd.exe', ['/c', 'start', '', 'GloboLivre.cmd', espera]] : ['node', ['ferramentas/abrir.mjs', espera]];
  spawn(programa, args, { cwd: raiz, detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

// A versão instalada não tem Git: ela se atualiza pelas publicações do projeto (publicacao.ts).
const buscar: Buscar = (url, o) => net.fetch(url, { ...o, credentials: 'omit', cache: 'no-store' });
const pastaDeAtualizacao = () => path.join(app.getPath('userData'), 'atualizacao');

async function verificarPublicacao(): Promise<Atualizacao> {
  const p = await consultar(buscar, PUBLICACOES, app.getVersion());
  return {
    situacao: p.nova ? 'disponivel' : 'em-dia', versao: app.getVersion(), novidades: p.novidades,
    impedimento: p.nova && !p.instalador ? `A versão ${p.nova} saiu sem um instalador que possa ser conferido. Baixe pela página do projeto.` : null,
  };
}

const instalarPublicacao = umaPorVez(async () => {
  const { instalador } = await consultar(buscar, PUBLICACOES, app.getVersion());
  if (!instalador) throw new Error('Não há atualização para baixar.');
  const falta = await semEspaco([app.getPath('temp'), app.getPath('userData'), path.dirname(process.execPath)]);
  if (falta) throw new Error(falta);
  await rm(pastaDeAtualizacao(), { recursive: true, force: true });
  await mkdir(pastaDeAtualizacao(), { recursive: true });
  const exe = path.join(pastaDeAtualizacao(), instalador.nome);
  try { await baixarInstalador(buscar, instalador, exe); }
  catch (e) { await rm(exe, { force: true }); throw e; }
  // O instalador só começa depois que o projeto foi salvo: quem o executa é o fechamento da janela.
  agendada.agendar(exe, instalador);
  const erro = await new Promise<string | undefined>((r) => { aoTerminar = r; janela?.close(); });
  if (erro) throw new Error(erro);
});

/** O arquivo .globolivre que veio na linha de comando (dois cliques). */
function arquivoPedido(argv: string[], pasta: string): string | null {
  const a = argv.slice(1).find((x) => !x.startsWith('-') && x.toLowerCase().endsWith(`.${EXTENSAO}`));
  return a ? path.resolve(pasta, a) : null;
}

async function lerArquivo(caminho: string) {
  if (!existsSync(caminho)) throw new Error('O arquivo não foi encontrado. Ele pode ter sido movido ou apagado.');
  return carregarProjeto(caminho);
}

const avisarFalhaAoAbrir = (e: unknown) => dialog.showMessageBox(janela!, {
  type: 'error', message: 'Não foi possível abrir o projeto.', detail: e instanceof Error ? e.message : String(e),
});

let decidindo = false;
/** Com o programa já aberto: confirma e confere o arquivo antes de mexer no que está na tela. */
async function pedirAbertura(caminho: string) {
  if (caminho === caminhoAtual || decidindo) return;
  decidindo = true;
  try {
    if (!(await podeAbrirDaRede(caminho))) return;
    try { await lerArquivo(caminho); } catch (e) { await avisarFalhaAoAbrir(e); return; }
    if (!(await podeDescartar('Abrir outro projeto'))) return;
    pendente = { caminho, confirmado: true };
    janela?.webContents.send('pedidoAbrir');
  } finally { decidindo = false; }
}

function arquivoLocal(url: string): string | null {
  const p = decodeURIComponent(new URL(url).pathname);
  const [base, rel] = p.startsWith('/cesium/')
    ? [path.join(raiz, app.isPackaged ? 'cesium' : 'node_modules/cesium/Build/Cesium'), p.slice(8)]
    : [path.join(raiz, 'dist'), p === '/' ? 'index.html' : p.slice(1)];
  const alvo = path.resolve(base, rel);
  return alvo.startsWith(base + path.sep) && existsSync(alvo) ? alvo : null;
}

function atender<A extends unknown[], R>(canal: string, f: (...a: A) => R | Promise<R>) {
  ipcMain.handle(canal, (e: IpcMainInvokeEvent, ...a) => {
    if (!origemPermitida(e.senderFrame?.url)) throw new Error('Origem não permitida.');
    return f(...(a as A));
  });
}

async function assumir(caminho: string, projeto: Aberto['projeto']): Promise<Aberto> {
  const locais = await porteiro.abrir(caminho, enderecos(projeto), enderecosLocais(projeto), (u) => confianca.pendentes(caminho, u));
  retidos = new Set(locais);
  caminhoAtual = caminho;
  await recentes.registrar(caminho, projeto.nome);
  janela?.setTitle(`${projeto.nome} - GloboLivre`);
  return { caminho, projeto, locais };
}

const nomeDeArquivo = (t: string) => t.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/[. ]+$/, '').trim() || 'Projeto';

function registrarCanais() {
  atender('recentes', () => recentes.ver());
  atender('esquecer', async (caminho: string) => { await recentes.esquecer(caminho); return recentes.ver(); });
  atender('criar', async (dados: unknown) => {
    const projeto = lerProjeto(dados);
    const r = await dialog.showSaveDialog(janela!, {
      title: 'Onde guardar o projeto', buttonLabel: 'Criar projeto', filters: FILTROS,
      defaultPath: path.join(app.getPath('documents'), `${nomeDeArquivo(projeto.nome)}.${EXTENSAO}`),
    });
    if (r.canceled || !r.filePath) return null;
    const caminho = r.filePath.toLowerCase().endsWith(`.${EXTENSAO}`) ? r.filePath : `${r.filePath}.${EXTENSAO}`;
    // O sistema só pergunta sobre substituir o nome digitado, não o que ganhou a extensão aqui.
    if (caminho !== r.filePath && existsSync(caminho)) throw new Error('Já existe um projeto com esse nome nessa pasta.');
    const gravado = await gravarProjeto(caminho, projeto);
    const locais = enderecosLocais(gravado);
    const porNome = await porteiro.locaisPorNome(enderecos(gravado), locais);
    await confianca.permitir(caminho, [...locais, ...porNome]).catch(console.error);
    return assumir(caminho, gravado);
  });
  atender('abrir', async (pedido?: string) => {
    let caminho = pedido;
    if (caminho === undefined) {
      const r = await dialog.showOpenDialog(janela!, { title: 'Abrir projeto', filters: FILTROS, properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return null;
      caminho = r.filePaths[0];
    } else if (!recentes.contem(caminho)) throw new Error('Este projeto não está na lista de recentes.');
    else if (!(await podeAbrirDaRede(caminho))) return null;
    return assumir(caminho, await lerArquivo(caminho));
  });
  atender('abrirPendente', async () => {
    const pedido = pendente;
    pendente = null;
    if (!pedido) return null;
    const { caminho, confirmado } = pedido;
    if (!confirmado && !(await podeAbrirDaRede(caminho))) return null;
    try { return await assumir(caminho, await lerArquivo(caminho)); }
    catch (e) { await avisarFalhaAoAbrir(e); return null; }
  });
  atender('salvar', async (dados: unknown, pedido: unknown) => {
    const caminho = caminhoAtual;
    if (!caminho) throw new Error('Nenhum projeto aberto.');
    // Um salvamento atrasado de um projeto não pode cair por cima de outro, aberto depois.
    if (pedido !== caminho) throw new Error('Este projeto não está mais aberto; nada foi salvo.');
    // Se não der para salvar, a pessoa pode decidir ficar: o pedido de abrir outro projeto é esquecido.
    const p = await gravarProjeto(caminho, dados).catch((e) => { pendente = null; throw e; });
    // O que a própria pessoa acrescentou fica permitido; o que veio no projeto continua dependendo da resposta dela.
    const digitaveis = doCatalogo.digitaveis(enderecos(p));
    const alheios = enderecos(p).filter((u) => !digitaveis.includes(u));
    await confianca.permitir(caminho, await porteiro.salvou(caminho, digitaveis, enderecosLocais(p), alheios)).catch(console.error);
    if (recentes.ver().find((r) => r.caminho === caminho)?.nome !== p.nome) {
      await recentes.registrar(caminho, p.nome);
      janela?.setTitle(`${p.nome} - GloboLivre`);
    }
  });
  atender('salvarArquivo', async (bytes: ArrayBuffer | Uint8Array, nome: string, tipo: string) => {
    const descricao = { png: 'Imagem PNG', kml: 'KML', kmz: 'KMZ' }[tipo];
    if (!descricao || !(bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes))) throw new Error('Arquivo inválido.');
    const r = await dialog.showSaveDialog(janela!, {
      title: tipo === 'png' ? 'Salvar imagem' : 'Exportar lugares', filters: [{ name: descricao, extensions: [tipo] }],
      defaultPath: path.join(app.getPath(tipo === 'png' ? 'pictures' : 'documents'), `${nomeDeArquivo(String(nome))}.${tipo}`),
    });
    if (r.canceled || !r.filePath) return null;
    await writeFile(r.filePath, bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
    return r.filePath;
  });
  atender('escolherDados', async () => {
    const r = await dialog.showOpenDialog(janela!, {
      title: 'Abrir dados', properties: ['openFile'], filters: [
        { name: 'Todos os formatos de dados', extensions: ['kml', 'kmz', 'geojson', 'json', 'zip', 'shp', 'gpkg', 'mif', 'tab'] },
        { name: 'KML e KMZ', extensions: ['kml', 'kmz'] }, { name: 'GeoJSON', extensions: ['geojson', 'json'] },
        { name: 'Shapefile', extensions: ['shp', 'zip'] }, { name: 'GeoPackage', extensions: ['gpkg'] }, { name: 'MapInfo', extensions: ['mif', 'tab'] },
      ],
    });
    const caminho = r.filePaths[0];
    if (r.canceled || !caminho) return null;
    if ((await stat(caminho)).size > MAX_DADOS) throw new Error('O arquivo passa de 100 MB.');
    // Mudanças ainda não gravadas de um GeoPackage ficam em um arquivo -wal, que não seria lido.
    if (/\.gpkg$/i.test(caminho) && (await stat(`${caminho}-wal`).then((x) => x.size, () => 0)) > 0)
      throw new Error('Este GeoPackage está aberto em outro programa, com mudanças ainda não gravadas. Feche o outro programa e tente de novo.');
    return {
      nome: path.basename(caminho), bytes: new Uint8Array(await readFile(caminho)).buffer,
      extras: await lerIrmaos(caminho, MAX_DADOS),
    };
  });
  atender('baixar', (url: string, origem: string | null) => {
    if (retidos.has(url)) throw new Error('Endereço não permitido.');
    return baixar(url, origem, (u, anterior) => porteiro.conferirDownload(u, anterior), origem === 'catalogo:' ? limitesDoCatalogo() : {});
  });
  atender('procurarMapas', (texto: unknown, tipo: unknown, pagina: unknown) => catalogo.procurar(texto, tipo, pagina));
  atender('catalogoCompleto', () => catalogo.completo());
  atender('detalharMapa', async (id: unknown) => {
    const d = await catalogo.detalhar(id);
    doCatalogo.anotar(d.mapa?.url, d.wms?.url);
    return d;
  });
  atender('config', () => config.atual);
  atender('mudarConfig', async (p: unknown) => { const t = config.mudar(p); aplicarTema(); await t; });
  atender('favoritos', () => favoritos.atual);
  atender('guardarFavoritos', async (lista: unknown) => {
    const t = favoritos.guardar(lista);
    doCatalogo.favoritos(favoritos.atual);
    await t;
  });
  atender('procurarAtualizacao', () => app.isPackaged ? verificarPublicacao() : verificar(raiz));
  const atualizarPeloGit = umaPorVez(async () => {
    if (!(await podeDescartar('Atualizar agora'))) throw new Error('Atualização cancelada. Nada foi baixado.');
    await aplicar(raiz); setTimeout(reabrirAtualizado, 300);
  });
  atender('aplicarAtualizacao', () => app.isPackaged ? instalarPublicacao() : atualizarPeloGit());
  atender('rascunho', (v: unknown) => { temRascunho = v === true; });
  atender('permitirLocais', async () => {
    if (!caminhoAtual) throw new Error('Nenhum projeto aberto.');
    await confianca.permitir(caminhoAtual, [...retidos]);
    retidos.clear();
    porteiro.permitirRetidos();
  });
  atender('barrados', () => porteiro.barradas());
  atender('sair', () => { caminhoAtual = null; porteiro.fechar(); janela?.setTitle('GloboLivre'); });
}

/** Antes de fechar, pede à tela que grave o que falta e espera a fila de gravação; se não der, pergunta. */
function cuidarDoFechamento(j: BrowserWindow) {
  let liberado = false;
  let pedindo = false;
  /** A janela fica: a atualização agendada, se havia, é cancelada. */
  const ficar = (motivo: string) => {
    agendada.cancelar();
    pedindo = false;
    aoTerminar?.(motivo);
    aoTerminar = null;
  };
  const liberar = async () => {
    await Promise.all([esperarGravacoes(), favoritos.esperar()]);
    if (agendada.existe) {
      if (!(await podeDescartar('Atualizar agora'))) { ficar('Atualização cancelada. Nada foi instalado.'); return; }
      try { await agendada.executar(); }
      catch (e) {
        await dialog.showMessageBox(j, {
          type: 'error', message: 'A atualização não foi instalada.',
          detail: e instanceof ArquivoAlterado ? e.message
            : 'O Windows ou o antivírus pode ter bloqueado o instalador, que não tem assinatura digital. Você continua com a versão atual.\n\n'
              + 'Veja no antivírus se o arquivo foi bloqueado, ou baixe o instalador na página do projeto no GitHub.\n\n'
              + `Detalhe: ${e instanceof Error ? e.message : String(e)}`,
        });
        ficar('A atualização não foi instalada.');
        return;
      }
      aoTerminar?.();
    }
    liberado = true;
    j.close();
  };
  j.on('close', (e) => {
    if (liberado) return;
    e.preventDefault();
    if (pedindo) return;
    pedindo = true;
    if (!caminhoAtual) { void liberar(); return; }
    const resposta = (e: IpcMainEvent, salvou: unknown) => {
      if (origemPermitida(e.senderFrame?.url)) void responder(salvou === true);
    };
    const responder = async (salvou: boolean) => {
      clearTimeout(limite);
      ipcMain.removeListener('fechar-resposta', resposta);
      if (!salvou) {
        const r = await dialog.showMessageBox(j, {
          type: 'warning', message: 'Não foi possível salvar o projeto.', detail: 'As últimas mudanças serão perdidas se você fechar agora.',
          buttons: ['Voltar', 'Fechar sem salvar'], defaultId: 0, cancelId: 0,
        });
        if (r.response === 0) { ficar('Atualização cancelada. Nada foi instalado.'); return; }
      }
      await liberar();
    };
    // Projetos grandes levam alguns segundos para atravessar até o processo principal.
    const limite = setTimeout(() => void responder(false), 15_000);
    ipcMain.on('fechar-resposta', resposta);
    j.webContents.send('fechar');
  });
}

/** Se a tela cair (falta de memória, por exemplo), volta à tela inicial sem reabrir o projeto que a derrubou. */
function cuidarDaQueda(j: BrowserWindow) {
  j.webContents.on('render-process-gone', async (_e, detalhes) => {
    if (detalhes.reason === 'clean-exit' || j.isDestroyed()) return;
    caminhoAtual = null;
    temRascunho = false;
    porteiro.fechar();
    j.setTitle('GloboLivre');
    await dialog.showMessageBox(j, {
      type: 'error', message: 'A tela do GloboLivre parou de funcionar.',
      detail: `${detalhes.reason === 'oom' ? 'Faltou memória. ' : ''}O que já tinha sido salvo continua no arquivo do projeto. Você vai voltar à tela inicial.`,
    });
    if (!j.isDestroyed()) void j.loadURL(`${ORIGEM}/`);
  });
}

function criarJanela() {
  const j = new BrowserWindow({
    width: 1280, height: 800, minWidth: 940, minHeight: 620, show: false,
    title: 'GloboLivre', backgroundColor: '#2B0F3A', icon: path.join(raiz, 'src/ativos/icone.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !app.isPackaged },
  });
  janela = j;
  j.on('page-title-updated', (e) => e.preventDefault());
  j.once('ready-to-show', () => j.show());
  j.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  j.webContents.on('will-navigate', (e) => e.preventDefault());
  cuidarDoFechamento(j);
  cuidarDaQueda(j);
  j.on('closed', () => { janela = null; });
  void j.loadURL(`${ORIGEM}/`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv, pasta) => {
    if (janela?.isMinimized()) janela.restore();
    janela?.focus();
    const caminho = arquivoPedido(argv, pasta);
    if (caminho && janela) void pedirAbertura(caminho);
  });
  const inicial = arquivoPedido(process.argv, process.cwd());
  if (inicial) pendente = { caminho: inicial, confirmado: false };
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(async () => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    recentes = new Recentes(path.join(app.getPath('userData'), 'recentes.json'));
    config = new Configuracao(path.join(app.getPath('userData'), 'config.json'));
    confianca = new Confianca(path.join(app.getPath('userData'), 'confianca.json'));
    favoritos = new Favoritos(path.join(app.getPath('userData'), 'favoritos.json'));
    await Promise.all([recentes.carregar(), config.carregar(), favoritos.carregar()]);
    doCatalogo.favoritos(favoritos.atual);
    aplicarTema();
    if (app.isPackaged) {
      app.setAppUserModelId('io.github.bieelogrom.globolivre'); // o mesmo do atalho criado pelo instalador
      void rm(pastaDeAtualizacao(), { recursive: true, force: true }).catch(() => {}); // sobra da última atualização
    }
    session.defaultSession.setPermissionRequestHandler((_w, _p, responder) => responder(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    // Programas de computador não devem enviar Referer ao OpenStreetMap.
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, continuar) => {
      delete d.requestHeaders.Referer;
      continuar({ requestHeaders: d.requestHeaders });
    });
    protocol.handle('app', (req) => {
      const alvo = arquivoLocal(req.url);
      return alvo ? net.fetch(pathToFileURL(alvo).href) : new Response('Não encontrado', { status: 404 });
    });
    vigiarPedidos();
    registrarCanais();
    criarJanela();
  });
}
