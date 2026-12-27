const { app, BrowserWindow, ipcMain, net, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const raiz = path.join(__dirname, '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const cenario = arg('cenario');
const saida = arg('saida');

app.setPath('userData', path.join(app.getPath('appData'), 'globolivre-prototipo'));
// O roteiro precisa rodar em ritmo normal mesmo se outra janela cobrir esta.
if (cenario) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
// Agente genérico: sem dados do usuário nem do computador.
app.userAgentFallback = 'map-prototype/0.1';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function arquivoLocal(url) {
  const p = decodeURIComponent(new URL(url).pathname);
  const [base, rel] = p.startsWith('/cesium/')
    ? [path.join(raiz, 'node_modules/cesium/Build/Cesium'), p.slice(8)]
    : [path.join(raiz, 'dist'), p === '/' ? 'index.html' : p.slice(1)];
  const alvo = path.resolve(base, rel);
  return alvo.startsWith(base + path.sep) ? alvo : null;
}

const memoria = () => {
  const ps = app.getAppMetrics();
  const mb = (f) => Math.round(ps.reduce((s, p) => s + f(p.memory), 0) / 1024);
  return { privadaMB: mb((m) => m.privateBytes ?? 0), conjuntoMB: mb((m) => m.workingSetSize) };
};

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const alvo = arquivoLocal(req.url);
    return alvo && fs.existsSync(alvo)
      ? net.fetch(pathToFileURL(alvo).href)
      : new Response('Não encontrado', { status: 404 });
  });

  const janela = new BrowserWindow({
    width: 1600, height: 900, show: false, backgroundColor: '#2B0F3A', title: 'GloboLivre (protótipo)',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: !cenario,
    },
  });
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (e) => e.preventDefault());
  janela.once('ready-to-show', () => (cenario ? janela.showInactive() : janela.show()));

  const amostras = [];
  const tempos = {};
  const avisos = [];
  let relogio;
  janela.webContents.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') avisos.push(e.message.slice(0, 300));
  });
  janela.webContents.on('render-process-gone', (_e, d) => { console.error('render caiu:', d.reason); app.exit(2); });

  ipcMain.on('evento', async (_e, nome, dados) => {
    if (nome in tempos) return;
    tempos[nome] = Math.round(Date.now() - process.getCreationTime());
    if (nome === 'inicio-voo') relogio = setInterval(() => amostras.push(memoria()), 500);
    if (nome === 'fim' && cenario && saida) {
      clearInterval(relogio);
      amostras.push(memoria());
      const foto = await janela.webContents.capturePage();
      fs.mkdirSync(saida, { recursive: true });
      fs.writeFileSync(path.join(saida, `${cenario}.png`), foto.toPNG());
      const pico = (k) => Math.max(...amostras.map((a) => a[k]));
      fs.writeFileSync(path.join(saida, `${cenario}.json`), JSON.stringify({
        cenario, tempos, picoPrivadaMB: pico('privadaMB'), picoConjuntoMB: pico('conjuntoMB'),
        gpu: app.getGPUFeatureStatus().webgl2 ?? app.getGPUFeatureStatus().webgl, ...dados, avisos,
      }, null, 2));
      app.quit();
    }
  });

  janela.loadURL('app://local/' + (cenario ? `?cenario=${cenario}` : ''));
});
app.on('window-all-closed', () => app.quit());
