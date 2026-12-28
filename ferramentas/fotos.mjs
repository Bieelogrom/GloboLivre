// Tira as fotos do README com o programa de verdade, em um perfil temporário e com um projeto de demonstração.
// Uso, depois de `npm run build`: node ferramentas/fotos.mjs [pasta de saída]. Precisa de internet, por causa dos mapas.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { abrirPrograma, arquivo, ate, espera, ler, limpar } from '../teste/programa.mjs';

const destino = process.argv[2] ?? 'img/uso';
const ponto = (id, nome, lon, lat, cor, icone, pasta) => ({ id, nome, descricao: '', tipo: 'ponto', cor, visivel: true, pontos: [[lon, lat]], icone, pasta });
// Prédio inventado: um retângulo em metros a partir de um canto, com altura.
const predio = (id, nome, x, y, largura, fundo, altura, cor) => {
  const em = (dx, dy) => [-46.6372 + (x + dx) / 102_100, -23.5528 + (y + dy) / 110_750];
  return { id, nome, descricao: 'Exemplo', tipo: 'poligono', cor, visivel: true, pasta: 'q', altura, pontos: [em(0, 0), em(largura, 0), em(largura, fundo), em(0, fundo)] };
};
const demonstracao = (p) => ({
  ...p,
  pastas: [{ id: 'mir', nome: 'Mirantes', pai: null, visivel: true }, { id: 'pas', nome: 'Passeio', pai: null, visivel: true }],
  lugares: [
    ponto('a', 'Pão de Açúcar', -43.1566, -22.9493, '#FF5233', 'montanha', 'mir'),
    ponto('b', 'Corcovado', -43.2105, -22.9519, '#FFB915', 'estrela', 'mir'),
    ponto('c', 'Pedra da Gávea', -43.2846, -22.9975, '#2E9E6B', 'montanha', 'mir'),
    ponto('d', 'Jardim Botânico', -43.2243, -22.9673, '#2E9E6B', 'arvore', 'pas'),
    { id: 'e', nome: 'Orla de Copacabana', descricao: '', tipo: 'caminho', cor: '#FFB915', visivel: true, pasta: 'pas', pontos: [[-43.1655, -22.9635], [-43.1735, -22.9665], [-43.1795, -22.9715], [-43.1845, -22.9775], [-43.1875, -22.9855]] },
  ],
  camera: { lon: -43.215, lat: -23.095, altura: 10_500, direcao: 0, inclinacao: -38 },
});

const a = await abrirPrograma();
try {
  const js = (s) => a.tela.js(s);
  const foto = async (nome) => {
    await js(`document.activeElement?.blur()`); await espera(300);
    const { data } = await a.tela.c('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    writeFileSync(path.join(destino, `${nome}.jpg`), Buffer.from(data, 'base64')); console.log('foto', nome);
  };
  const tema = (t) => a.main.js(`process.mainModule.require('electron').nativeTheme.themeSource='${t}';0`);
  await a.main.js(`(()=>{const j=process.mainModule.require('electron').BrowserWindow.getAllWindows()[0];j.unmaximize();j.setContentSize(1280,800)})();0`);
  await a.contem('Novo projeto'); await a.digitar('[name=nome]', 'Rio visto de cima'); await a.clicar('Criar projeto'); await a.contem('Altitude da câmera');
  await a.clicar('← Projetos'); await a.contem('Novo projeto');
  writeFileSync(arquivo, JSON.stringify(demonstracao(ler())));
  const reabrir = async () => { await ate('recente', () => js(`!!document.querySelector('.recente')`)); await js(`document.querySelector('.recente').click()`); await a.contem('Altitude da câmera'); };
  await espera(600); await foto('inicio');
  await reabrir(); await espera(12_000); await foto('globo');
  await a.clicar('Adicionar mapa'); await a.digitar('dialog[open] input[type=search], dialog[open] header input', 'sentinel'); await a.clicar('Buscar');
  await ate('resultado', () => js(`document.querySelectorAll('dialog[open] [name=mapa-catalogo]').length > 1`), 20_000);
  await js(`[...document.querySelectorAll('dialog[open] .cat-lista label')].find((l) => /EOX/.test(l.textContent))?.click()`); await espera(3000); await foto('catalogo');
  await js(`document.querySelector('dialog[open]').close()`);

  // Prédios em 3D sobre o mapa de ruas, no tema escuro.
  await a.clicar('← Projetos'); await a.contem('Novo projeto');
  const p = ler();
  writeFileSync(arquivo, JSON.stringify({
    ...p, nome: 'Prédios de exemplo', pastas: [{ id: 'q', nome: 'Quadra', pai: null, visivel: true }],
    lugares: [predio('1', 'Torre Norte', -60, 20, 38, 34, 105, '#FF5233'), predio('2', 'Torre Sul', 10, -50, 34, 38, 72, '#FFB915'), predio('3', 'Galeria', 25, 30, 70, 32, 24, '#2E9E6B'), predio('4', 'Garagem', -70, -60, 48, 40, 14, '#2F7BD6')],
    mapas: [{ ...p.mapas[0], nome: 'Ruas (OpenStreetMap)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', credito: '© colaboradores do OpenStreetMap', nivelMax: 19 }],
    camera: { lon: -46.6372, lat: -23.5566, altura: 1130, direcao: 0, inclinacao: -38 },
  }));
  await tema('dark'); await reabrir(); await espera(11_000); await foto('predios');
} catch (e) { console.log('FALHOU', e.message); process.exitCode = 1; await a.foto('fotos-falha').catch(() => {}); } finally { await a.encerrar().catch(() => a.p.kill()); await limpar(); }
