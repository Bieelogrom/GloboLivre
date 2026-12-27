import { CustomHeightmapTerrainProvider, WebMercatorTilingScheme } from 'cesium';

// Blocos abertos "Terrain Tiles" (AWS Open Data), codificação Terrarium: altura = R*256 + G + B/256 - 32768.
const BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const LADO = 33;
const NIVEL_MAX = 13;
const PX = 256;
const LIMITE = 200;

const cache = new Map<string, Promise<Float32Array>>();

async function baixar(chave: string): Promise<Float32Array> {
  const r = await fetch(`${BASE}/${chave}.png`);
  if (!r.ok) throw new Error(`relevo ${r.status}`);
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(PX, PX).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  img.close();
  const d = ctx.getImageData(0, 0, PX, PX).data;
  const h = new Float32Array(PX * PX);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return h;
}

function bloco(z: number, x: number, y: number) {
  const chave = `${z}/${x}/${y}`;
  let p = cache.get(chave);
  if (!p) {
    p = baixar(chave).catch((e) => {
      cache.delete(chave);

      throw e;
    });
    cache.set(chave, p);
    if (cache.size > LIMITE) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/** Baixa o bloco do mundo inteiro, que o globo usaria primeiro e fica guardado para ele. */
export const relevoDisponivel = () => bloco(0, 0, 0).then(() => true, () => false);

/** Altura do chão direto nos dados: serve para lugares que ainda não estão desenhados na tela. */
export async function alturaDoChao(lon: number, lat: number): Promise<number> {
  const n = 2 ** 12;
  const y = ((1 - Math.asinh(Math.tan((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)) / Math.PI) / 2) * n;
  const x = Math.min(n - 1e-6, ((lon + 180) / 360) * n);
  const h = await bloco(12, Math.floor(x), Math.floor(y));
  return h[Math.floor((y % 1) * PX) * PX + Math.floor((x % 1) * PX)];
}

export function criarRelevo() {
  return new CustomHeightmapTerrainProvider({
    width: LADO,
    height: LADO,
    tilingScheme: new WebMercatorTilingScheme(),
    credit: 'Relevo: Terrain Tiles (Mapzen, AWS Open Data) e fontes',
    // Além do nível máximo, recorta a parte correspondente do bloco ancestral.
    callback: async (x, y, nivel) => {
      const sobe = Math.max(0, nivel - NIVEL_MAX);
      const div = 2 ** sobe;
      const origem = await bloco(nivel - sobe, Math.floor(x / div), Math.floor(y / div));
      const x0 = ((x % div) / div) * (PX - 1);
      const y0 = ((y % div) / div) * (PX - 1);
      const passo = (PX - 1) / div / (LADO - 1);
      const saida = new Float32Array(LADO * LADO);
      for (let j = 0; j < LADO; j++)
        for (let i = 0; i < LADO; i++)
          saida[j * LADO + i] = origem[Math.round(y0 + j * passo) * PX + Math.round(x0 + i * passo)];
      return saida;
    },
  });
}
