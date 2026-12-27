import geodesic from 'geographiclib-geodesic';
import type { Posicao } from './projeto';

/** Comprimento e área sobre o elipsoide WGS84, sem contar subidas e descidas do relevo. */
export function medir(pontos: Posicao[], fechado: boolean): { comprimento: number; area: number } {
  if (pontos.length < 2) return { comprimento: 0, area: 0 };
  const p = geodesic.Geodesic.WGS84.Polygon(!fechado);
  for (const [lon, lat] of pontos) p.AddPoint(lat, lon);
  const r = p.Compute(false, true);
  return { comprimento: r.perimeter, area: fechado ? Math.abs(r.area ?? 0) : 0 };
}

const vetor = ([lon, lat]: Posicao) => {
  const x = (lon * Math.PI) / 180, y = (lat * Math.PI) / 180;
  return [Math.cos(y) * Math.cos(x), Math.cos(y) * Math.sin(x), Math.sin(y)];
};
const graus = ([x, y, z]: number[]): Posicao => [(Math.atan2(y, x) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI];
const LIMITE_ARCO = Math.cos((170 * Math.PI) / 180);

/**
 * Entre pontos quase antípodas o caminho mais curto é indefinido e a geometria do Cesium trava:
 * insere um ponto no meio desses trechos. `fechado` inclui o trecho do último ao primeiro.
 */
export function semAntipodas(pontos: Posicao[], fechado = false): Posicao[] {
  const saida: Posicao[] = [];
  for (let i = 0; i < pontos.length; i++) {
    saida.push(pontos[i]);
    if (i === pontos.length - 1 && !fechado) break;
    const a = vetor(pontos[i]), b = vetor(pontos[(i + 1) % pontos.length]);
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= LIMITE_ARCO) continue;
    let meio = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    // Exatamente opostos: qualquer meridiano serve; escolhe um ponto a 90° do primeiro.
    if (Math.hypot(...meio) < 1e-3) meio = Math.abs(a[2]) < 0.9 ? [-a[1], a[0], 0] : [0, a[2], -a[1]];
    saida.push(graus(meio));
  }
  return saida;
}
