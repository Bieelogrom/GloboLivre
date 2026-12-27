declare module 'geographiclib-geodesic' {
  interface Poligono { AddPoint(lat: number, lon: number): void; Compute(inverso: boolean, comSinal: boolean): { perimeter: number; area?: number } }
  const geodesic: { Geodesic: { WGS84: { Polygon(linha: boolean): Poligono } } };
  export default geodesic;
}
