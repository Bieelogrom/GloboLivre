// Diálogo de mapas WMS no programa de verdade, com um servidor falso local.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { deflateSync, crc32 } from 'node:zlib';
import { abrirPrograma, ate, espera, ler, limpar } from './programa.mjs';

const bloco = (tipo, dados) => { const t = Buffer.concat([Buffer.from(tipo), dados]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(dados.length); c.writeUInt32BE(crc32(t)); return Buffer.concat([n, t, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
const linhas = Buffer.concat(Array.from({ length: 256 }, (_, y) => Buffer.concat([Buffer.from([0]), ...Array.from({ length: 256 }, (_, x) => Buffer.from(x < 8 || y < 8 ? [255, 255, 255] : [30, 160, 90]))])));
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]);

let porta, pedidosDeImagem = 0;
const camada = (nome, titulo) => `<Layer><Name>${nome}</Name><Title>${titulo}</Title><EX_GeographicBoundingBox><westBoundLongitude>-46.83</westBoundLongitude><eastBoundLongitude>-46.36</eastBoundLongitude><southBoundLatitude>-24.01</southBoundLatitude><northBoundLatitude>-23.35</northBoundLatitude></EX_GeographicBoundingBox></Layer>`;
const capacidades = (camadas, extra) => `<?xml version="1.0" encoding="UTF-8"?><WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
<Service><Name>WMS</Name><Title>Fotos da cidade de teste</Title>${extra}</Service><Capability><Request><GetMap><Format>image/png</Format><Format>image/jpeg</Format><DCPType><HTTP><Get><OnlineResource xlink:href="http://127.0.0.1:${porta}/wms?"/></Get></HTTP></DCPType></GetMap></Request>
<Layer><Title>Raiz</Title><CRS>EPSG:3857</CRS><CRS>EPSG:4326</CRS>${camadas}</Layer></Capability></WMS_Capabilities>`;
const servidor = createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); r.setHeader('Access-Control-Allow-Origin', '*');
  const pedido = [...u.searchParams].find(([k]) => k.toLowerCase() === 'request')?.[1]?.toLowerCase();
  if (pedido === 'getmap') { pedidosDeImagem++; r.setHeader('Content-Type', 'image/png'); return r.end(png); }
  if (u.pathname === '/erro') { r.statusCode = 500; return r.end('falhou'); }
  const xml = u.pathname === '/demais' ? capacidades(Array.from({ length: 20350 }, (_, i) => camada(`c${i}`, `Mapa ${i}`)).join(''), '')
    : u.pathname === '/muitos'
    ? capacidades(Array.from({ length: 600 }, (_, i) => camada(`geoportal:camada_${i}`, `Mapa temático número ${i} com um título comprido para quebrar a linha`)).join(''), '<Fees>Gratuito para uso &lt;b&gt;pessoal&lt;/b&gt;</Fees><AccessConstraints>Citar a Prefeitura de Teste</AccessConstraints>')
    : capacidades(camada('foto2020', 'Foto aérea 2020') + camada('foto2004', 'Foto aérea 2004'), '<Fees>NONE</Fees><AccessConstraints>none</AccessConstraints>');
  const responder = () => { r.setHeader('Content-Type', 'text/xml'); r.end(xml); };
  if (u.pathname === '/lento') setTimeout(responder, 2500); else responder();
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
porta = servidor.address().port;

let a;
try {
  a = await abrirPrograma();
  const js = (s) => a.tela.js(s);
  const D = 'dialog.adicionar-mapa';
  const tem = (s) => js(`!!document.querySelector(${JSON.stringify(s)})`);
  const no = () => js(`document.querySelector('${D}').innerText`);
  const principal = () => js(`document.querySelector('${D} .acoes .principal').textContent`);
  const enviar = () => js(`document.querySelector('${D} .acoes .principal').click()`);
  const abrir = async () => { await a.clicar('Adicionar mapa'); await espera(150); await a.clicar('Colar um endereço'); };
  const endereco = (c) => a.digitar(`${D} [name=url]`, `http://127.0.0.1:${porta}/${c}`);
  const fechar = () => js(`document.querySelector('${D}').close()`);
  const radios = () => js(`document.querySelectorAll('${D} [name=camada]').length`);
  const valor = (n) => js(`document.querySelector('${D} [name=${n}]')?.value`);

  await a.contem('Novo projeto');
  await js(`document.querySelector('[name=base][value=url]').click()`); await espera(100);
  await a.digitar('[name=url]', `http://127.0.0.1:${porta}/wms?service=WMS&request=GetCapabilities`); await a.contem('serviço de mapas (WMS)'); await a.foto('wms-0-inicio');
  await js(`document.querySelector('[name=base][value=nasa]').click()`);
  await a.clicar('Criar projeto'); await a.contem('Altitude da câmera'); await espera(1500);

  await abrir(); assert.ok(await tem(`${D} [name=nivel]`)); assert.equal(await principal(), 'Adicionar');
  await endereco('wms?service=WMS&request=GetCapabilities'); await espera(100);
  assert.equal(await principal(), 'Ver mapas do serviço'); assert.equal(await tem(`${D} [name=nome]`), false); assert.equal(await tem(`${D} [name=nivel]`), false);
  await a.foto('wms-1-endereco');

  await endereco('erro?service=WMS'); await enviar(); await ate('erro', async () => (await js(`document.querySelector('${D} [role=alert]').textContent`)).length > 0);
  assert.match(await valor('url'), /\/erro/); console.log('ok  erro:', await js(`document.querySelector('${D} [role=alert]').textContent`)); await a.foto('wms-2-erro');

  await endereco('lento?service=WMS'); await enviar(); await ate('espera', async () => (await no()).includes('Consultando o serviço…')); await a.foto('wms-3-espera');
  await a.clicar('Cancelar consulta'); await espera(3000); assert.equal(await radios(), 0); assert.match(await valor('url'), /\/lento/);
  await enviar(); await espera(200); await fechar(); await espera(3000); assert.equal(await radios(), 0); await abrir(); assert.ok(!(await no()).includes('Consultando'));
  console.log('ok  cancelar e fechar descartam a resposta atrasada');

  await endereco('muitos?service=WMS'); const t0 = Date.now(); await enviar(); await ate('lista', async () => (await radios()) > 0);
  assert.equal(await radios(), 200); assert.ok((await no()).includes('Mostrando 200 de 600')); console.log(`ok  600 mapas em ${Date.now() - t0} ms`);
  await a.digitar(`${D} [name=filtro]`, 'numero 599'); await espera(100); assert.equal(await radios(), 1);
  await a.digitar(`${D} [name=filtro]`, ''); await js(`document.querySelector('${D} [name=camada]').click()`); await espera(100);
  assert.ok((await no()).includes('<b>pessoal</b>'), 'conteúdo do serviço aparece como texto');
  await a.main.js(`(()=>{const e=process.mainModule.require('electron');const j=e.BrowserWindow.getAllWindows()[0];j.unmaximize();j.setSize(940,620)})();0`);
  await js(`document.documentElement.style.setProperty('--f', '1.3')`); await espera(500);
  const cabe = await js(`(()=>{const d=document.querySelector('${D}'),r=d.getBoundingClientRect();return {dentro:r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth,lado:d.scrollWidth-d.clientWidth}})()`);
  assert.deepEqual(cabe, { dentro: true, lado: 0 }); await js(`document.querySelector('${D} .cat-colar').scrollTop=250`); await a.foto('wms-4-muitos-pequena');
  await js(`document.querySelector('${D} .cat-colar').scrollTop=1e6`); await a.foto('wms-5-muitos-fim');
  await js(`document.documentElement.style.removeProperty('--f')`);
  console.log('ok  600 mapas em 940x620 com fonte grande');

  await endereco('wms?service=WMS'); await espera(100); assert.equal(await radios(), 0);
  await enviar(); await ate('duas', async () => (await radios()) === 2);
  assert.equal(await js(`document.querySelector('${D} .acoes .principal').disabled`), true); assert.ok(!(await no()).includes('Taxas informadas'));
  assert.equal(await js(`document.activeElement.name`), 'camada');
  for (const type of ['rawKeyDown', 'char', 'keyUp']) await a.tela.c('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', text: type === 'char' ? ' ' : undefined, windowsVirtualKeyCode: 32 });
  await ate('escolha pelo teclado', async () => (await valor('nome')) === 'Foto aérea 2020'); assert.ok(await valor('credito'));
  console.log('ok  escolha pelo teclado; fonte preenchida:', await valor('credito'));
  await a.foto('wms-6-claro');
  await a.main.js(`process.mainModule.require('electron').nativeTheme.themeSource='dark';0`); await espera(500); await a.foto('wms-7-escuro');
  await enviar(); await a.contem('fica fora do que você está vendo'); await a.foto('wms-8-aviso-escuro');
  await ate('mapa salvo', () => ler().mapas[0].nome === 'Foto aérea 2020'); assert.equal(ler().mapas[0].nivelMax, 21);
  const antes = pedidosDeImagem; await a.clicar('Ir até o mapa'); await ate('imagens pedidas', () => pedidosDeImagem > antes); await espera(4000); await a.foto('wms-9-mapa');
  assert.ok(Math.abs(ler().camera.lat + 23.68) < 0.5, 'voou até a área'); console.log('ok  adicionado, aviso e voo;', pedidosDeImagem, 'imagens pedidas');

  const aviso = async () => (await a.texto()).includes('fica fora do que você está vendo');
  const longe = async () => { await a.digitar('.busca input', '10 10'); await a.clicar('Ir'); await ate('longe', () => Math.abs(ler().camera.lat - 10) < 1); };
  const adicionar = async () => { await abrir(); await endereco('wms?service=WMS'); await enviar(); await ate('duas', async () => (await radios()) === 2); await js(`document.querySelector('${D} [name=camada]').click()`); await espera(100); await enviar(); await ate('aviso', aviso); };
  await longe(); await adicionar();
  await a.digitar('.busca input', '-23,6 -46,6'); await a.clicar('Ir'); await ate('aviso some ao chegar pela busca', async () => !(await aviso()));
  console.log('ok  D-116: chegar pela busca tira o aviso');
  await longe(); await adicionar(); await js(`document.querySelector('[aria-label="Remover Foto aérea 2020"]').click()`); await ate('aviso some ao remover', async () => !(await aviso()));
  console.log('ok  D-116: remover o mapa tira o aviso');
  await longe(); await adicionar(); await a.clicar('Ir até o mapa'); await espera(4000); assert.equal(await aviso(), false);
  console.log('ok  D-116: Ir até o mapa tira o aviso');

  const desligado = () => js(`document.querySelector('${D} .acoes .principal').disabled`);
  const filtrar = async (t) => { await a.digitar(`${D} [name=filtro]`, t); await espera(100); };
  const marcar = async (n) => { await js(`[...document.querySelectorAll('${D} .camadas label')].find(l=>l.querySelector('small').textContent===${JSON.stringify(n)}).querySelector('input').click()`); await espera(100); };
  await abrir(); await endereco('muitos?service=WMS'); await enviar(); await ate('lista', async () => (await radios()) > 0); assert.ok(!(await no()).includes('mapas demais'));
  await marcar('geoportal:camada_0'); await a.digitar(`${D} [name=nome]`, 'Meu nome'); await espera(100);
  await filtrar('numero 599'); assert.equal(await desligado(), true); assert.ok((await no()).includes('O filtro está escondendo o mapa escolhido.'));
  await js(`document.querySelector('${D} .cat-colar').scrollTop=1e6`); await a.foto('wms-11-escondido');
  await js(`document.querySelector('${D} form').requestSubmit()`); await espera(200); assert.ok(await tem(`${D}[open]`), 'Enter não adiciona o escondido');
  await marcar('geoportal:camada_599'); assert.equal(await desligado(), false); assert.equal(await valor('nome'), 'Meu nome');
  await filtrar(''); assert.equal(await desligado(), false); assert.equal(await radios(), 201, 'o escolhido além do limite continua na lista');
  await a.digitar(`${D} [name=credito]`, 'Minha fonte'); await marcar('geoportal:camada_1'); assert.equal(await valor('nome'), 'Meu nome'); assert.equal(await valor('credito'), 'Minha fonte');
  await a.digitar(`${D} [name=nome]`, ''); await marcar('geoportal:camada_2'); assert.match(await valor('nome'), /número 2 /);
  console.log('ok  D-121: escondido desativa Adicionar; texto editado sobrevive à troca');

  await endereco('demais?service=WMS'); const t1 = Date.now(); await enviar(); await ate('cortada', async () => (await radios()) > 0); console.log('    20 mil mapas abertos em', Date.now() - t1, 'ms'); const t2 = Date.now(); await filtrar('mapa 19999'); assert.equal(await radios(), 1); console.log('    filtro em', Date.now() - t2, 'ms'); await filtrar('');
  assert.ok((await no()).includes('Este serviço tem mapas demais: a lista traz 20.000 de 20.350; 350 ficaram de fora.'), await no()); await a.foto('wms-12-demais');
  console.log('ok  D-119: aviso de lista cortada');
  await fechar();

  await abrir(); await endereco('x'); await a.digitar(`${D} [name=url]`, ''); await endereco('muitos?service=WMS'); await enviar(); await ate('lista', async () => (await radios()) > 0); await a.foto('wms-10-escuro-muitos');
  await endereco('wms?service=WMS'); await enviar(); await ate('duas', async () => (await radios()) === 2); await js(`document.querySelector('${D} [name=camada]').click()`); await enviar(); await espera(600);
  assert.ok(!(await a.texto()).includes('fica fora do que você está vendo'), 'dentro da área não há aviso'); console.log('ok  sem aviso quando a área está à vista');
  console.log('erros da tela:', a.tela.erros);
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros); await a?.foto('wms-falha').catch(() => {}); process.exitCode = 1;
} finally {
  servidor.closeAllConnections(); servidor.close();
  await a?.encerrar().catch(() => a.p.kill()); await limpar();
}
