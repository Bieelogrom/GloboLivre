import {
  BillboardCollection, Cartesian3, CesiumWidget, Color, Credit, EllipsoidTerrainProvider, HeightReference,
  ImageryLayer, Math as CMath, UrlTemplateImageryProvider, VerticalOrigin,
} from 'cesium';
import { criarRelevo, falhasRelevo } from './relevo';

declare global {
  interface Window { prototipo: { evento(nome: string, dados?: unknown): void }; CESIUM_BASE_URL: string }
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cenario = new URLSearchParams(location.search).get('cenario');

const widget = new CesiumWidget($('globo'), {
  baseLayer: false,
  requestRenderMode: !cenario, // parado, não redesenha; no roteiro, desenha sempre
  maximumRenderTimeChange: Infinity,
  msaaSamples: 4,
});
const { scene, camera } = widget;
scene.globe.baseColor = Color.fromCssColorString('#3b1c4c');
let falhasMapa = 0;

function adicionarMapa(url: string, credito: string) {
  if (!/^https?:\/\//i.test(url) || !/\{z\}/.test(url) || !/\{x\}/.test(url) || !/\{-?y\}/.test(url))
    throw new Error('O endereço precisa começar com http(s) e conter {z}, {x} e {y}.');
  const provedor = new UrlTemplateImageryProvider({
    url: url.replace('{-y}', '{reverseY}'),
    credit: credito ? new Credit(credito.replace(/[<>&]/g, ''), true) : undefined,
    maximumLevel: 19,
  });
  provedor.errorEvent.addEventListener((e: { message: string }) => {
    falhasMapa++;
    $('aviso').textContent = 'Alguns quadros do mapa não carregaram.';
    console.warn('mapa:', e.message);
  });
  const camada = new ImageryLayer(provedor);
  scene.imageryLayers.add(camada);
  scene.requestRender();
  return camada;
}

let ultima = adicionarMapa('https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© colaboradores do OpenStreetMap');

const usarRelevo = (sim: boolean) => {
  scene.terrainProvider = sim ? criarRelevo() : new EllipsoidTerrainProvider();
  scene.requestRender();
};

let marcadores: BillboardCollection | undefined;
function usarMarcadores(sim: boolean, noChao: boolean) {
  if (marcadores) scene.primitives.remove(marcadores);
  marcadores = undefined;
  if (sim) {
    const c = Object.assign(document.createElement('canvas'), { width: 24, height: 32 });
    const g = c.getContext('2d')!;
    g.fillStyle = '#2B0F3A'; g.beginPath(); g.moveTo(4, 16); g.lineTo(20, 16); g.lineTo(12, 32); g.fill();
    g.fillStyle = '#FF5230'; g.beginPath(); g.arc(12, 12, 11, 0, 7); g.fill();
    g.fillStyle = '#FFF3DC'; g.beginPath(); g.arc(12, 12, 4, 0, 7); g.fill();
    marcadores = scene.primitives.add(new BillboardCollection({ scene })) as BillboardCollection;
    let s = 42; // sorteio fixo: os mesmos pontos em toda medição
    const sorteio = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 10_000; i++)
      marcadores.add({
        position: Cartesian3.fromDegrees(-46.5 + sorteio() * 4, -24 + sorteio() * 3),
        image: c as unknown as string, verticalOrigin: VerticalOrigin.BOTTOM, scale: 0.7,
        heightReference: noChao ? HeightReference.CLAMP_TO_GROUND : HeightReference.NONE,
      });
  }
  scene.requestRender();
}

// ---- Voo fixo: do globo inteiro até as montanhas entre Rio de Janeiro e Itatiaia ----
const PONTOS = [ // fração do tempo, longitude, latitude, altura (m), direção, inclinação
  [0, -52, -15, 12_000_000, 0, -90],
  [0.35, -43.2, -23.4, 60_000, 0, -50],
  [0.7, -43.8, -22.95, 12_000, -50, -25],
  [1, -44.45, -22.6, 7_000, -50, -20],
];
function voar(t: number) {
  let i = 0;
  while (i < PONTOS.length - 2 && t > PONTOS[i + 1][0]) i++;
  const [a, b] = [PONTOS[i], PONTOS[i + 1]];
  const f = Math.min(1, (t - a[0]) / (b[0] - a[0]));
  const m = (k: number) => a[k] + (b[k] - a[k]) * f;
  camera.setView({
    destination: Cartesian3.fromDegrees(m(1), m(2), Math.exp(Math.log(a[3]) * (1 - f) + Math.log(b[3]) * f)),
    orientation: { heading: CMath.toRadians(m(4)), pitch: CMath.toRadians(m(5)), roll: 0 },
  });
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function mapaPronto(limite = 15_000) {
  const fim = performance.now() + limite;
  await espera(300);
  while (!scene.globe.tilesLoaded && performance.now() < fim) await espera(50);
  return scene.globe.tilesLoaded;
}

async function medir(nome: string) {
  const relevo = nome === 'relevo' || nome === 'completo';
  const pontos = nome === 'marcadores' || nome === 'completo';
  $('painel').hidden = true;
  $('painel').style.display = 'none';
  voar(0);
  const inicioPronto = await mapaPronto();
  window.prototipo.evento('globo-pronto');
  if (relevo) usarRelevo(true);
  if (pontos) usarMarcadores(true, relevo);
  await mapaPronto();
  await espera(1000);

  const intervalos: number[] = [];
  const custos: number[] = [];
  let t0 = 0;
  const antes = scene.preUpdate.addEventListener(() => { t0 = performance.now(); });
  const depois = scene.postRender.addEventListener(() => { custos.push(performance.now() - t0); });
  window.prototipo.evento('inicio-voo');
  const DURACAO = 12_000;
  await new Promise<void>((ok) => {
    let ini = 0, ant = 0;
    const passo = (agora: number) => {
      if (!ini) ini = agora; else intervalos.push(agora - ant);
      ant = agora;
      voar(Math.min(1, (agora - ini) / DURACAO));
      if (agora - ini < DURACAO) requestAnimationFrame(passo); else ok();
    };
    requestAnimationFrame(passo);
  });
  antes(); depois();
  const t1 = performance.now();
  const finalPronto = await mapaPronto();
  const arr = (n: number) => Math.round(n * 10) / 10;
  const pct = (v: number[], p: number) => arr([...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * p)]);
  const media = intervalos.reduce((a, b) => a + b, 0) / intervalos.length;
  const gl = (scene.canvas.getContext('webgl2') as WebGL2RenderingContext | null);
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
  await espera(500);
  window.prototipo.evento('fim', {
    placa: gl && dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'desconhecida',
    tela: [scene.drawingBufferWidth, scene.drawingBufferHeight],
    fpsMedio: arr(1000 / media), quadros: intervalos.length,
    intervaloMs: { p50: pct(intervalos, 0.5), p95: pct(intervalos, 0.95), p99: pct(intervalos, 0.99), max: pct(intervalos, 1) },
    travadas50ms: intervalos.filter((v) => v > 50).length,
    quadrosPerdidosPct: arr((100 * intervalos.filter((v) => v > 25).length) / intervalos.length),
    custoCpuMs: { p50: pct(custos, 0.5), p95: pct(custos, 0.95), p99: pct(custos, 0.99) },
    esperaFinalMs: Math.round(performance.now() - t1 - 500), inicioPronto, finalPronto,
    falhasMapa, falhasRelevo: falhasRelevo.total,
  });
}

if (cenario) void medir(cenario);
else {
  camera.setView({ destination: Cartesian3.fromDegrees(-52, -15, 12_000_000) });
  $<HTMLFormElement>('form').addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      ultima = adicionarMapa($<HTMLInputElement>('url').value.trim(), $<HTMLInputElement>('credito').value.trim());
      $<HTMLInputElement>('alfa').value = '1';
      $('aviso').textContent = 'Mapa adicionado.';
    } catch (erro) { $('aviso').textContent = (erro as Error).message; }
  });
  $<HTMLInputElement>('alfa').addEventListener('input', (e) => {
    ultima.alpha = Number((e.target as HTMLInputElement).value);
    scene.requestRender();
  });
  const relevo = $<HTMLInputElement>('relevo'), pontos = $<HTMLInputElement>('marcadores');
  relevo.addEventListener('change', () => {
    usarRelevo(relevo.checked);
    if (pontos.checked) usarMarcadores(true, relevo.checked);
  });
  pontos.addEventListener('change', () => usarMarcadores(pontos.checked, relevo.checked));
  let n = 0;
  scene.postRender.addEventListener(() => { n++; });
  setInterval(() => { $('fps').textContent = n ? `${n} quadros por segundo` : 'parado (sem redesenhar)'; n = 0; }, 1000);
}
