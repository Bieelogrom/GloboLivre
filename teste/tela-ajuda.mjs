// Documentação, F1 e Novidades no programa de verdade.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abrirPrograma, arquivoConfig, ate, espera, limpar } from './programa.mjs';

const titulos = readFileSync('docs/ajuda.md', 'utf8').split(/\r?\n/).filter((l) => l.startsWith('## ')).map((l) => l.slice(3));
const versoes = readFileSync('NOVIDADES.md', 'utf8').split(/\r?\n/).filter((l) => l.startsWith('## ')).map((l) => `Versão ${l.slice(3)}`);
let a;
try {
  a = await abrirPrograma();
  const js = (s) => a.tela.js(s);
  const el = `process.mainModule.require('electron')`;
  const existe = (s) => js(`!!document.querySelector(${JSON.stringify(s)})`);
  const aberta = () => existe('dialog.documentacao[open]');
  const tecla = async (key, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await a.tela.c('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: vk }); await espera(200); };
  const f1 = () => tecla('F1', 112), esc = () => tecla('Escape', 27);
  const janela = (w, h) => a.main.js(`(()=>{const j=${el}.BrowserWindow.getAllWindows()[0];j.unmaximize();j.setSize(${w},${h})})();0`);
  const tema = (t) => a.main.js(`${el}.nativeTheme.themeSource='${t}';0`);
  const maior = (sim) => js(sim ? `document.documentElement.style.setProperty('--f','1.3')` : `document.documentElement.style.removeProperty('--f')`);
  const naVista = (s) => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return e.top>=0&&e.bottom<=innerHeight})()`);
  // Nada foi pedido de fora para mostrar os textos.
  await a.tela.c('Network.enable'); await a.tela.c('Network.setBlockedURLs', { urls: ['*ajuda*', '*NOVIDADES*'] });

  await a.contem('Novo projeto');
  await a.contem(versoes[0]); await a.contem('Ver todas');
  assert.ok(await naVista('.inicio form h1')); await a.foto('b-1-inicio-claro');
  await a.clicar('Ver todas'); await a.contem(versoes.at(-1)); await a.foto('b-2-novidades-abertas');
  await a.clicar('Ver menos'); assert.ok(!(await a.texto()).includes(versoes.at(-1)));
  await janela(940, 620); await maior(true); await espera(500);
  assert.ok(await naVista('.inicio form h1'), 'Novo projeto à vista'); assert.ok(await naVista('.inicio [name=nome]'), 'campo Nome à vista'); await a.foto('b-3-inicio-pequena');
  console.log('ok  D-082: versão mais recente, Ver todas e Ver menos; Novo projeto à vista em 940x620');

  await f1(); await ate('F1 na inicial', aberta);
  assert.deepEqual(await js(`[...document.querySelectorAll('.documentacao nav button')].map(b=>b.textContent)`), titulos);
  const cabe = () => js(`(()=>{const d=document.querySelector('.documentacao'),r=d.getBoundingClientRect(),t=d.querySelector('.texto');return r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1&&t.scrollWidth<=t.clientWidth+1})()`);
  assert.ok(await cabe()); await a.foto('b-4-doc-pequena-claro');
  await tema('dark'); await espera(400); await a.foto('b-5-doc-pequena-escuro'); assert.ok(await cabe());
  await esc(); assert.equal(await aberta(), false); await a.foto('b-6-inicio-escuro');
  await tema('light'); await maior(false); await janela(1280, 800); await espera(400);
  await js(`document.querySelector('.documentar').focus();document.querySelector('.documentar').click()`); await ate('botão', aberta);
  await a.clicar('Fechar'); assert.equal(await aberta(), false); assert.ok(await js(`document.activeElement.classList.contains('documentar')`), 'foco volta ao botão');
  console.log('ok  inicial: F1, botão, índice com', titulos.length, 'seções, Esc e Fechar, cabe em 940x620');

  await a.clicar('Criar projeto'); await a.contem('Altitude da câmera'); await espera(800);
  await f1(); await ate('F1 no globo', aberta); await esc(); assert.equal(await aberta(), false);
  await js(`window.__open=window.open;window.open=(u)=>{window.__aberto=u;return null};0`); await a.clicar('Ajuda'); // sem abrir o navegador de verdade
  await js(`[...document.querySelectorAll('.itens button')].find(b=>b.textContent.startsWith('Relatar um problema')).click()`);
  const relato = new URL(await js(`window.__aberto`)); await js(`window.open=window.__open;0`);
  assert.equal(relato.host, 'docs.google.com'); assert.equal(relato.searchParams.get('entry.914073988'), JSON.parse(readFileSync('package.json', 'utf8')).version, 'o relato leva a versão do programa');
  await a.clicar('Ajuda'); await js(`[...document.querySelectorAll('.itens button')].find(b=>b.textContent.startsWith('Documentação')).click()`); await ate('menu', aberta);
  await js(`[...document.querySelectorAll('.documentacao nav button')].find(b=>b.textContent==='Medir').click()`); await espera(300);
  const noAlto = (t) => js(`(()=>{const x=document.querySelector('.documentacao .texto'),h=[...x.querySelectorAll('[data-titulo]')].find(h=>h.dataset.titulo===${JSON.stringify(t)});return Math.abs(h.getBoundingClientRect().top-x.getBoundingClientRect().top-8)<3})()`);
  assert.equal(await js(`(async()=>{const n=[...document.querySelectorAll('.documentacao nav button')],r=[];for(const b of n){b.click();await new Promise(f=>setTimeout(f,80));const m=document.querySelector('.documentacao nav [aria-current]');if(m!==b)r.push(b.textContent+' marcou '+m?.textContent)}return r.join('; ')})()`), '', 'o índice marca a seção clicada');
  await js(`[...document.querySelectorAll('.documentacao nav button')].find(b=>b.textContent==='Medir').click()`); await espera(150);
  assert.ok(await noAlto('Medir')); assert.equal(await js(`document.querySelector('.documentacao nav [aria-current]').textContent`), 'Medir');
  console.log('ok  índice leva à seção');
  const buscar = async (t) => { await a.digitar('.documentacao [name=busca-ajuda]', t); await espera(150); };
  const destaque = () => js(`[...(CSS.highlights.get('busca')??[])].map(r=>r.toString()).join('|')`);
  await buscar('SEPARADOR decimal'); assert.ok(await existe('.resultado mark')); await a.foto('b-7-busca-claro');
  await js(`document.querySelector('.documentacao [name=busca-ajuda]').focus()`); await tecla('Enter', 13);
  assert.match(await destaque(), /separador decimal/i); assert.ok(await naVista('.achado'));
  await buscar('camera'); assert.ok(await existe('.resultado')); await js(`document.querySelector('.resultado').click()`); assert.match(await destaque(), /câmera/i); console.log('ok  busca sem acento acha e destaca:', await destaque());
  await buscar('xyzabc123'); await a.contem('Nada foi encontrado. Tente outra palavra.'); assert.equal(await destaque(), '');
  await buscar(''); assert.equal(await destaque(), '');
  await js(`[...document.querySelectorAll('.documentacao .salto')].find(b=>b.textContent==='Serviço WMS').click()`); await espera(200); assert.ok(await noAlto('Serviço WMS'));
  console.log('ok  salto por “Veja Serviço WMS”;', await js(`document.querySelectorAll('.documentacao .salto').length`), 'saltos na ajuda');
  await js(`[...document.querySelectorAll('.documentacao nav button')].find(b=>b.textContent==='Atalhos de teclado').click()`); await a.foto('b-8-doc-tabela-claro');
  await tema('dark'); await buscar('rede local'); await js(`document.querySelectorAll('.resultado')[1].click()`); await espera(300); await a.foto('b-9-busca-escuro');
  await esc(); assert.equal(await aberta(), false, 'Esc fecha mesmo com texto na busca');
  assert.equal(await js(`document.activeElement.textContent`), 'Ajuda', 'foco volta ao menu');
  console.log('ok  globo: F1, menu Ajuda, Esc e foco de volta');

  await a.clicar('Ferramentas'); await js(`[...document.querySelectorAll('.itens button')].find(b=>b.textContent.startsWith('Configurações do programa')).click()`); await ate('config', () => existe('dialog.configuracoes[open]'));
  await js(`document.querySelector('.configuracoes summary').click();document.querySelector('.atalhos li[data-id=documentacao]').scrollIntoView()`); await a.foto('b-10-atalho');
  await js(`(()=>{const b=document.querySelector('.atalhos li[data-id=documentacao] .tecla');b.focus();b.click()})()`); await espera(100); await tecla('F2', 113);
  await ate('trocou', () => JSON.parse(readFileSync(arquivoConfig, 'utf8')).atalhos.documentacao === 'F2');
  await a.clicar('Fechar'); await js('document.activeElement.blur()'); await f1(); assert.equal(await aberta(), false); await tecla('F2', 113); assert.ok(await aberta()); await esc();
  console.log('ok  atalho configurável: F2 no lugar do F1');
  assert.deepEqual(a.tela.erros, []);
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros); await a?.foto('b-falha').catch(() => {}); process.exitCode = 1;
} finally {
  await a?.encerrar().catch(() => a.p.kill()); await limpar();
}
