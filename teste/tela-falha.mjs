// Falha de desenho provocada no programa de verdade (D-205): o globo se refaz sozinho, sem painel de erro e sem laço.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { abrirPrograma, arquivo, ate, espera, limpar } from './programa.mjs';

const el = `process.mainModule.require('electron')`;
const REFEITO = 'falhou e foi refeito', PARCIAL = 'pode não estar mostrando tudo';
const quadrado = (i) => { const o = -60 + i * 6; return [[o, -20], [o + 4, -20], [o + 4, -16], [o, -16]]; };
let a;
try {
  writeFileSync(arquivo, JSON.stringify({ formato: 'globolivre-projeto', versao: 2, nome: 'Falha', mapas: [], camera: { lon: -54, lat: -18, altura: 4e6, direcao: 0, inclinacao: -90 },
    lugares: [0, 1, 2].map((i) => ({ id: `p${i}`, tipo: 'poligono', nome: `Área ${i}`, pontos: quadrado(i) })) }));
  a = await abrirPrograma();
  await a.main.js(`${el}.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(arquivo)}]});0`);
  await a.contem('Abrir projeto'); await a.clicar('Abrir projeto…'); await a.contem('Altitude da câmera'); await espera(2500);
  // Faz o motor gráfico falhar como falha sem memória, quantas vezes forem pedidas.
  await a.tela.js(`window.falhar=0;window.lancadas=0;const P=WebGL2RenderingContext.prototype,limpar=P.clear;
    P.clear=function(...x){if(falhar>0){falhar--;lancadas++;throw new RangeError('Array buffer allocation failed')}return limpar.apply(this,x)};0`);
  /** Quantos pontos da tela têm a cor dos contornos. */
  const contornos = async () => {
    const { data } = await a.tela.c('Page.captureScreenshot');
    return a.tela.js(`new Promise(ok=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);
      const d=g.getImageData(320,90,i.width-420,i.height-150).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k]>230&&d[k+1]>60&&d[k+1]<110&&d[k+2]<70)n++;ok(n)};i.src='data:image/png;base64,${data}'})`);
  };
  const falhar = async (vezes) => {
    await a.tela.js(`window.falhar=${vezes};document.querySelector('[aria-label=Aproximar]').click()`);
    await espera(3000);
  };
  const texto = () => a.texto();
  const semPainel = async () => assert.equal(await a.tela.js(`!!document.querySelector('.cesium-widget-errorPanel')`), false, 'sem o painel do CesiumJS');
  const antes = await contornos();
  assert.ok(antes > 500, `contornos na tela: ${antes}`);

  await falhar(1);
  await ate('aviso de refeito', async () => (await texto()).includes(REFEITO));
  await espera(2000);
  assert.ok(!(await texto()).includes(PARCIAL), 'uma falha só não pode virar desenho parcial');
  await semPainel();
  const depois = await contornos();
  assert.ok(depois > antes * 0.5, `contornos depois de refeito: ${depois} (antes ${antes})`);
  assert.equal(await a.tela.js(`document.querySelectorAll('.cesium-widget canvas').length`), 1);
  console.log('ok  uma falha: refeito, com tudo na tela');

  await falhar(1);
  await ate('aviso de parcial', async () => (await texto()).includes(PARCIAL));
  await semPainel();
  assert.ok((await contornos()) > antes * 0.5, 'lugares leves continuam desenhados');
  console.log('ok  segunda falha: avisa que pode faltar algo');

  await falhar(1000);
  const lancadas = await a.tela.js('lancadas');
  await espera(3000);
  assert.equal(await a.tela.js('lancadas'), lancadas, 'parou de tentar');
  assert.ok(lancadas <= 6, `sem laço: ${lancadas} falhas`);
  await semPainel();
  assert.ok((await texto()).includes('Área 0'), 'o projeto continua aberto');
  console.log(`ok  falha que não passa: para de tentar depois de ${lancadas}, sem fechar o projeto`);

  // Agora o globo novo também não consegue ser criado, como numa placa sem memória ou travada.
  await a.tela.js(`window.falhar=0;window.semPlaca=0;window.criacoes=0;const C=HTMLCanvasElement.prototype,contexto=C.getContext;
    C.getContext=function(t,...x){if(/webgl/.test(t)){if(semPlaca>0){semPlaca--;criacoes++;return null}}return contexto.call(this,t,...x)};0`);
  const reabrir = async () => {
    await a.clicar('← Projetos'); await a.contem('Abrir projeto'); await a.clicar('Abrir projeto…'); await a.contem('Altitude da câmera'); await espera(2500);
    assert.ok((await contornos()) > 500);
  };

  await reabrir();
  await a.tela.js('window.semPlaca=1;0');
  await falhar(1);
  await ate('aviso de refeito depois de uma criação falha', async () => (await texto()).includes(REFEITO));
  assert.equal(await a.tela.js('criacoes'), 1);
  assert.ok(!(await texto()).includes(PARCIAL));
  assert.ok((await contornos()) > antes * 0.5);
  console.log('ok  a criação do novo globo falha uma vez: tenta de novo e recupera');

  await reabrir();
  await a.tela.js('window.semPlaca=1000;window.criacoes=0;0');
  await falhar(1);
  // Sem globo, a tela continua sendo usada.
  await a.clicar('Ir').catch(() => {});
  await a.tela.js(`document.querySelector('[aria-label=Aproximar]').click();document.querySelector('[aria-label=Afastar]').click()`);
  await ate('aviso de parcial sem globo', async () => (await texto()).includes(PARCIAL), 15_000);
  const tentativas = await a.tela.js('criacoes');
  await espera(2500);
  assert.equal(await a.tela.js('criacoes'), tentativas, 'parou de tentar');
  assert.ok(tentativas >= 2 && tentativas <= 5, `tentativas: ${tentativas}`);
  await a.tela.js(`document.querySelector('[aria-label="Editar Área 0"]').click()`);
  await ate('ficha', () => a.tela.js(`!!document.querySelector('dialog[open] [name=nome]')`));
  await a.digitar('dialog[open] [name=nome]', 'Editada sem globo'); await a.clicar('Guardar');
  await ate('edição salva', () => JSON.parse(readFileSync(arquivo, 'utf8')).lugares[0].nome === 'Editada sem globo');
  console.log(`ok  a criação sempre falha: desiste depois de ${tentativas}, avisa, e a edição é salva`);

  await a.tela.js('window.semPlaca=0;0');
  await reabrir();
  console.log('ok  reabrir o projeto traz o globo de volta');

  // A contagem recomeça depois de um tempo sem falhar. No teste, os 5 minutos viram 4 segundos.
  await a.tela.js(`const marcar=window.setTimeout;window.setTimeout=(f,ms,...x)=>marcar(f,ms===300000?4000:ms,...x);0`);
  const umaFalha = async () => {
    await a.clicar('Fechar').catch(() => {});
    await falhar(1);
    return ate('aviso', async () => { const t = await texto(); return t.includes(PARCIAL) ? 'parcial' : t.includes(REFEITO) && 'recuperado'; });
  };
  assert.equal(await umaFalha(), 'recuperado');
  await espera(3000);
  assert.equal(await umaFalha(), 'recuperado', 'depois de um tempo bem, a falha seguinte volta a ser a primeira');
  await espera(3000);
  // Ela veio logo depois de o desenho completo voltar: agora a contagem não recomeça mais, para não virar um ciclo.
  assert.equal(await umaFalha(), 'parcial');
  console.log('ok  a contagem recomeça depois de um tempo bem, sem permitir ciclo');
  assert.deepEqual(a.tela.erros.filter((e) => !/WebGL|initialization failed/i.test(e)), []);
  await a.encerrar();
} catch (e) {
  await a?.foto('falha-desenho').catch(() => {}); a?.p.kill(); throw e;
} finally { await limpar(); }
