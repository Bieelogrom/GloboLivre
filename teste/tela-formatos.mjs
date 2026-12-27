// Shapefile, GeoPackage, MapInfo, prédios e as proteções de rede local e de senhas, no programa de verdade.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { abrirPrograma, arquivo, ate, espera, ler, limpar, pasta } from './programa.mjs';

const amostra = (n) => path.resolve('teste/amostras', n);
let pedidos = 0;
const servidor = createServer((_q, r) => { pedidos++; r.end('<kml><Placemark><name>Da rede</name><Point><coordinates>-46.6,-23.5</coordinates></Point></Placemark></kml>'); });
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const rede = `http://127.0.0.1:${servidor.address().port}`;

let a;
try {
  a = await abrirPrograma();
  const escolher = (f) => a.main.js(`process.mainModule.require('electron').dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(f)}]});0`);
  const rotulo = (r) => a.tela.js(`(()=>{const e=document.querySelector(${JSON.stringify(`[aria-label="${r}"]`)});if(!e)throw Error('sem ${r}');e.click()})()`);
  const dialogo = (n) => ate(`diálogo ${n}`, () => a.tela.js(`!!document.querySelector('dialog[open][aria-label="${n}"]')`));
  await a.contem('Novo projeto'); await a.digitar('[name=nome]', 'Formatos'); await a.clicar('Criar projeto'); await a.contem('Altitude da câmera');
  const abre = async (n) => { await escolher(amostra(n)); await a.clicar('Adicionar dados'); await a.clicar('Escolher arquivo do computador…'); };
  const importa = async (n, quantos) => { const antes = ler().lugares.length; await abre(n); await ate(n, () => ler().lugares.length === antes + quantos); return ler().lugares.slice(antes); };

  const predios = await importa('predios.shp', 3);
  assert.equal(predios[0].nome, 'Torre São João'); assert.equal(predios[0].altura, 42.5); assert.ok(Math.abs(predios[0].pontos[0][0] + 46.636632) < 1e-5 && Math.abs(predios[0].pontos[0][1] + 23.55619) < 1e-5);
  console.log('ok  Shapefile solto em UTM, com acentos e altura');
  await rotulo('Editar Torre São João'); assert.equal(await a.tela.js(`document.querySelector('dialog[open] [name=altura]').value`), '42,5');
  await a.digitar('dialog[open] [name=altura]', '120,5'); await a.clicar('Guardar'); await ate('altura', () => ler().lugares[0].altura === 120.5);
  await espera(1500); await a.tela.js(`document.querySelector('.lugares .lugares .ir').click()`); await espera(5000); assert.ok(ler().camera.altura < 3000, 'a câmera chega perto o bastante para ver prédios'); await a.foto('13-predios'); console.log('ok  editar altura');
  await importa('dois.zip', 6); assert.ok(ler().pastas.some((p) => p.nome === 'RUAS')); console.log('ok  Shapefile em zip, com duas camadas');
  await importa('areas.mif', 3); console.log('ok  MapInfo MIF/MID');
  const n = ler().lugares.length; await abre('cidade.gpkg'); await ate('gpkg', () => ler().lugares.length > n); console.log(`ok  GeoPackage, ${ler().lugares.length - n} lugares`);
  await a.clicar('Desfazer'); await ate('desfazer', () => ler().lugares.length === n);
  const tab = path.join(pasta, 'x.tab'); writeFileSync(tab, '!table\n!version 300\nDefinition Table\n  Type NATIVE Charset "WindowsLatin1"\n'); await escolher(tab);
  await a.clicar('Adicionar dados'); await a.clicar('Escolher arquivo do computador…'); await ate('aviso do .tab', async () => /MIF/.test(await a.tela.js(`document.querySelector('.aviso')?.innerText ?? ''`))); await a.clicar('Fechar'); console.log('ok  .tab explica o que fazer');

  // Senha no endereço
  await a.clicar('Adicionar dados'); await a.tela.js(`document.querySelector('[name=modo][value=ligado]').click()`); await espera(100);
  await a.digitar('dialog[open] [name=endereco]', `${rede}/a.kml?token=abc123`); await a.contem('Este endereço tem uma senha ou chave'); await a.digitar('dialog[open] [name=nomeLigacao]', 'Rede'); await a.clicar('Ligar');
  await a.contem('Da rede'); await ate('ligação', () => ler().ligacoes.length === 1); assert.equal(await a.tela.js(`document.body.innerHTML.includes('abc123')`), false, 'a chave não aparece na tela');
  const exportar = async (botao) => { await a.clicar('Arquivo'); await a.clicar('Exportar lugares em KML…'); await dialogo('Endereços com senha ou chave'); if (botao !== 'Cancelar') await a.foto('14-segredo'); await a.clicar(botao); };
  await exportar('Cancelar'); await espera(300); assert.equal(existsSync(path.join(pasta, 'saida.kml')), false);
  const kml = () => readFileSync(path.join(pasta, 'saida.kml'), 'utf8');
  await exportar('Exportar sem esses links'); await a.contem('KML salvo'); assert.ok(!kml().includes('abc123') && kml().includes('Torre São João')); assert.ok(ler().ligacoes.length === 1);
  await exportar('Exportar assim mesmo'); await ate('com a chave', () => kml().includes('abc123')); console.log('ok  aviso de senha ao exportar');
  await a.clicar('← Projetos'); await a.contem('Novo projeto');
  await ate('recentes', () => a.tela.js(`!!document.querySelector('.recente')`)); await a.tela.js(`document.querySelector('.recente').click()`); await a.contem('Da rede'); console.log('ok  endereço que a própria pessoa pôs não gera pergunta');
  await a.clicar('← Projetos'); await a.contem('Novo projeto');

  // Projeto recebido de outra pessoa
  const recebido = path.join(pasta, 'Recebido.globolivre'), p = JSON.parse(readFileSync(arquivo, 'utf8'));
  p.nome = 'Recebido'; p.mapas.push({ ...p.mapas[0], id: 'local', nome: 'Mapa local', url: `${rede}/{z}/{x}/{y}.png` }); writeFileSync(recebido, JSON.stringify(p));
  const lerRecebido = () => JSON.parse(readFileSync(recebido, 'utf8'));
  await escolher(recebido); pedidos = 0;
  await a.clicar('Abrir projeto…'); await dialogo('Acesso à rede local'); await espera(700); assert.equal(pedidos, 0); await a.foto('15-rede'); assert.equal(await a.tela.js('document.activeElement.textContent'), 'Abrir sem acessar');
  await a.clicar('Cancelar'); await a.contem('Novo projeto'); await a.clicar('Abrir projeto…'); await dialogo('Acesso à rede local'); await a.clicar('Abrir sem acessar');
  await a.contem('Bloqueado: rede local'); await espera(2500); assert.equal(pedidos, 0, 'nada é pedido à rede local');
  await rotulo('Mostrar Torre São João'); await ate('salvar', () => lerRecebido().lugares[0].visivel === false); assert.equal(lerRecebido().mapas.length, p.mapas.length); assert.equal(lerRecebido().ligacoes.length, 1);
  await a.clicar('← Projetos'); await a.contem('Novo projeto'); await a.clicar('Abrir projeto…'); await dialogo('Acesso à rede local'); await a.clicar('Permitir'); await a.contem('Da rede');
  await a.clicar('← Projetos'); await a.contem('Novo projeto'); await a.clicar('Abrir projeto…'); await a.contem('Da rede'); console.log('ok  projeto recebido: cancelar, bloquear, permitir e lembrar');

  const recusa = await a.tela.js(`globolivre.salvar(${JSON.stringify(p)}, ${JSON.stringify(arquivo)}).then(()=>'salvou',e=>e.message)`); assert.match(recusa, /não está mais aberto/); assert.equal(ler().nome, 'Formatos'); console.log('ok  gravação atrasada não cai em outro projeto');
  await a.encerrar(); const erros = a.tela.erros.filter((e) => !e.includes(rede)); assert.deepEqual(erros, []);
} catch (e) {
  console.error('FALHOU:', e.stack, '\nerros da tela:', a?.tela.erros);
  await a?.foto('falha-formatos').catch(() => {}); a?.p.kill(); process.exitCode = 1;
} finally { servidor.closeAllConnections(); servidor.close(); await limpar(); }
