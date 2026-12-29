// Globo pelo teclado, desfazer e refazer, ícone do marcador, itens ocultos pela fonte, números na busca e nomes com
// caracteres de direção, no programa de verdade. PARTE=1 (teclado), 2 (desfazer e outros) ou 3 (avisos, desenho e direção) ou 4 (botões do topo e visão padrão) roda só aquela parte; sem PARTE, tudo.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { abrirPrograma, arquivo, ate, espera, ler, limpar } from './programa.mjs';

const servidor = createServer((_q, r) => r.end('<kml><Document><Placemark><name>Aberto</name><Point><coordinates>-50,-20</coordinates></Point></Placemark><Placemark><name>Escondido</name><visibility>0</visibility><Point><coordinates>-51,-21</coordinates></Point></Placemark></Document></kml>'));
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
let a;
try {
  a = await abrirPrograma();
  const js = (s) => a.tela.js(s);
  const m = (type, x, y, o = {}) => a.tela.c('Input.dispatchMouseEvent', { type, x, y, ...o });
  const CODIGOS = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Escape: 27, F10: 121, Tab: 9, '+': 187, '-': 189, z: 90, y: 89 };
  const tecla = async (key, modifiers = 0) => {
    const k = { key, code: key.length === 1 && /[a-z]/.test(key) ? `Key${key.toUpperCase()}` : key, modifiers, windowsVirtualKeyCode: CODIGOS[key] };
    for (const type of ['rawKeyDown', 'keyUp']) await a.tela.c('Input.dispatchKeyEvent', { type, ...k });
    await espera(150);
  };
  const SHIFT = 8, CTRL = 2;
  const desfazer = () => tecla('z', CTRL), refazer = () => tecla('y', CTRL);
  const existe = (s) => js(`!!document.querySelector(${JSON.stringify(s)})`);
  const aviso = () => js(`[...document.querySelectorAll('.aviso:not(.aviso-copia)')].map(e=>e.textContent).join(' ')`);
  const camera = () => ler().camera;
  const mudou = async (acao, f, oque) => { const antes = camera(); await acao(); await ate(oque, () => f(camera(), antes), 8000); };
  const menuEditar = async () => { await a.clicar('Editar'); await espera(100); const r = await js(`[...document.querySelectorAll('.itens button')].map(b=>[b.textContent.replace(/^✓/,''),b.disabled])`); await a.clicar('Editar'); return r; };
  const parte = (n) => !process.env.PARTE || process.env.PARTE === String(n);

  await a.contem('Novo projeto'); await a.digitar('[name=nome]', 'Teclado'); await a.clicar('Criar projeto'); await a.contem('Altitude da câmera'); await espera(1500);

  if (parte(1)) {
  // Tab chega ao globo, com contorno à vista.
  await js(`document.querySelector('.ferramentas button:last-of-type').focus()`); await tecla('Tab'); await espera(150);
  for (let i = 0; i < 6 && !(await js(`document.activeElement.classList.contains('cena')`)); i++) await tecla('Tab');
  assert.ok(await js(`document.activeElement.classList.contains('cena')`), 'Tab chega ao globo'); assert.ok(await existe('.foco-do-globo')); await a.foto('tec-1-foco');
  await mudou(() => tecla('ArrowUp'), (c, v) => c.lat > v.lat + 0.5, 'seta para cima anda para o norte');
  await mudou(() => tecla('ArrowDown'), (c, v) => c.lat < v.lat - 0.5, 'seta para baixo');
  await mudou(() => tecla('ArrowRight'), (c, v) => c.lon > v.lon + 0.5, 'seta para a direita vai para o leste');
  await mudou(() => tecla('ArrowLeft'), (c, v) => c.lon < v.lon - 0.5, 'seta para a esquerda');
  await mudou(() => tecla('+'), (c, v) => c.altura < v.altura * 0.8, 'mais aproxima');
  await mudou(() => tecla('-'), (c, v) => c.altura > v.altura * 1.2, 'menos afasta');
  for (let i = 0; i < 9; i++) await tecla('+'); // de perto: os ângulos da câmera são os do chão
  await espera(1500);
  await mudou(() => tecla('ArrowUp', SHIFT), (c, v) => c.inclinacao > v.inclinacao + 5, 'Shift+cima levanta o olhar');
  await mudou(() => tecla('ArrowRight', SHIFT), (c, v) => Math.abs(((c.direcao - v.direcao + 360) % 360) - 10) < 3, 'Shift+direita gira');
  // Com a tela virada para o leste, "para cima" anda para o leste.
  for (let i = 0; i < 8; i++) await tecla('ArrowRight', SHIFT);
  await espera(1800); // a última volta gravada antes de medir
  await mudou(() => tecla('ArrowUp'), (c, v) => c.lon > v.lon + 0.1 && Math.abs(c.lat - v.lat) < Math.abs(c.lon - v.lon), 'anda na direção em que a tela está virada');
  await espera(1800);
  await mudou(() => tecla('ArrowDown', SHIFT), (c, v) => c.inclinacao < v.inclinacao - 5, 'Shift+baixo');
  for (let i = 0; i < 9; i++) await tecla('ArrowUp', SHIFT);
  await ate('quase no horizonte', () => camera().inclinacao > -20);
  for (let i = 0; i < 9; i++) await tecla('ArrowDown', SHIFT);
  await ate('de cima outra vez', () => camera().inclinacao < -88);
  for (let i = 0; i < 9; i++) await tecla('-'); // do alto, a inclinação também avança a cada tecla
  await espera(1500);
  for (let i = 0; i < 6; i++) await tecla('ArrowUp', SHIFT);
  await ate('inclina do alto', () => camera().inclinacao > -75);
  await a.foto('tec-9-inclinado');
  console.log('ok  D-016: mover, aproximar, girar e inclinar pelo teclado', JSON.stringify(camera()));

  await tecla('F10', SHIFT); await ate('menu pelo teclado', () => existe('.menu-globo'));
  assert.equal(await js('document.activeElement.dataset.nome'), 'Criar marcador aqui'); await a.foto('tec-2-menu');
  await tecla('Escape'); assert.equal(await existe('.menu-globo'), false); assert.ok(await js(`document.activeElement.classList.contains('cena')`), 'o foco volta ao globo');
  console.log('ok  D-108: Shift+F10 abre o menu no centro e Esc devolve o foco');

  // Em campos e com janela aberta, as teclas não são do globo.
  await espera(1500); const parado = camera();
  await js(`document.querySelector('.busca input').focus()`); await tecla('ArrowUp'); await tecla('+'); await tecla('F10', SHIFT); assert.equal(await existe('.menu-globo'), false);
  await a.clicar('Adicionar mapa'); await espera(200); await tecla('ArrowUp'); await tecla('ArrowLeft'); await tecla('Escape'); await espera(1500);
  assert.deepEqual([camera().lat, camera().lon, camera().altura], [parado.lat, parado.lon, parado.altura]);
  await m('mousePressed', 700, 400, { button: 'left', clickCount: 1 }); await m('mouseReleased', 700, 400, { button: 'left', clickCount: 1 }); await espera(200);
  assert.ok(await js(`document.activeElement.classList.contains('cena')`), 'clicar no globo leva o foco'); assert.equal(await existe('.foco-do-globo'), false, 'sem contorno no clique');
  await mudou(() => tecla('ArrowUp'), (c, v) => c.lat !== v.lat || c.lon !== v.lon, 'setas depois do clique');
  console.log('ok  D-016: teclas não saem de campos nem de janelas');
  }

  if (parte(2)) {
  assert.deepEqual(await menuEditar(), [['Desfazer', true], ['Refazer', true]]);
  // Marcador com ícone e nome com caractere que inverteria o aviso.
  await a.clicar('Marcador'); await m('mousePressed', 700, 400, { button: 'left', clickCount: 1 }); await m('mouseReleased', 700, 400, { button: 'left', clickCount: 1 });
  await a.contem('Novo lugar'); await a.digitar('dialog[open] [name=nome]', 'Casa\u202e azul'); await js(`document.querySelector('dialog[open] [name=icone][value=casa]').click()`); await espera(150);
  await a.contem('Escolhido: Casa'); await a.foto('tec-3-icones'); await a.clicar('Guardar'); await ate('ícone gravado', () => ler().lugares[0]?.icone === 'casa');
  assert.equal(await js(`document.querySelector('.lugares .ir').textContent`), 'Casa azul', 'na lista, sem inverter');
  await espera(2000); await a.foto('tec-4-alfinete');
  await a.clicar('Arquivo'); await a.clicar('Voltar aos projetos'); await a.contem('Novo projeto'); await ate('recente', () => existe('.recente')); await js(`document.querySelector('.recente').click()`); await a.contem('Altitude da câmera'); await espera(1000);
  assert.equal(ler().lugares[0].icone, 'casa'); assert.deepEqual((await menuEditar()).map((x) => x[1]), [true, true], 'o histórico não passa de uma abertura para outra');
  const rotulo = (r) => js(`document.querySelector('[aria-label=${JSON.stringify(r)}]').click()`);
  await rotulo('Editar Casa\u202e azul'); await js(`document.querySelector('dialog[open] [name=icone][value=padrao]').click()`); await a.clicar('Guardar'); await ate('padrão apaga o campo', () => !('icone' in ler().lugares[0]));
  await desfazer(); await ate('volta o ícone', () => ler().lugares[0].icone === 'casa');
  await refazer(); await ate('refaz', () => !('icone' in ler().lugares[0]));
  console.log('ok  D-015: escolher, gravar, reabrir, voltar ao padrão e desfazer');

  await js(`document.querySelector('[aria-label^="Mostrar Casa"]').click()`); await ate('ocultar', () => !ler().lugares[0].visivel);
  assert.equal((await menuEditar())[0][0], 'Desfazer: ocultar “Casa azul”Ctrl+Z'.replace('Ctrl+Z', ''));
  await rotulo('Editar Casa\u202e azul'); await a.clicar('Guardar'); await espera(200); assert.match((await menuEditar())[0][0], /ocultar/, 'guardar sem mudar não é um passo');
  await rotulo('Editar Casa\u202e azul'); await a.clicar('Remover'); await a.contem('foi removido'); assert.equal(await aviso().then((t) => t.includes('\u202e')), false); assert.match(await aviso(), /“Casa azul” foi removido/); await a.foto('tec-5-aviso');
  await desfazer(); await ate('volta o lugar', () => ler().lugares.length === 1); assert.match(await aviso(), /^Desfeito: remover “Casa azul”\./); assert.ok(!(await aviso()).includes('Desfazer'), 'o aviso antigo saiu');
  await refazer(); await ate('refaz a remoção', () => ler().lugares.length === 0);
  await desfazer(); await desfazer(); await ate('mostra de novo', () => ler().lugares.length === 1 && ler().lugares[0].visivel);
  console.log('ok  D-025 e D-108: lugares, descrição no menu e no aviso');

  // Arrastar a opacidade é um passo só.
  const r = await js(`(()=>{const e=document.querySelector('[aria-label^="Opacidade"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.left,r.width,r.top+r.height/2]})()`);
  await m('mouseMoved', r[0] + r[1] - 3, r[2]); await m('mousePressed', r[0] + r[1] - 3, r[2], { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 9; i >= 3; i--) { await m('mouseMoved', r[0] + r[1] * i / 10, r[2], { button: 'left', buttons: 1 }); await espera(150); }
  await m('mouseReleased', r[0] + r[1] * 0.3, r[2], { button: 'left', clickCount: 1 }); await ate('opacidade', () => ler().mapas[0].alfa < 0.5);
  await desfazer(); await ate('um passo', () => ler().mapas[0].alfa === 1);
  await refazer(); await ate('refaz opacidade', () => ler().mapas[0].alfa < 0.5);
  // Nome do projeto e Ctrl+Z dentro do campo.
  await js(`document.querySelector('[aria-label="Configurações do projeto"]').click()`); await espera(200);
  await a.digitar('dialog[open] input', 'Teclado 2'); await a.digitar('dialog[open] input', 'Teclado 23'); await desfazer(); await espera(1200); assert.notEqual(ler().nome, 'Teclado', 'com janela aberta, o projeto não é desfeito');
  await a.clicar('Concluir'); await ate('nome', () => ler().nome.startsWith('Teclado 2')); await desfazer(); await ate('nome desfeito em um passo', () => ler().nome === 'Teclado');
  await js(`document.querySelector('.busca input').focus()`); const antes = JSON.stringify(ler().mapas); await desfazer(); await espera(1200); assert.equal(JSON.stringify(ler().mapas), antes, 'no campo, Ctrl+Z é do campo'); await js('document.activeElement.blur()');
  await a.clicar('Editar'); await a.foto('tec-6-menu'); await a.clicar('Editar');
  console.log('ok  D-025: opacidade, nome e campos de texto');

  // D-107
  await a.digitar('.busca input', '12345'); await a.clicar('Ir'); await a.contem('Não reconheci esses números.'); await a.contem('01310-100'); await a.foto('tec-7-numeros'); await a.digitar('.busca input', '');
  console.log('ok  D-107: número solto tem aviso');

  // D-103
  await a.clicar('Adicionar dados'); await js(`document.querySelector('[name=modo][value=ligado]').click()`); await espera(100);
  await a.digitar('dialog[open] [name=endereco]', `http://127.0.0.1:${servidor.address().port}/a.kml`); await a.digitar('dialog[open] [name=nomeLigacao]', 'Fonte'); await a.clicar('Ligar'); await a.contem('Há itens ocultos pela própria fonte');
  const todos = () => js(`(()=>{const c=document.querySelector('[name=todos]');return [c.checked,c.indeterminate]})()`);
  assert.deepEqual(await todos(), [false, true]);
  const fonte = () => js(`[...document.querySelectorAll('.ligacao input:disabled')].map(e=>[e.getAttribute('aria-label'),e.checked])`);
  assert.deepEqual(await fonte(), [['Aberto: mostrado pela fonte', true], ['Escondido: oculto pela fonte', false]]); await a.foto('tec-8-fonte');
  await js(`document.querySelector('[name=todos]').click()`); await ate('desmarca', () => !ler().ligacoes[0].visivel && !ler().lugares[0].visivel);
  await js(`document.querySelector('[name=todos]').click()`); await ate('marca', () => ler().ligacoes[0].visivel && ler().lugares[0].visivel);
  await espera(500); assert.deepEqual(await todos(), [false, true]); assert.deepEqual((await fonte()).map((x) => x[1]), [true, false], 'o oculto pela fonte continua oculto');
  console.log('ok  D-103: marcar todos respeita a fonte');

  // 10 mil lugares.
  await a.clicar('← Projetos'); await a.contem('Novo projeto');
  const pastas = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, nome: `Pasta ${i}`, pai: i % 10 ? `p${i - (i % 10)}` : null, visivel: true }));
  const lugares = Array.from({ length: 10_000 }, (_, i) => ({ id: `l${i}`, tipo: 'ponto', nome: `L${i}`, descricao: 'x'.repeat(200), cor: '#FF5230', visivel: true, pasta: `p${i % 100}`, pontos: [[-60 + (i % 100) * 0.2, -25 + Math.floor(i / 100) * 0.2]], ...(i % 2 && { icone: 'estrela' }) }));
  writeFileSync(arquivo, JSON.stringify({ ...ler(), pastas, lugares, ligacoes: [] }));
  await ate('recentes', () => existe('.recente')); await js(`document.querySelector('.recente').click()`); await a.contem('Pasta 0'); await espera(4000);
  const tempo = (acao) => js(`(async()=>{const t=performance.now();${acao};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r))));return Math.round(performance.now()-t)})()`);
  const atalho = (k) => `document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',ctrlKey:true,bubbles:true,cancelable:true}))`;
  const tudo = (v) => () => ler().lugares.every((l) => l.visivel === v);
  const t = [await tempo(`document.querySelector('[name=todos]').click()`)]; await ate('desmarcar', tudo(false));
  t.push(await tempo(atalho('z'))); await ate('desfazer', tudo(true)); t.push(await tempo(atalho('y'))); await ate('refazer', tudo(false)); await desfazer(); await ate('volta', tudo(true));
  await js(`document.querySelector('[aria-label="Editar pasta Pasta 0"]').click()`); await a.clicar('Remover pasta e conteúdo'); await ate('remover', () => ler().lugares.length === 9000);
  assert.match((await menuEditar())[0][0], /remover a pasta “Pasta 0”/);
  t.push(await tempo(atalho('z'))); await ate('pasta de volta', () => ler().lugares.length === 10_000 && ler().pastas.length === 100);
  assert.ok(t.every((x) => x < 3000), t.join()); console.log(`ok  10 mil lugares: desmarcar ${t[0]} ms, desfazer ${t[1]} ms, refazer ${t[2]} ms, desfazer a remoção de pasta ${t[3]} ms`);
  }
  if (parte(3)) {
  const passo = async () => (await menuEditar()).map((x) => x[0].replace(/Ctrl\+[ZY]$/, ''));
  const soltar = async () => { await m('mousePressed', 700, 400, { button: 'left', clickCount: 1 }); await m('mouseReleased', 700, 400, { button: 'left', clickCount: 1 }); await espera(200); };
  await a.clicar('Marcador'); await soltar(); await a.contem('Novo lugar'); await a.digitar('dialog[open] [name=nome]', 'Poço'); await a.clicar('Guardar'); await ate('lugar', () => ler().lugares.length === 1);
  const remover = async () => { await js(`document.querySelector('[aria-label="Editar Poço"]').click()`); await a.clicar('Remover'); await a.contem('foi removido'); await ate('removido', () => !ler().lugares.length); };
  const noAviso = () => js(`document.querySelector('.aviso:not(.aviso-copia) button').click()`);
  await remover(); await noAviso(); await ate('volta', () => ler().lugares.length === 1);
  assert.deepEqual(await passo(), ['Desfazer: adicionar “Poço”', 'Refazer: remover “Poço”']);
  await refazer(); await ate('Ctrl+Y refaz a remoção', () => !ler().lugares.length); await desfazer(); await ate('volta outra vez', () => ler().lugares.length === 1);
  await remover(); await js(`[...document.querySelectorAll('.lateral label')].find(l=>l.textContent==='Relevo 3D').querySelector('input').click()`); await ate('relevo', () => ler().relevo === false);
  await noAviso(); await ate('só o lugar volta', () => ler().lugares.length === 1); await espera(1200); assert.equal(ler().relevo, false);
  console.log('ok  D-207: Desfazer do aviso');

  const projeto = () => { const { camera: _, ...p } = ler(); return JSON.stringify(p); };
  for (const ferramenta of ['Marcador', 'Caminho']) {
    await a.clicar(ferramenta); await espera(150); const antes = projeto();
    await desfazer(); await refazer(); await espera(1200); assert.equal(projeto(), antes, `${ferramenta} sem pontos`);
    assert.deepEqual(await js(`(()=>{[...document.querySelectorAll('.menu [data-grupo]')].find(b=>b.textContent==='Editar').click();return new Promise(ok=>setTimeout(()=>{ok([...document.querySelectorAll('.itens button')].slice(0,2).map(b=>b.disabled));[...document.querySelectorAll('.menu [data-grupo]')].find(b=>b.textContent==='Editar').click()},100))})()`), [true, true]);
    await a.clicar('Cancelar');
  }
  await a.clicar('Caminho'); await soltar(); await m('mousePressed', 800, 450, { button: 'left', clickCount: 1 }); await m('mouseReleased', 800, 450, { button: 'left', clickCount: 1 }); await a.contem('Distância');
  const antes = projeto(); await a.clicar('Editar'); await espera(100); assert.equal(await js(`document.querySelector('.itens button').textContent`), 'Desfazer: último ponto'); await js(`document.querySelector('.itens button').click()`);
  await ate('tirou um ponto', async () => !(await a.texto()).includes('Distância')); await desfazer(); await desfazer(); await espera(1200); assert.equal(projeto(), antes); await a.clicar('Cancelar');
  console.log('ok  D-207: com desenho, desfazer só mexe nos pontos');

  // Levar a opacidade e voltar sem soltar não deixa passo.
  const rotulos = await passo();
  const r = await js(`(()=>{const e=document.querySelector('[aria-label^="Opacidade"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.left,r.width,r.top+r.height/2]})()`);
  const fim = r[0] + r[1] - 2;
  await m('mouseMoved', fim, r[2]); await m('mousePressed', fim, r[2], { button: 'left', buttons: 1, clickCount: 1 });
  for (const x of [0.7, 0.4, 0.7]) { await m('mouseMoved', r[0] + r[1] * x, r[2], { button: 'left', buttons: 1 }); await espera(150); }
  await m('mouseMoved', fim + 1, r[2], { button: 'left', buttons: 1 }); await espera(150); await m('mouseReleased', fim + 1, r[2], { button: 'left', clickCount: 1 }); await espera(1200);
  assert.equal(ler().mapas[0].alfa, 1); assert.deepEqual(await passo(), rotulos);
  console.log('ok  D-210: opacidade que volta não deixa passo');

  // Nome e endereço com comando de direção nas duas janelas de aviso.
  const limpos = () => js(`(()=>{const t=document.querySelector('dialog[open]').innerText;return [/[\u202a-\u202e]/.test(t),t]})()`);
  await a.clicar('← Projetos'); await a.contem('Novo projeto');
  writeFileSync(arquivo, JSON.stringify({ ...ler(), ligacoes: [{ id: 'x', nome: 'Rio\u202e Azul', url: 'http://192.168.77.9/\u202egnp.kml?token=abc123', intervalo: 0, visivel: true }] }));
  await ate('recentes', () => existe('.recente')); await js(`document.querySelector('.recente').click()`); await a.contem('quer acessar a sua rede');
  let [sujo, texto] = await limpos(); assert.equal(sujo, false); assert.match(texto, /\/%E2%80%AEgnp\.kml/); await a.foto('tec-10-rede');
  await a.clicar('Abrir sem acessar'); await a.contem('Altitude da câmera'); await espera(500);
  await a.clicar('Arquivo'); await a.clicar('Exportar lugares em KML…'); await a.contem('senha ou chave');
  [sujo, texto] = await limpos(); assert.equal(sujo, false); assert.match(texto, /Rio Azul/); assert.match(texto, /\/%E2%80%AEgnp\.kml/); await a.foto('tec-11-segredo'); await a.clicar('Cancelar');
  console.log('ok  D-209: avisos sem inversão, endereço codificado');
  }
  if (parte(4)) {
  const clicar = (rotulo) => js(`(()=>{const b=document.querySelector('[aria-label="${rotulo}"]');b.focus();b.click()})()`).then(() => espera(400));
  const aberta = () => js(`[...document.querySelectorAll('dialog[open]')].map(d=>d.getAttribute('aria-label'))`);
  await clicar('Configurações do programa'); assert.deepEqual(await aberta(), ['Configurações do GloboLivre']); await a.clicar('Fechar').catch(() => a.clicar('Concluir')); await espera(300);
  await clicar('Configurações do projeto'); assert.deepEqual(await aberta(), ['Configurações do projeto']);
  assert.ok(!(await js(`document.querySelector('dialog[open]').innerText`)).includes('Configurações do programa')); await a.clicar('Concluir'); await espera(200);
  assert.deepEqual(await js(`[...document.querySelectorAll('.ferramentas button')].slice(-2).map(b=>b.textContent)`), ['Projeto', 'Programa']); await a.foto('tec-12-topo');
  console.log('ok  D-195: programa e projeto têm botões próprios no topo');

  // D-198: a versão ao lado do botão, também na janela pequena com a maior fonte.
  await a.main.js(`(()=>{const j=process.mainModule.require('electron').BrowserWindow.getAllWindows()[0];j.unmaximize();j.setSize(940,620)})();0`);
  await js(`document.documentElement.style.setProperty('--f','1.3')`); await espera(300);
  await clicar('Configurações do programa'); await a.clicar('Atualizações'); await espera(300);
  const versao = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  assert.ok(await js(`(()=>{const d=document.querySelector('.atualizacoes'),b=d.querySelector('button').getBoundingClientRect(),s=d.querySelector('.procurar span'),r=s.getBoundingClientRect();return s.textContent==='Versão atual: ${versao}'&&r.width>0&&r.bottom<=innerHeight&&r.right<=innerWidth&&s.scrollWidth<=s.clientWidth+1&&(r.left>=b.right||r.top>=b.bottom)})()`));
  await a.foto('tec-16-versao'); await a.clicar('Fechar'); await js(`document.documentElement.style.setProperty('--f','1')`); await espera(200);
  console.log('ok  D-198: versão ao lado de Procurar atualizações');

  const inicio = ler().inicio, menu = async () => JSON.stringify(await menuEditar());
  assert.ok(Math.abs(inicio.lat + 15) < 0.01 && Math.abs(inicio.lon + 52) < 0.01, 'o projeto guarda onde começou');
  const longe = async () => { await js(`document.querySelector('.cena').focus()`); for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await tecla(k); await clicar('Aproximar'); await clicar('Inclinar'); await espera(2500); assert.ok(Math.abs(ler().camera.lon - inicio.lon) > 1); };
  const voltou = () => ate('visão padrão', () => { const c = ler().camera; return Math.abs(c.lat - inicio.lat) < 0.01 && Math.abs(c.lon - inicio.lon) < 0.01 && Math.abs(c.altura / inicio.altura - 1) < 0.01 && Math.min(c.direcao % 360, 360 - (c.direcao % 360)) < 0.2 && c.inclinacao < -89; }, 15_000);
  const historico = await menu();
  await longe(); await clicar('Visão padrão'); await voltou(); await a.foto('tec-13-visao-padrao');
  await longe(); await a.clicar('Ver'); await a.clicar('Visão padrão'); await voltou();
  assert.equal(await menu(), historico, 'não entra no desfazer'); assert.deepEqual(ler().inicio, inicio);
  // Projeto antigo, sem o campo: volta à visão do Brasil, de qualquer lugar.
  await a.clicar('← Projetos'); await a.contem('Novo projeto');
  const { inicio: _, ...antigo } = ler(); writeFileSync(arquivo, JSON.stringify({ ...antigo, camera: { lon: 10, lat: 40, altura: 80_000, direcao: 120, inclinacao: -30 } }));
  await ate('recentes', () => existe('.recente')); await js(`document.querySelector('.recente').click()`); await a.contem('Altitude da câmera'); await espera(1500);
  await clicar('Visão padrão'); await voltou(); assert.equal(ler().inicio, undefined);
  console.log('ok  D-200: visão padrão pelo botão e pelo menu, projeto antigo e histórico');

  // D-205: uma falha de desenho provocada vira aviso em palavras comuns.
  await js(`(()=>{window.avisados=[];new MutationObserver(()=>{const t=document.querySelector('.avisos')?.innerText;if(t)avisados.push(t)}).observe(document.body,{subtree:true,childList:true,characterData:true})})()`);
  const falhar = () => js(`(()=>{const p=WebGL2RenderingContext.prototype,o=p.clear;p.clear=function(){p.clear=o;throw new RangeError('Array buffer allocation failed')}})()`).then(() => clicar('Aproximar'));
  const avisado = (t) => ate(`aviso "${t}"`, () => js(`avisados.some(x=>x.includes(${JSON.stringify(t)}))`));
  await falhar(); await avisado('O desenho do globo falhou e foi refeito. Nada do seu projeto foi perdido.'); await espera(2000);
  await falhar(); await avisado('pode não estar mostrando tudo'); await a.contem('pode não estar mostrando tudo'); await espera(1500); await a.foto('tec-15-falha-parcial');
  assert.ok(!(await a.texto()).match(/Rendering|RangeError/));
  a.tela.erros.length = 0; // os erros provocados
  console.log('ok  D-205: avisos de falha no desenho');

  // Globo que não sabe dizer onde está a câmera: a edição é gravada e a pessoa sai sem pergunta.
  const antesCamera = ler().camera, relevo = ler().relevo;
  await js(`(()=>{const e=document.querySelector('.cena');let f=e[Object.keys(e).find(k=>k.startsWith('__reactFiber'))];
    for(;f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){const g=h.memoizedState?.current;if(g&&typeof g.irPara==='function'){g.camera=()=>{throw new Error('globo quebrado')};window.quebrado=true}}})()`);
  assert.ok(await js('window.quebrado'));
  await js(`window.perguntas=0;window.confirm=()=>{perguntas++;return false}`);
  await js(`[...document.querySelectorAll('.lateral label')].find(l=>l.textContent==='Relevo 3D').querySelector('input').click();[...document.querySelectorAll('button')].find(b=>b.textContent==='← Projetos').click()`);
  await a.contem('Novo projeto'); assert.equal(await js('perguntas'), 0); assert.equal(ler().relevo, !relevo); assert.deepEqual(ler().camera, antesCamera);
  console.log('ok  falha ao ler a câmera não impede de gravar e sair');
  }
  assert.deepEqual(a.tela.erros, []);
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros); await a?.foto('falha-teclado').catch(() => {}); process.exitCode = 1;
} finally {
  servidor.closeAllConnections(); servidor.close();
  await a?.encerrar().catch(() => a.p.kill()); await limpar();
}
