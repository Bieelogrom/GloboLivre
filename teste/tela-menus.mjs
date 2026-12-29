// Menu do botão direito, cópias, atalhos, tamanho da fonte e marcar, abrir e fechar tudo, no programa de verdade.
// O serviço de endereços é simulado; REAL=1 faz um único pedido de verdade. A área de transferência também é simulada.
// PARTE=1 (menu e cópias), 2 (lugares e dados ligados) ou 3 (configurações e 10 mil lugares) roda só aquela parte, para rodarem ao mesmo tempo; sem PARTE, roda tudo.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { abrirPrograma, arquivo, arquivoConfig, ate, espera, ler, limpar } from './programa.mjs';

const el = `process.mainModule.require('electron')`;
const cfg = () => JSON.parse(readFileSync(arquivoConfig, 'utf8'));
const servidor = createServer((_q, r) => r.end('<kml><Placemark><name>Da fonte</name><Point><coordinates>-50,-20</coordinates></Point></Placemark></kml>'));
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
let a;
try {
  a = await abrirPrograma();
  // Área de transferência simulada: a do sistema é da pessoa, e outros testes rodam ao mesmo tempo. Como no navegador, só copia logo depois de um clique ou tecla.
  await a.tela.js(`window.copiado='';document.execCommand=(c)=>{if(c!=='copy'||!navigator.userActivation.isActive)return false;window.copiado=document.activeElement.value;return true};0`);
  const clip = () => a.tela.js('window.copiado');
  const m = (type, x, y, o = {}) => a.tela.c('Input.dispatchMouseEvent', { type, x, y, ...o });
  const direito = async (x, y) => { await m('mouseMoved', x, y); await m('mousePressed', x, y, { button: 'right', buttons: 2, clickCount: 1 }); await m('mouseReleased', x, y, { button: 'right', clickCount: 1 }); await espera(250); };
  const menu = () => a.tela.js(`(()=>{const e=document.querySelector('.menu-globo');if(!e)return null;const r=e.getBoundingClientRect();return {itens:[...e.querySelectorAll('button')].map(b=>b.dataset.nome),foco:document.activeElement.dataset.nome,dentro:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,titulo:e.querySelector('p')?.textContent}})()`);
  // O menu pode demorar mais que a espera fixa com o computador ocupado: aguarda o item antes de clicar.
  const item = async (n) => { await ate(`item ${n}`, () => a.tela.js(`!!document.querySelector('.menu-globo [data-nome=${JSON.stringify(n)}]')`)); return a.tela.js(`(()=>{const b=document.querySelector('.menu-globo [data-nome=${JSON.stringify(n)}]');if(!b)throw Error('sem item ${n}');b.click()})()`, { userGesture: true }); };
  const tecla = async (key, code, vk, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await a.tela.c('Input.dispatchKeyEvent', { type, key, code, modifiers, windowsVirtualKeyCode: vk }); await espera(150); };
  const ctrl = (l, shift = false) => tecla(shift ? l : l.toLowerCase(), `Key${l}`, l.charCodeAt(0), shift ? 10 : 2);
  const existe = (s) => a.tela.js(`!!document.querySelector(${JSON.stringify(s)})`);
  const aviso = () => a.tela.js(`document.querySelector('.aviso-copia')?.textContent ?? ''`);
  const altitude = () => a.tela.js(`document.querySelector('.globo > footer .direita').textContent`);

  await a.tela.js(`window.f0=fetch;window.demora=200;window.fetch=(u,o)=>String(u).includes('nominatim')?new Promise(r=>setTimeout(()=>r(new Response(JSON.stringify({display_name:'Texto completo do lugar',address:{road:'Rua A',house_number:'1',city:'Recife','ISO3166-2-lvl4':'BR-PE',country_code:'br'}}))),window.demora)):f0(u,o);0`);
  // O voo da busca dura mais com o computador ocupado: só segue quando a câmera chegou e a altitude parou de mudar.
  const parada = async (lat) => { await ate('chegar', () => Math.abs(ler().camera.lat - lat) < 0.2); let antes; await ate('câmera parada', async () => { const agora = await altitude(); const igual = agora === antes; antes = agora; await espera(500); return igual; }); };
  const parte = (n) => !process.env.PARTE || process.env.PARTE === String(n); let x;
  await a.contem('Novo projeto'); await a.digitar('[name=nome]', 'Menus'); await a.clicar('Criar projeto'); await a.contem('Altitude da câmera'); await espera(500);
  if (parte(1)) {
  for (let i = 0; i < 6; i++) { await direito(700, 400); assert.ok(await menu(), 'o menu abre também enquanto o relevo entra'); await tecla('Escape', 'Escape', 27); }
  await espera(1000); await direito(700, 400); x = await menu();
  assert.deepEqual(x.itens, ['Criar marcador aqui', 'Copiar coordenadas', 'Copiar em outro formato…', 'Copiar endereço', 'Medir a partir daqui', 'Centralizar aqui']); await a.foto('20-menu');
  await tecla('ArrowDown', 'ArrowDown', 40); assert.equal((await menu()).foco, 'Copiar coordenadas'); await tecla('Escape', 'Escape', 27); assert.equal(await menu(), null);
  for (let i = 0; i < 3; i++) { await a.tela.js(`document.querySelector('[aria-label=Aproximar]').click()`); await espera(700); }
  await direito(1255, 700); assert.ok((await menu()).dentro); await m('mousePressed', 600, 300, { button: 'left', clickCount: 1 }); await m('mouseReleased', 600, 300, { button: 'left', clickCount: 1 }); await espera(150); assert.equal(await menu(), null);
  const antes = await altitude(); await m('mousePressed', 700, 300, { button: 'right', buttons: 2, clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await m('mouseMoved', 700, 300 + i * 12, { button: 'right', buttons: 2 }); await espera(20); }
  await m('mouseReleased', 700, 420, { button: 'right', clickCount: 1 }); await espera(1200); assert.equal(await menu(), null); assert.notEqual(await altitude(), antes);
  console.log('ok  menu do botão direito; arrastar continua sendo zoom');

  await direito(700, 400); await item('Copiar coordenadas'); await a.contem('Coordenadas copiadas'); const ponto = await clip(); assert.match(ponto, /^-?\d+\.\d{6}, -?\d+\.\d{6}$/);
  await direito(700, 400); await item('Copiar em outro formato…'); await espera(150); await a.foto('21-formatos');
  await a.tela.js(`document.querySelector('[data-formato=virgula]').click()`, { userGesture: true }); await espera(300); assert.match(await clip(), /^-?\d+,\d{6} -?\d+,\d{6}$/);
  const copiado = await clip(); await a.digitar('.busca input', '10 10'); await a.clicar('Ir'); await ate('longe', () => Math.abs(ler().camera.lat - 10) < 1, 25_000).catch(async (e) => { console.log('camera', ler().camera, 'campo', await a.tela.js(`document.querySelector('.busca input').value`), (await a.texto()).slice(-600)); await a.foto('longe'); throw e; });
  await a.digitar('.busca input', copiado); await a.clicar('Ir'); await espera(2500);
  const [lat, lon] = ponto.split(', ').map(Number); await ate('busca entende o copiado', () => Math.abs(ler().camera.lat - lat) < 0.2 && Math.abs(ler().camera.lon - lon) < 0.2);
  console.log(`ok  copiar coordenadas: ${ponto}`);
  if (process.env.REAL) {
    await a.digitar('.busca input', '-23,561400 -46,655900'); await a.clicar('Ir'); await espera(5000);
    await direito(782, 406); await item('Copiar endereço'); await ate('endereço real', async () => !(await a.texto()).includes('Procurando') && /ndereço/.test(await aviso())); console.log('    real:', await aviso()); await espera(1200);
  }
  await direito(700, 400); await item('Copiar endereço'); await a.contem('aproximado'); assert.match(await aviso(), /Rua A, 1, Recife - PE.*OpenStreetMap/); assert.equal(await clip(), 'Rua A, 1, Recife - PE');
  await a.tela.js('window.demora=6500;0'); await direito(720, 380); await item('Copiar endereço'); await ate('endereço lento', async () => (await aviso()).includes('Rua A'), 12_000);
  await a.tela.js(`window.copiado='x';0`); await a.tela.js(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Copiar')?.click()`, { userGesture: true }); await espera(300);
  if (await clip() === 'x') assert.fail('o botão Copiar não apareceu ou não copiou');
  console.log('ok  copiar endereço, rápido e lento');

  await a.tela.js('window.demora=2500;0'); await direito(690, 420); await item('Copiar endereço'); await direito(640, 380); await item('Copiar coordenadas'); await espera(300);
  const nova = await clip(); assert.match(nova, /^-?\d+\.\d{6}, /); await espera(3500); assert.equal(await clip(), nova, 'endereço atrasado não toma o lugar da cópia mais nova');
  await direito(660, 410); await item('Copiar endereço'); await a.contem('Procurando o endereço'); await a.clicar('Fechar'); await espera(3500); assert.equal(await clip(), nova, 'fechar o aviso cancela a busca'); assert.ok(!/aproximado/.test(await a.texto()));
  console.log('ok  endereço atrasado ou cancelado não é copiado');
  }

  if (parte(2)) {
  await a.tela.js('window.demora=2500;0'); await a.digitar('.busca input', '-14.2 -52.7'); await a.clicar('Ir'); await parada(-14.2);
  await direito(700, 400); await item('Criar marcador aqui'); await a.contem('Novo lugar'); await a.digitar('dialog[open] [name=nome]', 'Ponto A'); await a.clicar('Guardar'); await ate('marcador', () => ler().lugares.length === 1); 
  // O alfinete só pode ser clicado depois de desenhado sobre o relevo, e isso varia com a carga do computador.
  const criado = Date.now(); await ate('menu do marcador', async () => { await direito(700, 390); x = await menu(); if (x?.titulo === 'Ponto A') return true; await tecla('Escape', 'Escape', 27); }, 6000); console.log(`    marcador responde em ${Date.now() - criado} ms`);
  assert.deepEqual(x.itens.slice(-3), ['Editar', 'Ocultar', 'Remover']);
  await item('Editar'); await ate('ficha', () => existe('dialog[open] [name=nome]')); assert.equal(await a.tela.js(`document.querySelector('dialog[open] [name=nome]').value`), 'Ponto A'); await a.clicar('Cancelar');
  await direito(700, 390); await item('Ocultar'); await ate('oculto', () => !ler().lugares[0].visivel); await a.clicar('Desfazer'); await ate('volta', () => ler().lugares[0].visivel); await espera(500);
  await direito(700, 300); await item('Copiar endereço'); await direito(700, 390); await item('Remover'); await ate('removido', () => !ler().lugares.length); await espera(3000); await a.clicar('Desfazer'); await ate('desfeito', () => ler().lugares.length === 1);
  await direito(600, 450); await item('Medir a partir daqui'); assert.ok(await existe('.desenho')); await direito(800, 450); assert.equal(await menu(), null); await a.clicar('Fechar');
  const c0 = ler().camera.lon; await direito(1000, 300); await item('Centralizar aqui'); await ate('centralizar', () => ler().camera.lon !== c0);
  console.log('ok  criar, editar, ocultar, remover, medir e centralizar pelo menu');

  await a.clicar('Adicionar dados'); await a.tela.js(`document.querySelector('[name=modo][value=ligado]').click()`); await espera(100);
  await a.digitar('dialog[open] [name=endereco]', `http://127.0.0.1:${servidor.address().port}/a.kml`); await a.digitar('dialog[open] [name=nomeLigacao]', 'Fonte'); await a.clicar('Ligar'); await a.contem('Da fonte');
  await a.digitar('.busca input', '-20 -50'); await a.clicar('Ir'); await espera(3500);
  await direito(782, 392); x = await menu(); assert.equal(x.titulo, 'Da fonte'); assert.equal(x.itens.length, 6, 'dado ligado é só leitura'); await tecla('Escape', 'Escape', 27);
  const visiveis = () => [...ler().lugares, ...ler().ligacoes].map((l) => l.visivel); await a.tela.js(`document.querySelector('[name=todos]').click()`); await ate('desmarca com ligação', () => visiveis().length === 2 && visiveis().every((v) => !v)); assert.ok(!(await a.texto()).includes('Da fonte'));
  await a.clicar('Desfazer'); await ate('desfaz com ligação', () => visiveis().every(Boolean)); await a.contem('Da fonte'); console.log('ok  dados ligados: menu só leitura, marcar todos e desfazer');
  }

  if (parte(3)) {
  await tecla(',', 'Comma', 188, 2); await ate('configurações', () => existe('dialog.configuracoes[open]')); await a.tela.js(`document.querySelector('.configuracoes summary').click()`);
  const trocar = async (id, l) => { await a.tela.js(`(()=>{const b=document.querySelector('.atalhos li[data-id=${id}] .tecla');b.focus();b.click()})()`); await espera(100); await ctrl(l); return a.tela.js(`document.querySelector('.configuracoes [role=alert]').textContent`); };
  assert.match(await trocar('medir', 'M'), /já é usada/); await tecla('Escape', 'Escape', 27); assert.ok(await existe('dialog.configuracoes[open]')); assert.match(await trocar('medir', 'C'), /sistema/); await tecla('Escape', 'Escape', 27); assert.equal(await trocar('medir', 'K'), '');
  assert.equal(await a.tela.js(`(async()=>{const n=[...document.querySelectorAll('.configuracoes nav button')],r=[];for(const b of n){b.click();await new Promise(f=>setTimeout(f,80));const m=document.querySelector('.configuracoes nav [aria-current]');if(m!==b)r.push(b.textContent+' marcou '+m?.textContent)}return r.join('; ')})()`), '', 'o índice marca a seção clicada');
  await a.digitar('[name=fonte]', 'muito-grande'); await a.digitar('[name=separador]', 'ponto'); await a.tela.js(`document.querySelector('[name=copiarEndereco][value=completo]').click();document.querySelector('[name=copiarCoordenadas][value=gms]').click()`); await a.foto('22-config');
  await a.clicar('Fechar'); await ate('guardou', () => { const c = cfg(); return c.fonte === 'muito-grande' && c.separador === 'ponto' && c.copiarEndereco === 'completo' && c.copiarCoordenadas === 'gms' && c.atalhos.medir === 'Ctrl+K'; });
  await ctrl('K'); assert.ok(await existe('.desenho')); await tecla('Escape', 'Escape', 27);
  await ctrl('F'); await espera(150); await ctrl('K'); assert.equal(await existe('.desenho'), false, 'atalho não dispara em campo'); await a.tela.js('document.activeElement.blur()');
  await direito(700, 400); await item('Copiar coordenadas'); await espera(300); assert.match(await clip(), /° .*' .*" [NS]/); await m('mouseMoved', 760, 420); await ate('rodapé com ponto', async () => /-?\d+\.\d+°, /.test(await a.texto()));
  console.log('ok  atalhos, fonte e formatos nas configurações');

  await a.main.js(`(()=>{const j=${el}.BrowserWindow.getAllWindows()[0];j.unmaximize();j.setSize(940,620)})();0`); await espera(700); await a.foto('23-fonte-grande');
  assert.equal(await a.tela.js(`['.globo>header','.globo>footer','.lateral'].filter(s=>{const e=document.querySelector(s);return e.scrollWidth-e.clientWidth>1}).join()`), '', 'nada cortado no maior tamanho');
  await a.clicar('← Projetos'); await a.contem('Novo projeto'); await a.foto('24-inicio-grande');
  const pastas = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, nome: `Pasta ${i}`, pai: i % 10 ? `p${i - (i % 10)}` : null, visivel: true }));
  const lugares = Array.from({ length: 10_000 }, (_, i) => ({ id: `l${i}`, tipo: 'ponto', nome: `L${i}`, descricao: '', cor: '#FF5230', visivel: true, pasta: `p${i % 100}`, pontos: [[-60 + (i % 100) * 0.2, -25 + Math.floor(i / 100) * 0.2]] }));
  writeFileSync(arquivo, JSON.stringify({ ...ler(), pastas, lugares, ligacoes: [] }));
  await ate('recentes', () => existe('.recente')); await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('Pasta 0'); await espera(3000);
  const tempo = (acao) => a.tela.js(`(async()=>{const t=performance.now();${acao};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r))));return Math.round(performance.now()-t)})()`);
  const caixa = `document.querySelector('[name=todos]').click()`; const todos = (v) => () => ler().lugares.every((l) => l.visivel === v) && ler().pastas.every((p) => p.visivel === v);
  const des = await tempo(caixa); await ate('desmarcar', todos(false)); await a.clicar('Desfazer'); await ate('desfazer', todos(true));
  await ctrl('D', true); await ate('atalho desmarcar', todos(false)); const mar = await tempo(caixa); await ate('marcar', todos(true));
  const linhas = () => a.tela.js(`document.querySelectorAll('.lugares li').length`); const n0 = await linhas();
  await a.tela.js(`document.querySelector('[aria-label="Abrir todas as pastas"]').click()`); await ate('abrir', async () => (await linhas()) > n0 && !(await existe('.lugares [aria-expanded=false]'))); await a.tela.js(`document.querySelector('[aria-label="Fechar todas as pastas"]').click()`); await ate('fechar', async () => (await linhas()) === 10);
  assert.ok(des < 2000 && mar < 2000, `${des} e ${mar} ms`); console.log(`ok  10 mil lugares: desmarcar ${des} ms, marcar ${mar} ms, abrir e fechar pastas`);
  }
  assert.deepEqual(a.tela.erros, []);
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros); await a?.foto('falha-menus').catch(() => {}); process.exitCode = 1;
} finally {
  servidor.closeAllConnections(); servidor.close();
  await a?.encerrar().catch(() => a.p.kill()); await limpar();
}
