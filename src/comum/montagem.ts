// Monta o resultado de uma importação, aplicando os limites do projeto. Usado por todos os leitores.
import { ALTURA_MAX, alturaValida, MAX_ATRIBUTOS, MAX_CHAVE, MAX_VALOR, type Lugar, type Pasta, type Posicao } from './projeto.ts';

export interface LinkInterno { nome: string; href: string; pasta: string | null; visivel: boolean }
export interface Conteudo { nome: string; pastas: Pasta[]; lugares: Lugar[]; links: LinkInterno[]; avisos: string[] }

export const LIMITE_LUGARES = 10_000;
export const LIMITE_PASTAS = 10_000;
export const LIMITE_VERTICES = 2_000_000;
export const COR = '#FF5230';
// O leitor não sabe as unidades do projeto: o limite vai nas duas.
const ACIMA_DO_LIMITE = `Alturas acima de ${ALTURA_MAX} m (${(ALTURA_MAX / 0.3048).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false })} pés)`;

export const anel = (p: Posicao[]) => (p.length > 1 && p[0][0] === p.at(-1)![0] && p[0][1] === p.at(-1)![1] ? p.slice(0, -1) : p);
export const vertices = (l: { pontos: unknown[]; furos?: unknown[][] }) => l.pontos.length + (l.furos?.reduce((s, f) => s + f.length, 0) ?? 0);

/** decodeURIComponent que não derruba a leitura: um "%" solto ou uma sequência inválida ficam como estão. */
export const decodificarUrl = (t: string) => t.replace(/(?:%[0-9a-f]{2})+/gi, (trecho) => {
  try { return decodeURIComponent(trecho); } catch { return trecho; }
});

// Nomes usuais da altura de uma construção. "building_h" é "building_height" cortado nos 10 caracteres do DBF.
const CHAVES_ALTURA = ['height', 'altura', 'alt_pred', 'building_height', 'building:height', 'height_m', 'altura_m', 'bldg_height', 'bld_height', 'buildingheight', 'building_h'];

/** Os números achados nos atributos de altura, na ordem de preferência dos nomes. */
function alturasEm(atributos: Record<string, string> | undefined): number[] {
  if (!atributos) return [];
  const porNome = new Map(Object.entries(atributos).map(([k, v]) => [k.toLowerCase(), v]));
  return CHAVES_ALTURA.map((chave) => {
    const m = /^(\d{1,9}(?:[.,]\d{0,20})?(?:e[+-]?\d{1,3})?)\s?m?$/i.exec(porNome.get(chave)?.trim() ?? '');
    return m ? Number(m[1].replace(',', '.')) : NaN;
  });
}

/** Altura em metros tirada dos atributos, ou undefined se não houver um valor plausível. */
export const alturaDe = (atributos: Record<string, string> | undefined): number | undefined => alturasEm(atributos).find(alturaValida);

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decodificar = (t: string) => t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,6});/gi, (tudo, e: string) => {
  if (e[0] !== '#') return ENTIDADES[e.toLowerCase()] ?? tudo;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : tudo;
});

