// Ícones próprios do GloboLivre, em traço de 24 × 24.
const TRACOS = {
  painel: 'M4 5h16v14H4zM10 5v14',
  ponto: 'M12 21c-4-5-6-7.500-6-11a6 6 0 0 1 12 0c0 3.500-2 6-6 11zM12 8v4M10 10h4',
  caminho: 'M4 18l5-9 5 6 6-10',
  poligono: 'M5 9l8-5 7 7-4 9H7z',
  medir: 'M3 16L16 3l5 5L8 21zM8 11l2 2M11 8l3 3M14 5l2 2',
  imagem: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9h.01',
  busca: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20',
  ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  pasta: 'M3 7h6l2 2h10v10H3z',
  dados: 'M12 4v10M8 10l4 4 4-4M4 16v4h16v-4',
  atualizar: 'M19 8a8 8 0 1 0 1 6M20 4v5h-5',
  info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11v5M12 8h.01',
  editar: 'M5 19l1-4L16 5l3 3L9 18z',
  abrirPastas: 'M7 6l5 5 5-5M7 13l5 5 5-5',
  fecharPastas: 'M7 11l5-5 5 5M7 18l5-5 5 5',
} as const;
export type NomeIcone = keyof typeof TRACOS;
export const Icone = ({ nome }: { nome: NomeIcone }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={TRACOS[nome]} />
  </svg>
);
