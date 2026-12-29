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
  configurarPrograma: 'M10.1 5.3L10.5 2.6L13.5 2.6L13.9 5.3L15.4 5.9L17.6 4.3L19.7 6.4L18.1 8.6L18.7 10.1L21.4 10.5L21.4 13.5L18.7 13.9L18.1 15.4L19.7 17.6L17.6 19.7L15.4 18.1L13.9 18.7L13.5 21.4L10.5 21.4L10.1 18.7L8.6 18.1L6.4 19.7L4.3 17.6L5.9 15.4L5.3 13.9L2.6 13.5L2.6 10.5L5.3 10.1L5.9 8.6L4.3 6.4L6.4 4.3L8.6 5.9zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  visaoPadrao: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  documento: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  aparencia: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 4v16M12 8h5M12 12h8M12 16h5',
  formatos: 'M9 4L7 20M17 4l-2 16M5 9h15M4 15h15',
  teclado: 'M3 6h18v12H3zM7 10h.01M10.500 10h.01M14 10h.01M17 10h.01M8 14h8',
  novoProjeto: 'M4 4h16v16H4zM12 8v8M8 12h8',
  inicio: 'M3 11l9-7 9 7M6 9v11h12V9M10 20v-6h4v6',
} as const;
export type NomeIcone = keyof typeof TRACOS;
export const Icone = ({ nome }: { nome: NomeIcone }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={TRACOS[nome]} />
  </svg>
);
