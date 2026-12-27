import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, session, shell, type IpcMainInvokeEvent } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EXTENSAO, lerProjeto, type Aberto } from '../src/comum/projeto';
import type { Tema } from '../src/comum/config';
import { carregarProjeto, Configuracao, gravarProjeto, Recentes } from './arquivos';
import { aplicar, verificar } from './atualizacao';
import { baixar, MAX_DADOS } from './rede';

const raiz = app.getAppPath();
const ORIGEM = 'app://local';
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
    if (!e.senderFrame?.url.startsWith(`${ORIGEM}/`)) throw new Error('Origem não permitida.');
    return f(...(a as A));
  });
}

async function assumir(caminho: string, projeto: Aberto['projeto']): Promise<Aberto> {
  caminhoAtual = caminho;
  await recentes.registrar(caminho, projeto.nome);
  janela?.setTitle(`${projeto.nome} - GloboLivre`);
  return { caminho, projeto };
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
    return assumir(caminho, await gravarProjeto(caminho, projeto));
  });
  atender('abrir', async (pedido?: string) => {
    let caminho = pedido;
    if (caminho === undefined) {
      const r = await dialog.showOpenDialog(janela!, { title: 'Abrir projeto', filters: FILTROS, properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return null;
      caminho = r.filePaths[0];
    } else if (!recentes.contem(caminho)) throw new Error('Este projeto não está na lista de recentes.');
    if (!existsSync(caminho)) throw new Error('O arquivo não foi encontrado. Ele pode ter sido movido ou apagado.');
    return assumir(caminho, await carregarProjeto(caminho));
  });
  atender('salvar', async (dados: unknown) => {
    const caminho = caminhoAtual;
    if (!caminho) throw new Error('Nenhum projeto aberto.');
    const p = await gravarProjeto(caminho, dados);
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
      title: 'Abrir dados', properties: ['openFile'], filters: [{ name: 'KML, KMZ e GeoJSON', extensions: ['kml', 'kmz', 'geojson', 'json'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    if ((await stat(r.filePaths[0])).size > MAX_DADOS) throw new Error('O arquivo passa de 100 MB.');
    return { nome: path.basename(r.filePaths[0]), bytes: new Uint8Array(await readFile(r.filePaths[0])).buffer };
  });
  atender('baixar', (url: string, origem: string | null) => baixar(url, origem));
  atender('config', () => config.atual);
  atender('mudarConfig', async (p: unknown) => { const t = config.mudar(p); aplicarTema(); await t; });
  atender('procurarAtualizacao', () => verificar(raiz));
  atender('aplicarAtualizacao', async () => { await aplicar(raiz); setTimeout(reabrirAtualizado, 300); });
  atender('sair', () => { caminhoAtual = null; janela?.setTitle('GloboLivre'); });
}

/** Antes de fechar, pede à tela que grave o que falta; se não der, pergunta. */
function cuidarDoFechamento(j: BrowserWindow) {
  let liberado = false;
  let pedindo = false;
  j.on('close', (e) => {
    if (liberado || !caminhoAtual) return;
    e.preventDefault();
    if (pedindo) return;
    pedindo = true;
    const responder = async (salvou: boolean) => {
      clearTimeout(limite);
      ipcMain.removeAllListeners('fechar-resposta');
      if (!salvou) {
        const r = await dialog.showMessageBox(j, {
          type: 'warning', message: 'Não foi possível salvar o projeto.', detail: 'As últimas mudanças serão perdidas se você fechar agora.',
          buttons: ['Voltar', 'Fechar sem salvar'], defaultId: 0, cancelId: 0,
        });
        if (r.response === 0) { pedindo = false; return; }
      }
      liberado = true;
      j.close();
    };
    const limite = setTimeout(() => void responder(false), 5000);
    ipcMain.once('fechar-resposta', (_e, salvou: boolean) => void responder(salvou === true));
    j.webContents.send('fechar');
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
    await Promise.all([recentes.carregar(), config.carregar()]);
    aplicarTema();
    session.defaultSession.setPermissionRequestHandler((_w, _p, responder) => responder(false));
    // Programas de computador não devem enviar Referer ao OpenStreetMap.
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, continuar) => {
      delete d.requestHeaders.Referer;
      continuar({ requestHeaders: d.requestHeaders });
    });
    protocol.handle('app', (req) => {
      const alvo = arquivoLocal(req.url);
      return alvo ? net.fetch(pathToFileURL(alvo).href) : new Response('Não encontrado', { status: 404 });
    });
    registrarCanais();
    criarJanela();
  });
}
