// Catálogo de mapas no programa de verdade. O catálogo e o WMS são simulados; no fim há uma busca real por "sentinel"
// (GLOBOLIVRE_SEM_REDE=1 pula essa parte).
import assert from 'node:assert/strict';
import { abrirPrograma, ate, espera, ler, limpar } from './programa.mjs';

const el = `process.mainModule.require('electron')`;
const D = 'dialog.adicionar-mapa';
const guardados = () => a.tela.js('window.globolivre.favoritos()');
let a, js;

/** Troca o catálogo e o download de capacidades por respostas inventadas, e anota os pedidos feitos à rede. */
const simular = () => a.main.js(`(()=>{
  const {net,ipcMain,session}=${el};
  globalThis.pedidos=[]; globalThis.modo='ok'; globalThis.real=net.fetch.bind(net); globalThis.status=[];
  session.defaultSession.webRequest.onSendHeaders({urls:['http://*/*','https://*/*']},(d)=>pedidos.push(d.url));
  session.defaultSession.webRequest.onResponseStarted({urls:['http://*/*','https://*/*']},(d)=>status.push([d.url,d.statusCode]));
  const area='SRID=4326;POLYGON ((-46.8 -24, -46.3 -24, -46.3 -23.3, -46.8 -23.3, -46.8 -24))';
  const itens={
    1:{name:'Exemplo: Ortofoto <b>nova</b>',type:'tms',epsg:3857,url:'https://example.org/a/{z}/{x}/{y}.png',license_name:'CC BY 4.0',license_url:'https://example.org/licenca',terms_of_use_url:'https://example.org/termos',copyright_text:'Prefeitura de Exemplo',desc:'Fotos aéreas. <img src=x onerror=alert(1)>',extent:area},
    2:{name:'Exemplo: Ciclovias',type:'tms',epsg:3857,url:'https://example.com/b/{z}/{x}/{y}.png',copyright_text:'Coletivo Exemplo'},
    3:{name:'Exemplo: Desenhos',type:'wfs'},
    4:{name:'Exemplo: Outra projeção',type:'tms',epsg:4326,url:'https://example.org/d/{z}/{x}/{y}.png'},
    5:{name:'Exemplo: Serviço WMS',type:'wms',epsg:3857,url:'https://example.org/wms',layers:'fotos',license_name:'ODbL'},
    6:{name:'Exemplo: Página dois',type:'tms',epsg:3857,url:'https://example.org/f/{z}/{x}/{y}.png'},
  };
  const ficha=(id)=>({id:Number(id),cumulative_status:id==='2'?'failed':'works',...(itens[id]??{name:'Mapa gerado '+id,type:'tms',epsg:3857,url:'https://example.org/g'+id+'/{z}/{x}/{y}.png'})});
  const json=(v)=>new Response(JSON.stringify(v),{status:200});
  net.fetch=async(url,o)=>{
    const u=new URL(url);
    if(u.hostname!=='qms.nextgis.com') return real(url,o);
    pedidos.push(url);
    if(modo==='lentofalha'){ await new Promise((ok)=>setTimeout(ok,1500)); throw new Error('net::ERR_TIMED_OUT'); }
    if(modo==='offline') throw new Error('net::ERR_INTERNET_DISCONNECTED');
    if(modo==='lento') await new Promise((ok,no)=>{const t=setTimeout(ok,6000);o.signal.addEventListener('abort',()=>{clearTimeout(t);no(new Error('abortado'))})});
    const id=/geoservices\\/(\\d+)\\//.exec(u.pathname)?.[1];
    if(id&&modo==='preso') await new Promise((ok,no)=>{const t=setTimeout(ok,1500);o.signal.addEventListener('abort',()=>{clearTimeout(t);no(new Error('abortado'))})});
    if(id) return modo==='falha'?new Response('x',{status:500}):json(ficha(id));
    const t=u.searchParams.get('search');
    if(t===null){
      const tipo=u.searchParams.get('type'), de=Number(u.searchParams.get('offset')), n=Number(u.searchParams.get('limit')), total=tipo==='tms'?1000:114;
      if(modo==='parcial'&&tipo==='tms'&&de===400) return new Response('x',{status:500});
      return json({count:total,results:Array.from({length:Math.max(0,Math.min(n,total-de))},(_,i)=>({id:(tipo==='tms'?1000:5000)+de+i,name:'Mapa '+tipo+' '+(de+i+1),type:tipo,cumulative_status:'works'}))});
    }
    if(t==='nada') return json({count:0,results:[]});
    return json({count:25,results:(u.searchParams.get('offset')==='0'?['1','2','3','4','5']:['6']).map(ficha)});
  };
  const xml='<?xml version="1.0" encoding="UTF-8"?><WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink"><Service><Name>WMS</Name><Title>Teste</Title><Fees>Uso pago por empresas</Fees><AccessConstraints>Citar o Instituto de Exemplo</AccessConstraints></Service><Capability><Request><GetMap><Format>image/png</Format><DCPType><HTTP><Get><OnlineResource xlink:href="https://example.org/wms?"/></Get></HTTP></DCPType></GetMap></Request><Layer><Title>Raiz</Title><CRS>EPSG:3857</CRS><Layer><Name>fotos</Name><Title>Fotos</Title></Layer></Layer></Capability></WMS_Capabilities>';
  globalThis.baixados=[];
  ipcMain.removeHandler('baixar');
  globalThis.atraso=0;
  ipcMain.handle('baixar',async(_e,url,origem)=>{baixados.push([url,origem]);await new Promise((ok)=>setTimeout(ok,atraso));return {url,bytes:new TextEncoder().encode(xml).buffer}});
})();0`);
const pedidos = (parte) => a.main.js(`pedidos.filter(u=>u.includes(${JSON.stringify(parte)})).length`);
const tema = (t) => a.main.js(`${el}.nativeTheme.themeSource='${t}';0`);
const janela = (w, h, f) => a.main.js(`(()=>{const j=${el}.BrowserWindow.getAllWindows()[0];j.unmaximize();j.setSize(${w},${h})})();0`)
  .then(() => js(`document.documentElement.style.setProperty('--f','${f}')`)).then(() => espera(500));
