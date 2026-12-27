// Leitor do pouco de Markdown que a ajuda e as novidades usam: ## e ###, parágrafos, listas, tabelas,
// negrito, código em linha e links da web. Devolve dados, nunca HTML.

export type Trecho =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'codigo'; texto: string }
  | { tipo: 'negrito'; filhos: Trecho[] }
  | { tipo: 'link'; texto: string; url: string };

export type Bloco =
  | { tipo: 'titulo'; nivel: number; texto: Trecho[] }
  | { tipo: 'paragrafo'; texto: Trecho[] }
  | { tipo: 'lista'; numerada: boolean; itens: Trecho[][] }
  | { tipo: 'tabela'; cabeca: Trecho[][]; linhas: Trecho[][][] };

export interface Secao { titulo: string; blocos: Bloco[] }

// O código vem primeiro: o que está dentro dele fica como foi escrito.
const MARCAS = /`([^`]+)`|\*\*((?:`[^`]*`|(?!\*\*)[^`])+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function lerTrechos(texto: string): Trecho[] {
  const saida: Trecho[] = [];
  let fim = 0;
  for (const m of texto.matchAll(MARCAS)) {
    if (m.index > fim) saida.push({ tipo: 'texto', texto: texto.slice(fim, m.index) });
    if (m[1] !== undefined) saida.push({ tipo: 'codigo', texto: m[1] });
    else if (m[2] !== undefined) saida.push({ tipo: 'negrito', filhos: lerTrechos(m[2]) });
    else saida.push({ tipo: 'link', texto: m[3], url: m[4] });
    fim = m.index + m[0].length;
  }
  if (fim < texto.length) saida.push({ tipo: 'texto', texto: texto.slice(fim) });
  return saida;
}

export const textoDe = (trechos: Trecho[]): string => trechos.map((t) => (t.tipo === 'negrito' ? textoDe(t.filhos) : t.texto)).join('');

const TITULO = /^(#{1,6})\s+(.*)$/;
const ITEM = /^(-|\d+\.)\s+(.*)$/;
const celulas = (linha: string) => linha.trim().replace(/^\||\|$/g, '').split('|').map((c) => lerTrechos(c.trim()));

export function lerMarkdown(md: string): Bloco[] {
  const linhas = md.split(/\r?\n/);
  const blocos: Bloco[] = [];
  for (let i = 0; i < linhas.length;) {
    const linha = linhas[i].trim();
    const titulo = TITULO.exec(linha), item = ITEM.exec(linha);
    if (!linha) i++;
    else if (titulo) { blocos.push({ tipo: 'titulo', nivel: titulo[1].length, texto: lerTrechos(titulo[2]) }); i++; }
    else if (item) {
      const numerada = item[1] !== '-';
      const itens: Trecho[][] = [];
      for (let x; i < linhas.length && (x = ITEM.exec(linhas[i].trim())) && (x[1] !== '-') === numerada; i++) itens.push(lerTrechos(x[2]));
      blocos.push({ tipo: 'lista', numerada, itens });
    } else if (linha.startsWith('|')) {
      const tabela: string[] = [];
      for (; i < linhas.length && linhas[i].trim().startsWith('|'); i++) tabela.push(linhas[i]);
      const corpo = tabela.slice(1).filter((l) => !/^[\s|:-]+$/.test(l));
      blocos.push({ tipo: 'tabela', cabeca: celulas(tabela[0]), linhas: corpo.map(celulas) });
    } else {
      const partes = [linha];
      for (i++; i < linhas.length; i++) {
        const l = linhas[i].trim();
        if (!l || TITULO.test(l) || ITEM.test(l) || l.startsWith('|')) break;
        partes.push(l);
      }
      blocos.push({ tipo: 'paragrafo', texto: lerTrechos(partes.join(' ')) });
    }
  }
  return blocos;
}

/** Separa nos títulos ##. O que vem antes do primeiro é a abertura; o título # fica de fora. */
export function emSecoes(blocos: Bloco[]): { abertura: Bloco[]; secoes: Secao[] } {
  const abertura: Bloco[] = [], secoes: Secao[] = [];
  for (const b of blocos) {
    if (b.tipo === 'titulo' && b.nivel === 1) continue;
    if (b.tipo === 'titulo' && b.nivel === 2) secoes.push({ titulo: textoDe(b.texto), blocos: [] });
    else (secoes.at(-1)?.blocos ?? abertura).push(b);
  }
  return { abertura, secoes };
}

/** Sem acento e sem diferença de maiúscula. */
export const simplificar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Onde o termo aparece no texto original, como [começo, fim]; `null` se não aparece. */
export function achar(texto: string, termo: string): [number, number] | null {
  const alvo = simplificar(termo).replace(/\s+/g, ' ').trim();
  if (!alvo) return null;
  // `posicao[i]` é o caractere do original que deu o i-ésimo do texto simplificado.
  let simples = '';
  const posicao: number[] = [];
  let i = 0;
  for (const c of texto) {
    for (const s of simplificar(c)) { simples += s; posicao.push(i); }
    i += c.length;
  }
  const n = simples.indexOf(alvo);
  if (n < 0) return null;
  const ultimo = posicao[n + alvo.length - 1];
  return [posicao[n], ultimo + String.fromCodePoint(texto.codePointAt(ultimo)!).length];
}
