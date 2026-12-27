// KML, KMZ, GeoJSON e HTTP no programa de verdade, com um servidor local.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { lerDados } from '../src/comum/dados.ts';
import { abrirPrograma, ate, espera, ler, limpar, pasta } from './programa.mjs';

const P = (n, lon, lat, extra = '') => `<Placemark><name>${n}</name>${extra}<Point><coordinates>${lon},${lat}</coordinates></Point></Placemark>`;
const K = (x) => `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Focos</name>${x}</Document></kml>`;
let versao = 1, quebrado = false; const pedidos = [];
const servidor = createServer((q, r) => {
  pedidos.push({ url: q.url, ...q.headers });
  if (q.url === '/lento.kml') return; // nunca responde
  if (quebrado || q.url === '/nada.kml') { r.statusCode = quebrado ? 500 : 404; r.end(); return; }
  if (q.url === '/fuga.kml') { r.statusCode = 302; r.setHeader('Location', `http://localhost:${vizinho.address().port}/`); r.end(); return; }
  if (q.url === '/volta.kml') { r.statusCode = 302; r.setHeader('Location', '/filho.kml'); r.end(); return; }
  r.end(q.url === '/filho.kml' ? K(P('Do filho', -43.1, -22.9) + '<NetworkLink><name>laço</name><Link><href>raiz.kml</href></Link></NetworkLink>')
    : q.url === '/raiz.kml' ? K(`<Folder><name>Norte</name>${P('Foco um', -43.2, -22.9, '<description><![CDATA[<b>forte</b><script>window.furou=1</script><img src=x onerror="window.furou=1">]]></description>')}</Folder><NetworkLink><name>Filho</name><Link><href>volta.kml</href></Link></NetworkLink>`)
      : K(P(`Vivo ${versao}`, -43.3, -22.8)));
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
let invadiu = 0;
const vizinho = createServer((_q, r) => { invadiu++; r.end(K(P('Vizinho', 1, 1))); });
await new Promise((ok) => vizinho.listen(0, ok));
const base = `http://127.0.0.1:${servidor.address().port}`;

let a;
try {
  a = await abrirPrograma();
  await a.contem('Novo projeto'); await a.tela.c('Network.enable'); await a.tela.c('Network.setBlockedURLs', { urls: ['*elevation-tiles-prod*'] });
  await a.digitar('[name=nome]', 'Dados'); await a.clicar('Criar projeto'); await a.contem('Altitude da câmera');
  await espera(300); await a.tela.c('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 400 });
  await a.contem('°, '); assert.ok(!(await a.texto()).includes('Elevação')); await a.tela.c('Network.setBlockedURLs', { urls: [] });
  await ate('relevo depois', async () => (await a.texto()).includes('Elevação'), 25_000); a.tela.erros.length = 0; console.log('ok  globo aparece sem o relevo, que entra quando o servidor volta');
  const abre = async (nome, conteudo) => {
    const f = path.join(pasta, nome); writeFileSync(f, conteudo);
    await a.main.js(`process.mainModule.require('electron').dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(f)}]});0`);
    await a.clicar('Adicionar dados'); await a.clicar('Escolher arquivo do computador…');
  };
  const rotulo = (r) => a.tela.js(`(()=>{const e=document.querySelector(${JSON.stringify(`[aria-label="${r}"]`)});if(!e)throw Error('sem ${r}');e.click()})()`);

  await abre('lugares.kml', K(`<Folder><name>Trilhas</name>${P('Pedra', -44.6, -22.4)}</Folder><GroundOverlay><name>g</name></GroundOverlay>`));
  await a.contem('Não mostrado: Imagens sobre o terreno'); await ate('kml gravado', () => ler().lugares.length === 1);
  assert.deepEqual(ler().pastas.map((p) => p.nome), ['Focos', 'Trilhas']); await ate('voo', () => Math.abs(ler().camera.lon + 44.6) < 0.05); console.log('ok  KML do computador, com pastas e aviso');
  await a.clicar('Fechar');
  await rotulo('Mostrar pasta Focos'); await ate('pasta oculta', () => ler().pastas[0].visivel === false); await rotulo('Mostrar pasta Focos');

  await abre('prédios.geojson', JSON.stringify({ type: 'Feature', properties: { nome: 'Prédio', altura: 30 }, geometry: { type: 'Polygon', coordinates: [[[-43.2, -22.9], [-43.1, -22.9], [-43.1, -22.8], [-43.2, -22.9]]] } }));
  await ate('geojson', () => ler().lugares.length === 2); await rotulo('Editar Prédio'); await a.contem('altura'); await a.clicar('Cancelar');
  const mover = (nome, pasta) => a.tela.js(`(()=>{const d=new DataTransfer();const de=[...document.querySelectorAll('.lugares li')].filter(l=>l.innerText.trim()===${JSON.stringify(nome)}).pop();const para=[...document.querySelectorAll('.lugares li')].find(l=>l.querySelector('.ir').innerText.trim()===${JSON.stringify(pasta)});
    for(const [e,t] of [[de,'dragstart'],[para,'dragover'],[para,'drop']])e.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:d}))})()`);
  await mover('Pedra', 'prédios'); await ate('arrastar', () => { const p = ler(); return p.lugares.find((l) => l.nome === 'Pedra').pasta === p.pastas.find((x) => x.nome === 'prédios').id; });
  await a.clicar('Desfazer'); await ate('desfazer', () => ler().lugares.length === 1 && ler().pastas.length === 2);
  assert.equal(ler().lugares[0].nome, 'Pedra', 'desfazer não leva o que já era da pessoa'); assert.equal(ler().lugares[0].pasta, null); console.log('ok  GeoJSON, atributos e desfazer');
  await abre('utm.geojson', JSON.stringify({ type: 'Point', coordinates: [683000, 7460000] })); await ate('pergunta do sistema', () => a.tela.js(`!!document.querySelector('dialog[open][aria-label="Sistema de coordenadas"]')`));
  await a.clicar('Importar'); await a.contem('Escolha um sistema'); await a.digitar('dialog[open] [name=sistema]', '31983'); await a.clicar('Importar');
  await ate('utm convertido', () => ler().lugares.some((l) => Math.abs(l.pontos[0][0] + 43.21) < 0.02 && Math.abs(l.pontos[0][1] + 22.96) < 0.02)); await a.clicar('Desfazer'); await ate('desfazer utm', () => ler().lugares.length === 1);
  console.log('ok  pergunta o sistema de coordenadas e converte UTM');

  const porUrl = async (u, ligar) => {
    await a.clicar('Adicionar dados'); await a.digitar('dialog[open] [name=endereco]', u);
    if (ligar) { await a.tela.js(`document.querySelector('[name=modo][value=ligado]').click()`); await espera(100); await a.digitar('dialog[open] [name=nomeLigacao]', ligar); }
    await a.clicar(ligar ? 'Ligar' : 'Importar');
  };
  await porUrl('ftp://x/a.kml'); await a.contem('precisa começar'); await a.clicar('Cancelar');
  await porUrl(`${base}/raiz.kml`); await ate('kml por http', () => ler().lugares.length === 3);
  assert.ok(ler().lugares.some((l) => l.nome === 'Do filho')); assert.equal(pedidos.filter((p) => p.url === '/raiz.kml').length, 1, 'laço não repete');
  const foco = ler().lugares.find((l) => l.nome === 'Foco um'); assert.equal(foco.descricao, 'forte'); assert.equal(await a.tela.js('window.furou'), undefined);
  assert.equal(pedidos[0].cookie, undefined); assert.equal(pedidos[0].referer, undefined); console.log('ok  KML por HTTP, links de rede e descrição segura');
  await porUrl(`${base}/nada.kml`); await a.contem('erro 404'); await a.clicar('Fechar');
  await porUrl(`${base}/fuga.kml`); await a.contem('Endereço não permitido'); assert.equal(invadiu, 0, 'o pedido não pode chegar ao vizinho'); await a.clicar('Fechar');
  await porUrl(`${base}/lento.kml`); await a.contem('Lendo os dados'); await a.clicar('Cancelar'); await ate('cancelado', async () => !(await a.texto()).includes('Lendo os dados'));

  const n = ler().lugares.length;
  await porUrl(`${base}/vivo.kml`, 'Ao vivo'); await a.contem('Vivo 1'); await ate('ligação', () => ler().ligacoes?.[0]?.nome === 'Ao vivo'); assert.equal(ler().lugares.length, n);
  versao = 2; await rotulo('Atualizar Ao vivo'); await a.contem('Vivo 2');
  quebrado = true; await rotulo('Atualizar Ao vivo'); await a.contem('erro 500'); assert.ok((await a.texto()).includes('Vivo 2'), 'mantém o anterior'); quebrado = false;
  await rotulo('Ver Vivo 2'); await espera(200); assert.equal(await a.tela.js(`!!document.querySelector('dialog[open] input')`), false); await a.clicar('Fechar'); console.log('ok  dados ligados: atualizar, falha e só leitura');

  await a.clicar('Nova pasta'); await a.digitar('dialog[open] [name=nome]', 'Minha'); await a.clicar('Guardar'); await ate('pasta', () => ler().pastas.some((p) => p.nome === 'Minha'));
  await rotulo('Editar Pedra'); await a.digitar('dialog[open] [name=pasta]', ler().pastas.find((p) => p.nome === 'Minha').id); await a.clicar('Guardar');
  await ate('mover', () => { const p = ler(); return p.lugares.find((l) => l.nome === 'Pedra').pasta === p.pastas.find((x) => x.nome === 'Minha').id; });
  await rotulo('Editar pasta Minha'); await a.clicar('Remover pasta e conteúdo'); await ate('remover pasta', () => !ler().lugares.some((l) => l.nome === 'Pedra'));
  await a.clicar('Desfazer'); await ate('voltar pasta', () => ler().lugares.some((l) => l.nome === 'Pedra')); console.log('ok  pastas: criar, mover, remover e desfazer');

  for (const t of ['kml', 'kmz']) {
    await a.clicar('Arquivo'); await a.clicar(`Exportar lugares em ${t.toUpperCase()}…`); await a.contem(`${t.toUpperCase()} salvo`);
    const c = lerDados(new Uint8Array(readFileSync(path.join(pasta, `saida.${t}`))), 'x'); assert.equal(c.lugares.length, n); assert.equal(c.links[0].href, `${base}/vivo.kml`);
  }
  console.log('ok  exportar KML e KMZ');
  await a.foto('9-dados');

  const t0 = Date.now();
  await abre('grande.geojson', JSON.stringify({ type: 'FeatureCollection', features: Array.from({ length: 10_000 }, (_, i) => ({ type: 'Feature', properties: { nome: `G${i}` }, geometry: { type: 'Point', coordinates: [-47 + (i % 100) * 0.02, -23 + Math.floor(i / 100) * 0.02] } })) }));
  await a.tela.js(`window.pior=0;window.u=performance.now();(function f(){const t=performance.now();window.pior=Math.max(window.pior,t-window.u);window.u=t;requestAnimationFrame(f)})()`);
  await ate('10 mil lugares', () => ler().lugares.length === n + 10_000, 25_000); await espera(3000);
  console.log(`ok  10 mil lugares em ${((Date.now() - t0 - 3000) / 1000).toFixed(1)} s; maior pausa da tela ${Math.round(await a.tela.js('window.pior'))} ms`);
  await a.foto('10-muitos'); await a.digitar('[name=busca]', '-22,5 -46,5'); await a.tela.js(`document.querySelector('.busca').requestSubmit()`); await espera(3500); await a.foto('11-perto');
  await a.encerrar(); assert.deepEqual(a.tela.erros, []);

  a = await abrirPrograma(); await ate('recente', () => a.tela.js(`document.querySelector('.recente')?.click()??!!document.querySelector('.recente')`)); await a.contem('Vivo 2'); console.log('ok  reabrir baixa os dados ligados');
  await a.encerrar();
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros);
  await a?.foto('falha-dados').catch(() => {}); a?.p.kill(); process.exitCode = 1;
} finally { servidor.closeAllConnections(); servidor.close(); vizinho.close(); await limpar(); }