const modo = (m) => a.main.js(`modo='${m}';0`);
const CODIGOS = { Enter: 13, ' ': 32, Escape: 27, ArrowDown: 40, Tab: 9 };
async function tecla(key) {
  const k = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: CODIGOS[key] }, text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
  await a.tela.c('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...k, text });
  await a.tela.c('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  await espera(150);
}
const no = () => js(`document.querySelector('${D}').innerText`);
const tem = (t) => ate(`texto "${t}" na janela`, async () => (await no()).includes(t));
const abrir = async () => { await js(`(()=>{const b=[...document.querySelectorAll('.lateral button')].find(b=>b.textContent==='Adicionar mapa');b.focus();b.click()})()`); await ate('janela', () => js(`document.querySelector('${D}').open`)); await espera(150); };
const aberta = () => js(`document.querySelector('${D}').open`);
const linhas = () => js(`[...document.querySelectorAll('${D} .cat-lista .cat-item')].map(l=>l.querySelector('span').innerText.replace(/\\n/g,' | '))`);
const escolher = (nome) => js(`[...document.querySelectorAll('${D} .cat-item')].find(l=>l.innerText.includes(${JSON.stringify(nome)})).querySelector('input').click()`);
const titulo = () => js(`document.querySelector('${D} .cat-detalhe h3')?.textContent`);
const principal = () => js(`(()=>{const b=document.querySelector('${D} .cat-acoes .principal');return b&&[b.textContent,b.disabled]})()`);
const pronto = (t) => ate(`botão ${t}`, async () => (await principal())?.[0] === t);
const foco = () => js(`(()=>{const e=document.activeElement;return e.tagName+' '+(e.name||'')+' '+(e.closest('label')?.innerText||e.textContent||'').split('\\n')[0].trim()})()`);
const buscar = async (t) => { await a.digitar(`${D} [name=busca-mapas]`, t); await a.clicar('Buscar'); await espera(200); };
const cabe = () => js(`(()=>{const d=document.querySelector('${D}'),r=d.getBoundingClientRect();return r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth&&[d,...d.querySelectorAll('.cat-lista,.cat-detalhe,.cat-colar,nav')].every(e=>e.scrollWidth<=e.clientWidth+1)})()`);
/** A mesma tela nos dois temas. */
async function fotos(nome) {
  assert.ok(await cabe(), `cabe: ${nome}`);
  await a.foto(`cat-${nome}-claro`); await tema('dark'); await espera(300); await a.foto(`cat-${nome}-escuro`); await tema('light'); await espera(200);
}
async function iniciar() {
  a = await abrirPrograma(); js = (s) => a.tela.js(s);
  await a.contem('Novo projeto'); await simular();
}

try {
  await iniciar();
  await js(`document.querySelector('[name=base][value=nasa]').click()`);
  await a.clicar('Criar projeto'); await a.contem('Altitude da câmera'); await espera(1500);
  await janela(1280, 800, 1);

  // Abrir a janela: foco na busca, mapas prontos, nenhum pedido ao catálogo nem a outro servidor de mapa.
  const antes = () => Promise.all(['qms.nextgis.com', 'openstreetmap', 'opentopomap'].map(pedidos));
  await abrir(); assert.match(await foco(), /^INPUT busca-mapas/);
  assert.deepEqual(await linhas(), ['Satélite (NASA) | Por link · No projeto', 'Ruas (OpenStreetMap) | Por link', 'Topográfico (OpenTopoMap) | Por link']);
  assert.deepEqual(await principal(), ['Já está no projeto', true]); await fotos('1-prontos');
  await escolher('Ruas'); await pronto('Adicionar ao projeto'); await tem('Dados: ODbL');
  assert.ok(!(await no()).includes('cadastrou') && !(await no()).includes('(www.openstreetmap.org)'), 'nada disso nos mapas prontos'); await tem('tile.openstreetmap.org');
  await a.digitar(`${D} [name=busca-mapas]`, 'topografico'); await espera(150); assert.equal((await linhas()).length, 1); await a.digitar(`${D} [name=busca-mapas]`, '');
  await a.clicar('Satélite'); await espera(100); assert.equal((await linhas()).length, 1);
  await a.clicar('Favoritos'); await tem('Nenhum favorito ainda.'); await fotos('2-sem-favoritos');
  await a.clicar('Buscar'); await espera(300);
  assert.deepEqual(await antes(), [0, 0, 0]);
  console.log('ok  abrir, filtrar e trocar de seção não fazem pedidos; campo vazio não busca');

  // Fechar durante a primeira busca não baixa a lista; resposta que chega com a janela fechada não muda nada.
  await modo('lento'); await buscar('zzz'); await tem('Procurando no catálogo…'); await tecla('Escape'); await espera(700);
  assert.equal(await pedidos('limit=200'), 0, 'a lista não é pedida com a janela fechada');
  await modo('lentofalha'); await abrir(); await tem('Carregando o catálogo…'); await tecla('Escape'); await espera(2500);
  assert.ok(!(await js(`document.querySelector('${D}').textContent`)).includes('Não foi possível falar'), 'a resposta atrasada é descartada');
  await modo('offline'); await abrir(); await a.digitar(`${D} [name=busca-mapas]`, '');
  console.log('ok  janela fechada: nem pedido da lista, nem mudança por resposta atrasada');

  // D-194: abrir a parte do catálogo lista tudo.
  await modo('offline'); await a.clicar('Catálogo na internet'); await tem('Não foi possível falar com o catálogo. Confira a internet.');
  assert.ok((await linhas()).some((l) => l.includes('Ruas')), 'sem internet, os guardados aparecem'); await fotos('19-lista-sem-internet');
  await modo('parcial'); await a.clicar('Tentar de novo'); await tem('A lista veio incompleta: faltam mapas.'); await tem('914 mapas no catálogo.'); await fotos('20-lista-incompleta');
  await modo('ok'); let ini = Date.now(); await a.clicar('Tentar de novo'); await tem('1.114 mapas no catálogo.');
  console.log(`    lista na tela em ${Date.now() - ini} ms`); await fotos('21-lista-completa');
  const marcar = (v) => js(`(async()=>{const t=performance.now();document.querySelector('${D} [name=tipo-mapa][value=${v}]').click();await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));return Math.round(performance.now()-t)})()`);
  const tempos = [await marcar('wms')]; await tem('114 mapas no catálogo.'); assert.equal((await linhas()).length, 114);
  tempos.push(await marcar('tms')); await tem('1.000 mapas no catálogo.'); tempos.push(await marcar('todos')); await tem('1.114 mapas no catálogo.');
  console.log('    troca de tipo (ms):', tempos);
  await js(`document.querySelector('${D} [name=mapa-catalogo]').focus()`); ini = Date.now();
  for (let i = 0; i < 10; i++) await tecla('ArrowDown');
  assert.match(await foco(), /^INPUT mapa-catalogo/); const desceu = await titulo(); assert.ok(desceu);
  console.log(`    dez setas em ${Date.now() - ini} ms (com 150 ms de espera cada)`);
  await js(`document.querySelector('${D} [name=mapa-catalogo]').click()`); await js(`document.querySelector('${D} [name=mapa-catalogo]').focus()`); await tecla('ArrowUp');
  assert.ok(await js(`(()=>{const e=document.activeElement.closest('label').getBoundingClientRect(),l=document.querySelector('${D} .cat-lista').getBoundingClientRect();return e.top>=l.top-1&&e.bottom<=l.bottom+1})()`), 'a última linha rola para a vista');
  await a.foto('cat-22-fim-da-lista');
  const completos = await pedidos('limit=200');
  await buscar('praia'); await tem('Mostrando 4 mapas'); await a.digitar(`${D} [name=busca-mapas]`, ''); await tem('1.114 mapas no catálogo.');
  assert.equal(await pedidos('limit=200'), completos, 'a lista não é pedida de novo'); assert.equal(await a.main.js('baixados.length'), 0);
  console.log('ok  D-194: sem internet, incompleta, completa, tipo, teclado e limpar o campo');

  // Teclado em duas colunas.
  await a.clicar('Mapas prontos'); await js(`document.querySelector('${D} [name=mapa-catalogo]').focus()`);
  await tecla('ArrowDown'); assert.equal(await titulo(), 'Ruas (OpenStreetMap)'); assert.match(await foco(), /^INPUT mapa-catalogo Ruas/);
  await tecla('Enter'); assert.match(await foco(), /^H3 /); assert.ok(await aberta()); assert.equal(ler().mapas.length, 1, 'Enter não adiciona');
  await js(`document.querySelector('${D} .cat-acoes [aria-pressed]').focus()`); await tecla(' ');
  await tem('★ Nos favoritos'); assert.match(await foco(), /★ Nos favoritos/);
  assert.equal(await js(`document.querySelector('${D} .cat-lista h3').textContent`), 'Favoritos');
  assert.equal((await linhas()).filter((l) => l.includes('Ruas')).length, 1, 'favorito não se repete no tema');
  await ate('favorito guardado', async () => (await guardados()).length === 1);
  await js(`document.querySelector('${D} [name=busca-mapas]').focus()`); await tecla('Escape'); assert.equal(await aberta(), false); assert.match(await foco(), /Adicionar mapa/);
  console.log('ok  setas, Enter, Espaço, favoritar e Esc no campo de busca; foco volta ao botão');

  // Catálogo simulado.
  await abrir(); await modo('lento'); await buscar('vila'); await tem('Procurando no catálogo…'); await fotos('3-procurando');
  await a.clicar('Cancelar busca'); await tem('Aperte Buscar para procurar esse texto'); assert.ok(!(await no()).includes('Procura cancelada'));
  await modo('offline'); await buscar('vila'); await tem('Não foi possível falar com o catálogo. Confira a internet.');
  assert.ok((await linhas()).some((l) => l.includes('★ Ruas')), 'favoritos continuam na lista'); await fotos('4-sem-internet');
  await modo('ok'); await a.clicar('Tentar de novo'); await tem('Mostrando 4 mapas. Escreva mais para afinar.');
  assert.ok(!(await no()).includes('Desenhos'), 'tipo outro fica de fora'); assert.ok(!(await no()).includes('25'), 'não promete total');
  assert.ok((await no()).includes('Com falhas'));
  assert.equal(await titulo(), undefined); await tem('Escolha um mapa para ver');
  await buscar('nada'); await tem('Nenhum mapa encontrado.'); await fotos('5-sem-resultado');
  await buscar('vila'); await tem('Mostrando 4 mapas');
  await a.clicar('Mostrar mais'); await tem('5 mapas do catálogo.'); assert.ok((await no()).includes('Página dois'));
  assert.equal(await a.main.js('baixados.length'), 0);
  console.log('ok  procurando e cancelar, sem internet, sem resultado, página seguinte, tipo outro');

  // D-177: o tipo trocado depois da busca e o texto mudado sem buscar.
  const tipoMarcado = (v) => js(`document.querySelector('${D} [name=tipo-mapa][value=${v}]').click()`).then(() => espera(150));
  await buscar('nada'); await tem('Nenhum mapa encontrado.'); await tipoMarcado('wms'); await tem('Aperte Buscar para procurar com esse tipo.');
  assert.ok(!(await no()).includes('Nenhum mapa encontrado'), 'não se buscou com esse tipo'); await a.foto('cat-16-outro-tipo');
  await a.clicar('Buscar'); await tem('Nenhum mapa encontrado.'); await tipoMarcado('todos');
  await buscar('vila'); await tem('Mostrando 4 mapas'); assert.ok(!(await no()).includes('Resultados de'));
  await a.digitar(`${D} [name=busca-mapas]`, 'outra coisa'); await tem('Resultados de “vila”. Mostrando 4 mapas.'); await a.foto('cat-17-texto-mudado');
  await a.digitar(`${D} [name=busca-mapas]`, 'vila'); await ate('volta', async () => !(await no()).includes('Resultados de'));
  await a.clicar('Mostrar mais'); await tem('5 mapas do catálogo.');
  console.log('ok  D-177: outro tipo não diz que não achou; texto mudado diz de que busca são os resultados');

  // D-177: um pedido de detalhe cancelado por outro não vira erro, nem troca o que já veio.
  await modo('preso'); await escolher('Página dois'); await espera(500); await escolher('Outra projeção'); await espera(400); await escolher('Página dois');
  await pronto('Adicionar ao projeto'); assert.ok(!(await no()).includes('Procura cancelada') && !(await no()).includes('Não foi possível carregar'));
  await modo('ok'); await escolher('Outra projeção'); await tem('Não abre aqui'); await modo('falha'); await escolher('Página dois'); await espera(600);
  assert.deepEqual(await principal(), ['Adicionar ao projeto', false]); assert.ok(!(await no()).includes('Não foi possível carregar'));
  await modo('ok');
  console.log('ok  D-177: cancelamento ignorado; detalhe pronto continua');

  await modo('falha'); await escolher('Ortofoto'); await tem('Não foi possível carregar os dados deste mapa.'); assert.equal(await principal(), null);
  await modo('ok'); await a.clicar('Tentar de novo'); await pronto('Adicionar ao projeto');
  assert.ok((await no()).includes('<img') === false && (await js(`document.querySelectorAll('${D} .cat-detalhe img, ${D} .cat-detalhe b').length`)) === 0, 'texto do catálogo entra só como texto');
  assert.deepEqual(await js(`[...document.querySelectorAll('${D} .cat-dados a')].map(x=>[x.href,x.target])`), [['https://example.org/licenca', '_blank'], ['https://example.org/termos', '_blank']]);
  assert.ok((await no()).includes('CC BY 4.0 (example.org)') && (await no()).includes('Ler os termos de uso (example.org)') && (await no()).includes('Informada por quem cadastrou o mapa'));
  await fotos('6-com-licenca');
  await escolher('Ciclovias'); await tem('Licença não informada'); await pronto('Adicionar ao projeto'); assert.ok((await linhas()).some((l) => l.includes('Ciclovias') && l.includes('Sem licença informada')));
  await fotos('7-sem-licenca');
  await escolher('Outra projeção'); await tem('Não abre aqui: este mapa não informa a projeção'); assert.deepEqual(await principal(), ['Adicionar ao projeto', true]);
  assert.equal(await js(`document.querySelector('${D} .cat-acoes .principal').getAttribute('aria-describedby')`), 'cat-motivo'); await fotos('8-nao-abre');
  await escolher('Serviço WMS'); await pronto('Adicionar ao projeto'); assert.equal(await a.main.js('baixados[0][1]'), 'catalogo:');
  await tem('Taxas informadas pelo serviço: Uso pago por empresas'); await tem('Restrições de uso informadas pelo serviço: Citar o Instituto de Exemplo');
  assert.ok(await js(`!!(document.querySelector('${D} .cat-detalhe .condicoes').compareDocumentPosition(document.querySelector('${D} .cat-acoes .principal'))&Node.DOCUMENT_POSITION_FOLLOWING)`), 'antes do botão');
  await fotos('18-wms-condicoes');
  assert.equal(await pedidos('example.'), 0, 'nenhuma imagem antes de adicionar');
  console.log('ok  falha e nova tentativa, com e sem licença, não abre, WMS; nada pedido aos servidores dos mapas');

  await a.clicar('☆ Favoritar'); await escolher('Ortofoto'); await pronto('Adicionar ao projeto'); await a.clicar('☆ Favoritar');
  await ate('três favoritos', async () => (await guardados()).length === 3);

  // 940x620 com a maior fonte: uma coluna de cada vez.
  await janela(940, 620, 1.3);
  assert.equal(await js(`getComputedStyle(document.querySelector('${D} .cat-detalhe')).display`), 'none'); await fotos('9-pequena-lista');
  await js(`document.querySelector('${D} [name=mapa-catalogo]:checked').focus()`); await tecla('ArrowDown');
  assert.equal(await js(`getComputedStyle(document.querySelector('${D} .cat-detalhe')).display`), 'none', 'setas não abrem o detalhe');
  const marcado = await foco(); await tecla(' '); assert.match(await foco(), /^H3 /);
  assert.equal(await js(`getComputedStyle(document.querySelector('${D} .cat-lista')).display`), 'none'); await pronto('Adicionar ao projeto'); await fotos('10-pequena-detalhe');
  await a.clicar('← Voltar à lista'); await espera(200); assert.equal(await foco(), marcado);
  await js(`document.querySelector('${D} [name=mapa-catalogo]:checked').closest('label').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}))`); await espera(200); assert.match(await foco(), /^H3 /);
  await a.clicar('Colar um endereço'); await fotos('11-pequena-colar');
  await tecla('Escape'); assert.equal(await aberta(), false);
  console.log('ok  940x620 com a maior fonte: uma coluna, foco ao abrir e ao voltar');
  await janela(1280, 800, 1);

  // Os favoritos continuam depois de fechar o programa, e aparecem sem internet.
  await a.encerrar(); await iniciar(); await modo('offline');
  await ate('projeto recente', () => js(`!!document.querySelector('.recente')`));
  await js(`document.querySelector('.recente').click()`); await a.contem('Altitude da câmera'); await espera(1000);
  await abrir(); await a.clicar('Favoritos');
  assert.deepEqual((await linhas()).map((l) => l.split(' | ')[0]), ['★ Ruas (OpenStreetMap)', '★ Exemplo: Serviço WMS', '★ Exemplo: Ortofoto <b>nova</b>'.replace(' <b>nova</b>', ' nova')]);
  await escolher('Ortofoto'); await tem('Prefeitura de Exemplo'); await pronto('Adicionar ao projeto'); await fotos('12-favoritos');
  await a.clicar('★ Nos favoritos'); await tem('☆ Favoritar'); assert.equal(await titulo(), 'Exemplo: Ortofoto nova', 'o detalhe continua'); assert.equal((await linhas()).length, 2);
  await a.clicar('☆ Favoritar'); await tem('★ Nos favoritos');
  assert.deepEqual([await pedidos('qms.nextgis.com'), await pedidos('example.')], [0, 0]);
  await a.clicar('Adicionar ao projeto'); assert.equal(await aberta(), false); await a.contem('fica fora do que você está vendo');
  await ate('mapa salvo', () => ler().mapas[0].nome === 'Exemplo: Ortofoto nova'); assert.equal(ler().mapas[0].credito, 'Prefeitura de Exemplo | CC BY 4.0');
  await abrir(); await escolher('Ortofoto'); assert.deepEqual(await principal(), ['Já está no projeto', true]); await tecla('Escape');
  console.log('ok  favoritos depois de reabrir, sem internet; adicionar fecha a janela e avisa que está fora da vista');

  if (process.env.GLOBOLIVRE_SEM_REDE) console.log('--  busca real pulada');
  else {
    await a.main.js(`${el}.net.fetch=real;0`);
    await abrir(); await buscar('sentinel'); await ate('resultados reais', async () => (await no()).includes('Mostrar mais') || (await no()).includes('do catálogo.'), 25_000);
    await fotos('13-real-lista');
    const nomes = await js(`[...document.querySelectorAll('${D} .cat-item')].filter(l=>l.querySelector('small').textContent.startsWith('Por link · Funcionando')).map(l=>l.querySelector('span').firstChild.textContent+(l.querySelector('span').childNodes[1].nodeType===3?l.querySelector('span').childNodes[1].textContent:''))`);
    console.log('    achados:', nomes.slice(0, 8));
    let escolhido = null;
    for (const n of [...nomes].sort((x, y) => /cloudless/i.test(y) - /cloudless/i.test(x)).slice(0, 4)) {
      await escolher(n);
      await ate('detalhe real', async () => (await principal()) !== null, 25_000);
      if (!(await principal())[1]) { escolhido = n; break; }
      console.log('    não abre:', n);
    }
    assert.ok(escolhido, 'algum mapa real abre'); await fotos('14-real-detalhe');
    console.log('    detalhe:', (await js(`document.querySelector('${D} .cat-detalhe').innerText`)).replaceAll('\n', ' | '));
    await a.clicar('Adicionar ao projeto'); await ate('salvo', () => ler().mapas.length === 3);
    const novo = ler().mapas[0], host = new URL(novo.url.replace(/\{[^{}]*\}/g, 'a')).hostname.replace(/^a\./, '');
    await espera(1000);
    if ((await a.texto()).includes('fica fora do que você está vendo')) await a.clicar('Ir até o mapa');
    await ate('imagens do mapa real', () => a.main.js(`status.filter(([u,s])=>u.includes(${JSON.stringify(host)})&&s===200).length>3`), 30_000);
    await espera(8000); await a.foto('cat-15-real-globo');
    await abrir(); await a.digitar(`${D} [name=busca-mapas]`, ''); await a.clicar('Catálogo na internet');
    await ate('lista real', async () => /[\d.]+ mapas no catálogo\./.test(await no()), 40_000);
    console.log('    lista real:', (await no()).match(/[\d.]+ mapas no catálogo\./)[0], (await no()).includes('incompleta') ? '(incompleta)' : ''); await a.foto('cat-23-real-completa'); await tecla('Escape');
    console.log('ok  busca real:', novo.nome, host, await a.main.js(`status.filter(([u,s])=>u.includes(${JSON.stringify(host)})&&s===200).length`), 'imagens com resposta 200');
  }
  console.log('erros da tela:', a.tela.erros.slice(0, 5));
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros.slice(0, 5)); await a?.foto('cat-falha').catch(() => {}); process.exitCode = 1;
} finally {
  await a?.encerrar().catch(() => a.p.kill()); await limpar();
}
