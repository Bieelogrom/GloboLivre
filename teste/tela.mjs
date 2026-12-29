import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
process.env.GLOBOLIVRE_FRASES = '1';
const { abrirPrograma, arquivo, arquivoConfig, ate, espera, ler, limpar, pasta, saida } = await import('./programa.mjs');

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
  await a.digitar('dialog[open] [name=unidades]', 'nautico'); await espera(300); await a.foto('6-configuracoes'); await a.clicar('Fechar');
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
  await a.clicar('Adicionar mapa'); await a.clicar('Colar um endereço'); await a.digitar('dialog[open] [name=url]', 'https://x.org/a.png'); await a.clicar('Adicionar');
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
  await a.clicar('Ver'); await a.contem('Norte para cima'); await a.foto('8-menu'); await a.clicar('✓Painel lateral');
  await ate('ocultar painel', () => a.tela.js(`!document.querySelector('.lateral')`)); await a.clicar('Ver'); await a.clicar('Painel lateral');
  await ate('mostrar painel', () => a.tela.js(`!!document.querySelector('.lateral')`)); await espera(800); console.log('ok  menus e painel');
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
  const pino = await a.tela.js(`(()=>{const r=document.querySelector('.cena').getBoundingClientRect();return [560-r.left-15,300-r.top-40]})()`);
  const cor = await a.tela.js(`(async()=>{const b=await createImageBitmap(await (await fetch('data:image/png;base64,${readFileSync(path.join(pasta, 'foto.png')).toString('base64')}')).blob());
    const c=new OffscreenCanvas(b.width,b.height).getContext('2d');c.drawImage(b,0,0);const k=b.width/document.querySelector('.cena').clientWidth;
    const d=c.getImageData(Math.round(${pino[0]}*k),Math.round(${pino[1]}*k),Math.round(30*k),Math.round(40*k)).data;let n=0;
    for(let i=0;i<d.length;i+=4)if(d[i]>240&&Math.abs(d[i+1]-82)<12&&Math.abs(d[i+2]-48)<12)n++;return n})()`);
  assert.ok(cor > 100, `o alfinete precisa aparecer na foto (${cor} pontos coral)`); console.log('ok  salvar imagem, com o alfinete');
  const buscarPor = async (t) => { await a.digitar('[name=busca]', t); await a.tela.js(`document.querySelector('.busca').requestSubmit()`); };
  await buscarPor('-23,55 -46,63'); await ate('voo até coordenadas', () => Math.abs(ler().camera.lon + 46.63) < 0.1); console.log('ok  busca por coordenadas');
  await buscarPor('Pico das Agulhas Negras'); await ate('resposta da busca', () => a.tela.js(`!document.body.innerText.includes('Buscando')`));
  await a.tela.js(`document.querySelector('.resultados button')?.click()`); await ate('voo até o pico', () => Math.abs(ler().camera.lon + 44.66) < 0.1); console.log('ok  busca por nome');
  // Espera a câmera parar de verdade antes de guardar a inclinação de referência.
  let inc; await ate('câmera parada', async () => { const agora = JSON.stringify(ler().camera), igual = agora === inc; inc = agora; await espera(900); return igual; }, 20_000); inc = JSON.parse(inc).inclinacao;
  await a.tela.js(`document.querySelector('[aria-label=Inclinar]').click()`); await ate('inclinar muda a câmera', () => Math.abs(ler().camera.inclinacao - inc) > 5); console.log('ok  inclinar');
  await a.tela.js(`document.querySelector('[aria-label="Configurações do projeto"]').click()`); await a.digitar('dialog[open] input', 'Itatiaia'); await a.digitar('dialog[open] [name=unidades]', 'imperial');
  await a.clicar('Concluir'); await a.contem('mi'); await ate('nome', () => ler().nome === 'Itatiaia');
  await espera(2500); await a.foto('2-globo');
  await a.tela.js(`document.querySelector('.mapas li input[type=checkbox]').click()`); // fecha com mudança ainda não gravada
  await a.encerrar(); assert.equal(ler().mapas[0].visivel, false, 'fechar grava o que faltava');
  assert.deepEqual(a.tela.erros, []); console.log('ok  configurações e fechar salvando');

  a = await abrirPrograma();
  await a.contem('Itatiaia'); assert.equal(await a.tela.js(`matchMedia('(prefers-color-scheme: dark)').matches`), true, 'o tema continua ao reabrir'); await a.foto('3-recentes');
  await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('Meu topo');
  assert.equal(await a.tela.js(`document.querySelector('.mapas li input[type=checkbox]').checked`), false);
  // Sai assim que chega, antes de o globo avisar que parou.
  let maisAlto = 0, anterior = 0;
  await buscarPor('10 10'); await ate('chegou', async () => {
    const [, n, u] = (await a.tela.js(`document.querySelector('.globo > footer .direita').textContent`)).match(/([\d.,]+)\s*(\S+)\s*$/);
    const alt = Number(n.replaceAll('.', '').replace(',', '.')) * (/^(km|mi)/.test(u) ? 1000 : 0.3); maisAlto = Math.max(maisAlto, alt);
    const parou = alt === anterior && alt < maisAlto / 10; anterior = alt; return parou; // subiu, desceu e parou
  }, 25_000);
  await a.clicar('← Projetos'); await a.contem('Novo projeto'); assert.ok(Math.abs(ler().camera.lat - 10) < 1, `sair logo depois de voar guarda a posição (${ler().camera.lat})`); console.log('ok  reabrir pelos recentes e voltar');
  await ate('lista de recentes', () => a.tela.js(`!!document.querySelector('.recente')`));
  writeFileSync(arquivo, '{estragado'); await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('danificado');
  renameSync(arquivo, arquivo + '.x'); await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('Arquivo não encontrado');
  assert.ok((await a.tela.js(`globolivre.abrir('C:/Windows/win.ini').catch(e=>e.message)`)).includes('recentes'));
  await a.tela.js(`document.querySelector('.esquecer').click()`); await a.contem('aparecem aqui'); assert.ok(existsSync(arquivo + '.x'));
  await a.encerrar(); console.log('ok  arquivo danificado, sumido e tirar da lista');
} catch (e) {
  console.error('FALHOU:', e.message, '\nerros da tela:', a?.tela.erros);
  await a?.foto('falha').catch(() => {}); a?.p.kill(); process.exitCode = 1;
} finally { await limpar(); }
