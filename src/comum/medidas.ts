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
