// Abre o programa de verdade, com perfil e arquivos temporários. Só as janelas de arquivo do sistema são simuladas.
// GLOBOLIVRE_PORTA separa testes que rodam ao mesmo tempo.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import electron from 'electron';

export const pasta = mkdtempSync(path.join(tmpdir(), 'globolivre-'));
export const saida = 'teste/saida';
mkdirSync(saida, { recursive: true });
export const arquivo = path.join(pasta, 'Teste.globolivre');
mkdirSync(path.join(pasta, 'perfil'));
export const arquivoConfig = path.join(pasta, 'perfil', 'config.json');
writeFileSync(arquivoConfig, JSON.stringify({ tema: 'claro', procurarAtualizacoes: false, frases: !!process.env.GLOBOLIVRE_FRASES })); // o teste não mexe no repositório, e só o tela.mjs consulta o serviço de frases
export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
export const ler = () => JSON.parse(readFileSync(arquivo, 'utf8'));

export async function ate(oque, f, limite = 12_000) {
  const fim = Date.now() + limite;
  for (;;) {
    let v; try { v = await f(); } catch { /* ainda não */ }
    if (v) return v;
    if (Date.now() > fim) throw new Error(`Tempo esgotado: ${oque}`);
    await espera(100);
  }
}
const PORTA = Number(process.env.GLOBOLIVRE_PORTA ?? 9340);
async function conectar(porta, tipo) {
  const alvo = await ate(`porta ${porta}`, async () => (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type === tipo));
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
  let id = 0; const espera = new Map(); const erros = [];
  ws.onmessage = ({ data }) => {
    const d = JSON.parse(data);
    if (d.id) espera.get(d.id)?.(d.result ?? d);
    else if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description);
    else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') erros.push(d.params.entry.text + ' ' + (d.params.entry.url ?? ''));
  };
  const c = (method, params = {}) => new Promise((ok) => { espera.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression, extra = {}) => {
    const r = await c('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...extra });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result?.value;
  };
  await c('Runtime.enable'); if (tipo === 'page') { await c('Log.enable'); await c('Emulation.setFocusEmulationEnabled', { enabled: true }); } // outra janela na frente não atrapalha o teste
  return { c, js, erros, fechar: () => ws.close() };
}
export async function abrirPrograma() {
  const p = spawn(electron, [`--inspect=${PORTA}`, '.', `--remote-debugging-port=${PORTA + 1}`, `--user-data-dir=${path.join(pasta, 'perfil')}`, '--user-agent=map-viewer-test/0.1',
    '--disable-features=CalculateNativeWinOcclusion'], { stdio: 'ignore' });
  const fim = new Promise((ok) => p.on('exit', ok));
  const main = await conectar(PORTA, 'node'), tela = await conectar(PORTA + 1, 'page');
  const el = `process.mainModule.require('electron')`;
  await main.js(`${el}.dialog.showSaveDialog=async(j,o)=>{globalThis.sugerido=o.defaultPath;return {canceled:false,filePath:({'.png':${JSON.stringify(path.join(pasta, 'foto.png'))},'.kml':${JSON.stringify(path.join(pasta, 'saida.kml'))},'.kmz':${JSON.stringify(path.join(pasta, 'saida.kmz'))}})[o.defaultPath.slice(-4)]??${JSON.stringify(arquivo)}}};
    ${el}.dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]});
    ${el}.dialog.showMessageBox=async()=>{globalThis.avisou=true;return {response:1}};0`);
  const foto = async (n) => writeFileSync(`${saida}/${n}.png`, Buffer.from((await tela.c('Page.captureScreenshot')).data, 'base64'));
  const clicar = (texto) => tela.js(`(()=>{const b=[...document.querySelectorAll('dialog[open] button'),...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(texto)});if(!b)throw Error('sem botão ${texto}');b.click()})()`);
  const digitar = (sel, v) => tela.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const P=e.tagName==='SELECT'?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(P.prototype,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`);
  const texto = () => tela.js('document.body.innerText');
  const contem = (t) => ate(`texto "${t}"`, async () => (await texto()).includes(t));
  const encerrar = async () => {
    await main.js(`setTimeout(()=>${el}.BrowserWindow.getAllWindows()[0].close(),50);0`);
    tela.fechar(); main.fechar();
    await Promise.race([fim, espera(8000).then(() => { throw new Error('O programa não fechou'); })]);
  };
  return { p, main, tela, foto, clicar, digitar, contem, texto, encerrar };
}
export const limpar = async () => { await espera(300); rmSync(pasta, { recursive: true, force: true, maxRetries: 5 }); };
