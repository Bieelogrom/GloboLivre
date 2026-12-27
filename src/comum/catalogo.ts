import type { Camera, Mapa } from './projeto';

export type MapaPronto = Omit<Mapa, 'id' | 'alfa' | 'visivel'> & { chave: string; resumo: string };

// Só entram mapas cujos termos permitem uso em outros programas, com atribuição.
export const CATALOGO: MapaPronto[] = [
  {
    chave: 'nasa', nome: 'Satélite (NASA)', resumo: 'Visão geral do planeta, sem detalhe de ruas',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
    credito: 'Imagem: Blue Marble, NASA EOSDIS GIBS', nivelMax: 8,
  },
  {
    chave: 'osm', nome: 'Ruas (OpenStreetMap)', resumo: 'Ruas, cidades e lugares do mundo todo',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    credito: '© colaboradores do OpenStreetMap', nivelMax: 19,
  },
  {
    chave: 'topo', nome: 'Topográfico (OpenTopoMap)', resumo: 'Curvas de nível, trilhas e montanhas',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    credito: '© colaboradores do OpenStreetMap, SRTM | Estilo: © OpenTopoMap (CC-BY-SA)', nivelMax: 17,
  },
];

export const novoMapa = (m: Omit<Mapa, 'id' | 'alfa' | 'visivel'>): Mapa => ({
  id: crypto.randomUUID(), nome: m.nome, url: m.url, credito: m.credito, nivelMax: m.nivelMax, alfa: 1, visivel: true,
});

const vista = (lon: number, lat: number, altura: number): Camera => ({ lon, lat, altura, direcao: 0, inclinacao: -90 });
export const LOCAIS: Record<string, { nome: string; camera: Camera }> = {
  brasil: { nome: 'Brasil', camera: vista(-52, -15, 6_500_000) },
  mundo: { nome: 'Mundo', camera: vista(-30, 5, 18_000_000) },
  saopaulo: { nome: 'São Paulo', camera: vista(-46.633, -23.55, 60_000) },
  rio: { nome: 'Rio de Janeiro', camera: vista(-43.2, -22.92, 50_000) },
  lisboa: { nome: 'Lisboa', camera: vista(-9.14, 38.72, 50_000) },
};
