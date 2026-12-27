import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, session, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXTENSAO, lerProjeto, type Aberto } from '../src/comum/projeto';
import type { Tema } from '../src/comum/config';
import { enderecosLocais } from '../src/comum/enderecos';
import { carregarProjeto, Configuracao, esperarGravacoes, gravarProjeto, Recentes } from './arquivos';
import { Confianca } from './confianca';
import { lerIrmaos } from './irmaos';
import { ORIGEM, origemPermitida } from './origem';
import { Porteiro, Resolvedor } from './porteiro';
import { aplicar, verificar } from './atualizacao';
import { baixar, MAX_DADOS } from './rede';

const raiz = app.getAppPath();
const FILTROS = [{ name: 'Projeto do GloboLivre', extensions: [EXTENSAO] }];

// Os servidores de mapas pedem que o programa se identifique.
app.userAgentFallback = app.commandLine.getSwitchValue('user-agent') || `GloboLivre/${app.getVersion()}`;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let janela: BrowserWindow | null = null;
let caminhoAtual: string | null = null;
let recentes: Recentes;
let config: Configuracao;
let confianca: Confianca;
/** Endereços locais do projeto aberto que a pessoa ainda não permitiu: sem resposta ou recusados. */
let retidos = new Set<string>();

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

function arquivoLocal(url: string): string | null {
  const p = decodeURIComponent(new URL(url).pathname);
  const [base, rel] = p.startsWith('/cesium/')
    ? [path.join(raiz, 'node_modules/cesium/Build/Cesium'), p.slice(8)]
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
    if (!existsSync(caminho)) throw new Error('O arquivo não foi encontrado. Ele pode ter sido movido ou apagado.');
    const projeto = await carregarProjeto(caminho);
    return assumir(caminho, projeto);
  });
  atender('salvar', async (dados: unknown, pedido: unknown) => {
    const caminho = caminhoAtual;
    if (!caminho) throw new Error('Nenhum projeto aberto.');
    // Um salvamento atrasado de um projeto não pode cair por cima de outro, aberto depois.
    if (pedido !== caminho) throw new Error('Este projeto não está mais aberto; nada foi salvo.');
    const p = await gravarProjeto(caminho, dados);
    // O que a própria pessoa acrescentou fica permitido; o que veio no projeto continua dependendo da resposta dela.
    const locais = enderecosLocais(p);
    await confianca.permitir(caminho, await porteiro.salvou(caminho, enderecos(p), locais)).catch(console.error);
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
    return baixar(url, origem, (u, anterior) => porteiro.conferirDownload(u, anterior));
  });
  atender('config', () => config.atual);
  atender('mudarConfig', async (p: unknown) => { const t = config.mudar(p); aplicarTema(); await t; });
  atender('procurarAtualizacao', () => verificar(raiz));
  atender('aplicarAtualizacao', async () => { await aplicar(raiz); setTimeout(reabrirAtualizado, 300); });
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
  const liberar = async () => {
    await esperarGravacoes();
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
        if (r.response === 0) { pedindo = false; return; }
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
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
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
  app.on('second-instance', () => { if (janela?.isMinimized()) janela.restore(); janela?.focus(); });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(async () => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    recentes = new Recentes(path.join(app.getPath('userData'), 'recentes.json'));
    config = new Configuracao(path.join(app.getPath('userData'), 'config.json'));
    confianca = new Confianca(path.join(app.getPath('userData'), 'confianca.json'));
    await Promise.all([recentes.carregar(), config.carregar()]);
    aplicarTema();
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