/** Uma passada só, para o tempo crescer na proporção do texto mesmo com marcações sem fechamento. */
function tirarMarcacoes(html: string): string {
  const minusculo = html.replace(/[A-Z]+/g, (m) => m.toLowerCase()); // só ASCII: o comprimento não muda
  let saida = '';
  let link: { url: string; inicio: number } | null = null;
  let i = 0;
  while (i < html.length) {
    const abre = html.indexOf('<', i);
    if (abre < 0) break;
    saida += html.slice(i, abre);
    i = abre;
    // Só é marcação o que começa com letra, "/", "!" ou "?": "< 5 m" é texto.
    if (!/[a-z/!?]/.test(minusculo[abre + 1] ?? '')) { saida += '<'; i++; continue; }
    if (html.startsWith('<!--', abre)) {
      const fim = html.indexOf('-->', abre + 4);
      i = fim < 0 ? html.length : fim + 3;
      continue;
    }
    const fecha = html.indexOf('>', abre + 1);
    if (fecha < 0) break; // não há mais nenhum ">": o resto é texto
    const dentro = html.slice(abre + 1, fecha);
    const nome = /^\/?[a-z][a-z0-9]*/i.exec(dentro)?.[0].toLowerCase() ?? '';
    i = fecha + 1;
    if (nome === 'script' || nome === 'style') {
      const fim = minusculo.indexOf(`</${nome}`, i);
      const depois = fim < 0 ? -1 : html.indexOf('>', fim);
      i = depois < 0 ? html.length : depois + 1;
    } else if (/^(br|\/p|\/div|\/tr|\/li|\/h\d)$/.test(nome)) saida += '\n';
    else if (nome === '/td' || nome === '/th') saida += ' ';
    else if (nome === 'a') {
      const url = /href\s*=\s*["']?(https?:[^"'\s>]+)/i.exec(dentro)?.[1];
      link = url ? { url, inicio: saida.length } : null;
    } else if (nome === '/a' && link) {
      const visto = saida.slice(link.inicio).trim();
      if (!visto) saida += link.url; else if (visto !== link.url) saida += ` (${link.url})`;
      link = null;
    }
  }
  return saida + html.slice(i);
}

/** Descrições podem trazer HTML de qualquer origem: só o texto é aproveitado, nunca o código. */
export function htmlParaTexto(html: string): string {
  const texto = decodificar(tirarMarcacoes(html.slice(0, 50_000))).replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n');
  return texto.trim().slice(0, 5000).trim();
}

export class Montagem {
  c: Conteudo = { nome: '', pastas: [], lugares: [], links: [], avisos: [] };
  private faltas = new Map<string, number>();
  private total = 0;
  private cheio = '';

  /** Verdadeiro quando não cabe mais nada: os leitores podem parar. */
  get esgotada() { return this.cheio !== ''; }

  /** Devolve o id da pasta, ou o do pai quando o limite de pastas já foi atingido. */
  pasta(nome: string, pai: string | null, visivel = true): string | null {
    if (this.c.pastas.length >= LIMITE_PASTAS) {
      const aviso = `Há mais de ${LIMITE_PASTAS.toLocaleString('pt-BR')} pastas; o conteúdo do excesso ficou na pasta de cima`;
      if (!this.c.avisos.includes(aviso)) this.c.avisos.push(aviso);
      return pai;
    }
    const id = crypto.randomUUID();
    this.c.pastas.push({ id, nome: nome.slice(0, 120).trim() || 'Pasta sem nome', pai, visivel });
    return id;
  }

  lugar(l: Omit<Lugar, 'id'>) {
    if (this.c.lugares.length >= LIMITE_LUGARES) { this.cheio = `O arquivo tem mais de ${LIMITE_LUGARES.toLocaleString('pt-BR')} lugares; só os primeiros foram lidos`; return; }
    const n = vertices(l);
    if (this.total + n > LIMITE_VERTICES) { this.cheio = `O arquivo tem mais de ${LIMITE_VERTICES.toLocaleString('pt-BR')} vértices; só os primeiros lugares foram lidos`; return; }
    this.total += n;
    let atributos = l.atributos;
    if (atributos) {
      const todos = Object.entries(atributos);
      if (todos.length > MAX_ATRIBUTOS || todos.some(([k, v]) => k.length > MAX_CHAVE || v.length > MAX_VALOR)) {
        this.falta(`Lugares com atributos encurtados (no máximo ${MAX_ATRIBUTOS} por lugar, com ${MAX_VALOR} caracteres cada)`);
        atributos = Object.fromEntries(todos.slice(0, MAX_ATRIBUTOS).map(([k, v]) => [k.slice(0, MAX_CHAVE), v.slice(0, MAX_VALOR)]));
      }
    }
    // A altura do próprio arquivo pode passar do limite; a dos atributos ainda pode servir.
    const { altura: propria, ...resto } = l;
    const altura = l.tipo === 'poligono' ? (alturaValida(propria) ? propria : alturaDe(atributos)) : undefined;
    if (l.tipo === 'poligono' && altura === undefined) {
      if (alturasEm(atributos).some((n) => n > ALTURA_MAX)) this.falta(`${ACIMA_DO_LIMITE} (o polígono entrou sem volume; o valor continua nos atributos)`);
      else if (propria !== undefined && propria > ALTURA_MAX) this.falta(`${ACIMA_DO_LIMITE} (o polígono entrou sem volume)`);
    }
    this.c.lugares.push({
      ...resto, id: crypto.randomUUID(), nome: l.nome.slice(0, 120).trim() || 'Lugar sem nome',
      ...(atributos && { atributos }), ...(altura !== undefined && { altura }),
    });
  }

  falta(oque: string, n = 1) { this.faltas.set(oque, (this.faltas.get(oque) ?? 0) + n); }

  fim(nome: string): Conteudo {
    this.c.nome ||= nome;
    for (const [oque, n] of this.faltas) this.c.avisos.push(n > 1 ? `${oque} (${n})` : oque);
    if (this.cheio) this.c.avisos.push(this.cheio);
    return this.c;
  }
}

/** Acrescenta ao primeiro arquivo, dentro da pasta do link, o que veio de um link de rede, respeitando os mesmos limites. */
export function juntar(raiz: Conteudo, parte: Conteudo, link: { nome: string; pasta: string | null; visivel: boolean }): string | null {
  const avisar = (a: string) => { if (!raiz.avisos.includes(a)) raiz.avisos.push(a); };
  const semPasta = 'Limite de pastas atingido: parte dos links de rede ficou de fora';
  if (raiz.pastas.length >= LIMITE_PASTAS) { avisar(semPasta); return null; }
  const id = crypto.randomUUID();
  raiz.pastas.push({ id, nome: link.nome.slice(0, 120).trim() || 'Link de rede', pai: link.pasta, visivel: link.visivel });
  const dentro = new Set<string>();
  for (const p of parte.pastas) {
    if (raiz.pastas.length >= LIMITE_PASTAS) { avisar(semPasta); break; }
    raiz.pastas.push({ ...p, pai: p.pai !== null && dentro.has(p.pai) ? p.pai : id });
    dentro.add(p.id);
  }
  let total = raiz.lugares.reduce((s, l) => s + vertices(l), 0);
  for (const l of parte.lugares) {
    total += vertices(l);
    if (raiz.lugares.length >= LIMITE_LUGARES || total > LIMITE_VERTICES) {
      avisar(`Os links de rede somam mais do que o limite (${LIMITE_LUGARES.toLocaleString('pt-BR')} lugares); o excesso ficou de fora`);
      break;
    }
    raiz.lugares.push({ ...l, pasta: l.pasta && dentro.has(l.pasta) ? l.pasta : id });
  }
  parte.avisos.forEach(avisar);
  return id;
}
