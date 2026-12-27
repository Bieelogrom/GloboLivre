// Usa o programa de verdade, com perfil e arquivos temporários. Só as janelas de arquivo do sistema são simuladas.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import electron from 'electron';

const pasta = mkdtempSync(path.join(tmpdir(), 'globolivre-'));
const saida = 'teste/saida';
mkdirSync(saida, { recursive: true });
const arquivo = path.join(pasta, 'Teste.globolivre');
mkdirSync(path.join(pasta, 'perfil'));
const arquivoConfig = path.join(pasta, 'perfil', 'config.json');
writeFileSync(arquivoConfig, JSON.stringify({ tema: 'claro', procurarAtualizacoes: false })); // o teste não mexe no repositório
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ler = () => JSON.parse(readFileSync(arquivo, 'utf8'));

async function ate(oque, f, limite = 12_000) {
  const fim = Date.now() + limite;
  for (;;) {
    let v; try { v = await f(); } catch { /* ainda não */ }
    if (v) return v;
    if (Date.now() > fim) throw new Error(`Tempo esgotado: ${oque}`);
    await espera(100);
  }
}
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
  await c('Runtime.enable'); if (tipo === 'page') await c('Log.enable');
  return { c, js, erros, fechar: () => ws.close() };
}
async function abrirPrograma() {
  const p = spawn(electron, ['--inspect=9340', '.', '--remote-debugging-port=9341', `--user-data-dir=${path.join(pasta, 'perfil')}`, '--user-agent=map-viewer-test/0.1'], { stdio: 'ignore' });
  const fim = new Promise((ok) => p.on('exit', ok));
  const main = await conectar(9340, 'node'), tela = await conectar(9341, 'page');
  const el = `process.mainModule.require('electron')`;
  await main.js(`${el}.dialog.showSaveDialog=async(j,o)=>{globalThis.sugerido=o.defaultPath;return {canceled:false,filePath:o.defaultPath.endsWith('.png')?${JSON.stringify(path.join(pasta, 'foto.png'))}:${JSON.stringify(arquivo)}}};
    ${el}.dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]});
    ${el}.dialog.showMessageBox=async()=>{globalThis.avisou=true;return {response:1}};0`);
  const foto = async (n) => writeFileSync(`${saida}/${n}.png`, Buffer.from((await tela.c('Page.captureScreenshot')).data, 'base64'));
  const clicar = (texto) => tela.js(`(()=>{const b=[...document.querySelectorAll('dialog[open] button, button')].find(b=>b.textContent.trim()===${JSON.stringify(texto)});if(!b)throw Error('sem botão ${texto}');b.click()})()`);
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

let a;
try {
  a = await abrirPrograma();
  await a.contem('Novo projeto');
  await ate('miniaturas', () => a.tela.js(`[...document.querySelectorAll('.cartao img')].every(i=>i.complete&&i.naturalWidth)`));
  await a.foto('1-inicio');
  const fundo = () => a.tela.js(`getComputedStyle(document.querySelector('main')).backgroundColor`);
  await ate('frase', () => a.tela.js(`document.querySelector('.frase blockquote')?.textContent.length > 10`));
  console.log('ok  frase:', await a.tela.js(`document.querySelector('.frase figcaption')?.innerText ?? 'própria'`));
  assert.equal(await fundo(), 'rgb(255, 243, 220)');
  await a.clicar('Configurações'); await a.contem('Aparência');
  await a.tela.js(`document.querySelector('[name=tema][value=escuro]').click()`); await ate('tema escuro', async () => (await fundo()) === 'rgb(27, 9, 38)');
  await a.digitar('dialog[open] [name=unidades]', 'nautico'); await espera(300); await a.foto('6-configuracoes'); await a.clicar('Concluir');
  assert.equal(await a.tela.js(`document.querySelector('main [name=unidades]').value`), 'nautico'); await a.foto('7-inicio-escuro');
  await ate('configuração gravada', () => { const c = JSON.parse(readFileSync(arquivoConfig, 'utf8')); return c.tema === 'escuro' && c.unidades === 'nautico'; });
  console.log('ok  configurações e modo escuro');
  await a.clicar('Abrir projeto…'); await espera(200);
  assert.ok((await a.texto()).includes('Novo projeto'), 'cancelar abrir mantém a tela');
  await a.digitar('[name=nome]', 'Serra: teste?');
  await a.digitar('[name=local]', 'outro'); await a.clicar('Criar projeto'); await a.contem('Digite a latitude');
  await a.digitar('[name=lat]', '-22,60'); await a.digitar('[name=lon]', '-44,45');
  await a.digitar('[name=coordenadas]', 'gms');
  await a.tela.js(`document.querySelector('[name=base][value=osm]').click()`);
  await a.clicar('Criar projeto'); await a.contem('Altitude da câmera');
  assert.match(await a.main.js('globalThis.sugerido'), /Serra {1,2}teste\.globolivre$/);
  assert.equal(ler().mapas[0].nome, 'Ruas (OpenStreetMap)'); assert.equal(ler().camera.lat, -22.6);
  console.log('ok  criar projeto');

  await espera(3000);
  const m = (type, x, y, o = {}) => a.tela.c('Input.dispatchMouseEvent', { type, x, y, ...o });
  await m('mouseMoved', 700, 400); await a.contem(`° `); await a.contem('Elevação');
  console.log('ok  rodapé:', (await a.tela.js(`document.querySelector('.globo > footer').innerText`)).replaceAll('\n', ' | '));
  await a.clicar('Adicionar mapa'); await a.digitar('dialog[open] [name=url]', 'https://x.org/a.png'); await a.clicar('Adicionar');
  await a.contem('precisa conter');
  await a.digitar('dialog[open] [name=url]', 'https://tile.opentopomap.org/{z}/{x}/{y}.png');
  await a.digitar('dialog[open] [name=nome]', 'Meu topo'); await a.digitar('dialog[open] [name=credito]', '© OpenTopoMap'); await a.digitar('dialog[open] [name=nivel]', '17');
  await a.clicar('Adicionar'); await a.contem('Meu topo');
  await ate('salvar mapa', () => ler().mapas.length === 2);
  assert.equal(ler().mapas[0].nome, 'Meu topo');
  await a.tela.js(`document.querySelector('[aria-label="Descer Meu topo"]').click()`); await ate('ordem', () => ler().mapas[1].nome === 'Meu topo');
  await a.tela.js(`document.querySelector('[aria-label="Subir Meu topo"]').click()`); await ate('ordem', () => ler().mapas[0].nome === 'Meu topo');
  await a.digitar('[aria-label="Opacidade de Meu topo"]', '0.6'); await ate('opacidade', () => ler().mapas[0].alfa === 0.6);
  console.log('ok  mapa por URL, ordem e opacidade');
  const antes = ler().camera;
  await m('mousePressed', 700, 400, { button: 'left', clickCount: 1 });
  for (let i = 1; i <= 15; i++) { await m('mouseMoved', 700 - i * 6, 400, { button: 'left', buttons: 1 }); await espera(16); }
  await m('mouseReleased', 610, 400, { button: 'left', clickCount: 1 });
  await ate('câmera', () => ler().camera.lon !== antes.lon); console.log('ok  arrastar salva a câmera');
  const clique = async (x, y) => { await m('mouseMoved', x, y); await m('mousePressed', x, y, { button: 'left', clickCount: 1 }); await m('mouseReleased', x, y, { button: 'left', clickCount: 1 }); await espera(120); };
  const tecla = (key) => a.tela.js(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`);
  const lugares = () => ler().lugares;
  await espera(1500);
  await a.clicar('Marcador'); await clique(560, 300); await a.contem('Novo lugar');
  await a.digitar('dialog[open] [name=nome]', 'Mirante'); await a.clicar('Guardar'); await ate('marcador', () => lugares()[0]?.nome === 'Mirante');
  await a.clicar('Caminho'); await clique(600, 520); await clique(700, 560); await clique(800, 520); await tecla('Backspace'); await clique(820, 540);
  await a.contem('Distância'); await a.clicar('Concluir'); await a.contem('Novo lugar'); await a.clicar('Guardar'); await ate('caminho', () => lugares()[1]?.pontos.length === 3);
  await a.clicar('Polígono'); for (const [x, y] of [[800, 280], [960, 300], [900, 420]]) await clique(x, y);
  await a.contem('Área'); await tecla('Enter'); await a.contem('Novo lugar'); await a.clicar('Guardar'); await ate('polígono', () => lugares()[2]?.tipo === 'poligono');
  console.log('ok  marcador, caminho e polígono');
  await a.clicar('Medir'); await clique(500, 600); await clique(700, 640); await clique(640, 480); await a.contem('Área, se fechar');
  console.log('ok  medir:', (await a.tela.js(`document.querySelector('.desenho dl').innerText`)).replaceAll('\n', ' ')); await espera(1200); await a.foto('4-medir');
  await tecla('Escape'); assert.equal(lugares().length, 3);
  await clique(560, 290); await a.contem('Editar lugar'); await a.clicar('Remover'); await a.contem('foi removido'); await ate('remover', () => lugares().length === 2);
  await a.clicar('Desfazer'); await ate('desfazer', () => lugares()[0]?.nome === 'Mirante'); console.log('ok  clicar no marcador, remover e desfazer');
  await espera(1000); // parado de propósito: a foto não pode sair em branco
  await a.clicar('Salvar imagem'); await ate('imagem', () => readFileSync(path.join(pasta, 'foto.png')).length > 50_000);
  writeFileSync(`${saida}/5-imagem.png`, readFileSync(path.join(pasta, 'foto.png'))); 
  const cor = await a.tela.js(`(async()=>{const b=await createImageBitmap(await (await fetch('data:image/png;base64,${readFileSync(path.join(pasta, 'foto.png')).toString('base64')}')).blob());
    const c=new OffscreenCanvas(b.width,b.height).getContext('2d');c.drawImage(b,0,0);const k=b.width/document.querySelector('.cena').clientWidth;
    const d=c.getImageData(Math.round(275*k),Math.round(205*k),Math.round(30*k),Math.round(40*k)).data;let n=0;
    for(let i=0;i<d.length;i+=4)if(d[i]>240&&Math.abs(d[i+1]-82)<12&&Math.abs(d[i+2]-48)<12)n++;return n})()`);
  assert.ok(cor > 100, `o alfinete precisa aparecer na foto (${cor} pontos coral)`); console.log('ok  salvar imagem, com o alfinete');
  const buscarPor = async (t) => { await a.digitar('[name=busca]', t); await a.tela.js(`document.querySelector('.busca').requestSubmit()`); };
  await buscarPor('-23,55 -46,63'); await ate('voo até coordenadas', () => Math.abs(ler().camera.lon + 46.63) < 0.1); console.log('ok  busca por coordenadas');
  await buscarPor('Pico das Agulhas Negras'); await ate('resposta da busca', () => a.tela.js(`!document.body.innerText.includes('Buscando')`));
  await a.tela.js(`document.querySelector('.resultados button')?.click()`); await ate('voo até o pico', () => Math.abs(ler().camera.lon + 44.66) < 0.1); console.log('ok  busca por nome');
  await a.tela.js(`document.querySelector('[aria-label=Inclinar]').click()`); await espera(1200);
  const inc = ler().camera.inclinacao; await espera(1000); assert.notEqual(ler().camera.inclinacao, inc, 'inclinar muda a câmera'); console.log('ok  inclinar');
  await a.tela.js(`document.querySelector('[aria-label="Configurações"]').click()`); await a.digitar('dialog[open] input', 'Itatiaia'); await a.digitar('dialog[open] [name=unidades]', 'imperial');
  await a.clicar('Concluir'); await a.contem('mi'); await ate('nome', () => ler().nome === 'Itatiaia');
  await espera(2500); await a.foto('2-globo');
  await a.tela.js(`document.querySelector('.mapas li input[type=checkbox]').click()`); // fecha com mudança ainda não gravada
  await a.encerrar(); assert.equal(ler().mapas[0].visivel, false, 'fechar grava o que faltava');
  assert.deepEqual(a.tela.erros, []); console.log('ok  configurações e fechar salvando');

  a = await abrirPrograma();
  await a.contem('Itatiaia'); assert.equal(await a.tela.js(`matchMedia('(prefers-color-scheme: dark)').matches`), true, 'o tema continua ao reabrir'); await a.foto('3-recentes');
  await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('Meu topo');
  assert.equal(await a.tela.js(`document.querySelector('.mapas li input[type=checkbox]').checked`), false);
  await a.clicar('← Projetos'); await a.contem('Novo projeto'); console.log('ok  reabrir pelos recentes e voltar');
  writeFileSync(arquivo, '{estragado'); await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('danificado');
  renameSync(arquivo, arquivo + '.x'); await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('Arquivo não encontrado');
  assert.ok((await a.tela.js(`globolivre.abrir('C:/Windows/win.ini').catch(e=>e.message)`)).includes('recentes'));
  await a.tela.js(`document.querySelector('.esquecer').click()`); await a.contem('aparecem aqui'); assert.ok(existsSync(arquivo + '.x'));
  await a.encerrar(); console.log('ok  arquivo danificado, sumido e tirar da lista');
} catch (e) {
  console.error('FALHOU:', e.message, '\nerros da tela:', a?.tela.erros);
  await a?.foto('falha').catch(() => {}); a?.p.kill(); process.exitCode = 1;
} finally { await espera(300); rmSync(pasta, { recursive: true, force: true, maxRetries: 5 }); }
