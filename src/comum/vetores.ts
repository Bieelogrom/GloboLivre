// Parte comum a Shapefile, MapInfo e GeoPackage: feições ainda no sistema do arquivo, conversão para WGS 84 e entrega.
import { porEpsg, semConversao, SistemaDesconhecido, type Sistema } from './coordenadas.ts';
import { anel, COR, htmlParaTexto, LIMITE_LUGARES, LIMITE_VERTICES, type Montagem } from './montagem.ts';
import type { Posicao, TipoLugar } from './projeto.ts';

export interface Forma { tipo: TipoLugar; pontos: Posicao[]; furos?: Posicao[][] }
export interface Feicao { formas: Forma[]; atributos: Record<string, string> }
export interface Conjunto {
  /** Nome para mensagens e para os lugares sem nome. */
  nome: string;
  feicoes: Feicao[];
  /** Sistema reconhecido; null quando o arquivo não informa nenhum; texto quando informa um que não sabemos converter. */
  sistema: Sistema | string | null;
}

/** Guarda as feições lidas, parando nos limites para um arquivo enorme não esgotar a memória. */
export class Coletor {
  feicoes: Feicao[] = [];
  private total = 0;
  private lugares = 0;
  /** Passa um pouco do limite de propósito: a montagem é que avisa. */
  get cheio() { return this.lugares > LIMITE_LUGARES || this.total > LIMITE_VERTICES; }
  contar(n: number): boolean { this.total += n; return this.total <= LIMITE_VERTICES * 1.1; }
  juntar(f: Feicao) { this.lugares += f.formas.length; this.feicoes.push(f); }
}

const caixa = (p: Posicao[]) => p.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [Infinity, Infinity, -Infinity, -Infinity]);
function dentro([x, y]: Posicao, externo: Posicao[]): boolean {
  let sim = false;
  for (let i = 0, j = externo.length - 1; i < externo.length; j = i++) {
    const [ax, ay] = externo[i], [bx, by] = externo[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) sim = !sim;
  }
  return sim;
}

/**
 * Separa anéis soltos em polígonos com furos pelo aninhamento (anel dentro de número ímpar de outros é furo).
 * Não depende do sentido dos anéis, que nem todo programa respeita.
 */
export function poligonos(brutos: Posicao[][]): Forma[] {
  const aneis = brutos.map(anel).filter((r) => r.length > 2).slice(0, LIMITE_LUGARES);
  const caixas = aneis.map(caixa);
  const area = caixas.map(([a, b, c, d]) => (c - a) * (d - b));
  const ordem = aneis.map((_, i) => i).sort((a, b) => area[b] - area[a]);
  const saida: Forma[] = [];
  const nivel: number[] = [], externoDe: Forma[] = [];
  let contas = 0;
  for (let k = 0; k < ordem.length; k++) {
    const i = ordem[k], [a, b, c, d] = caixas[i];
    let pai = -1;
    // Do menor para o maior entre os já vistos: o primeiro que contém é o pai direto.
    for (let j = k - 1; j >= 0 && contas < 2e7; j--) {
      const o = ordem[j], [e, f, g, h] = caixas[o];
      if (a < e || b < f || c > g || d > h) continue;
      contas += aneis[o].length;
      if (dentro(aneis[i][0], aneis[o]) || dentro(aneis[i][1], aneis[o])) { pai = o; break; }
    }
    nivel[i] = pai < 0 ? 0 : nivel[pai] + 1;
    if (nivel[i] % 2) (externoDe[pai].furos ??= []).push(aneis[i]);
    else saida.push(externoDe[i] = { tipo: 'poligono', pontos: aneis[i] });
  }
  return saida;
}

const CHAVE_NOME = [/^(name|nome|title|t[ií]tulo)$/i, /^nm_/i]; // NM_ é o padrão das malhas do IBGE

/** Escolhe o sistema a usar: o do arquivo; se faltar, o informado pela pessoa; se não der, pergunta. */
function sistemaDe(c: Conjunto, m: Montagem, epsg: number | undefined): Sistema {
  if (c.sistema && typeof c.sistema === 'object') return c.sistema;
  if (epsg !== undefined) {
    const s = porEpsg(epsg);
    if (!s) throw new SistemaDesconhecido(`O código EPSG ${epsg} não está entre os sistemas que o GloboLivre converte.`);
    return s;
  }
  if (typeof c.sistema === 'string')
    throw new SistemaDesconhecido(`"${c.nome}" usa um sistema de coordenadas que não foi reconhecido (${c.sistema.slice(0, 80)}). Informe o código EPSG.`);
  for (const f of c.feicoes) for (const g of f.formas) for (const r of [g.pontos, ...(g.furos ?? [])]) for (const [x, y] of r)
    if (!(Math.abs(x) <= 360 && Math.abs(y) <= 90))
      throw new SistemaDesconhecido(`"${c.nome}" não informa o sistema de coordenadas e os valores não estão em graus: deve ser outro sistema de coordenadas (UTM, por exemplo). Informe qual é.`);
  if (c.feicoes.length) m.c.avisos.push(`"${c.nome}" não informa o sistema de coordenadas; os valores foram lidos como graus em WGS 84`);
  return { nome: 'WGS 84', graus: true, converter: semConversao };
}

export function adicionar(m: Montagem, c: Conjunto, pasta: string | null, epsg: number | undefined): void {
  const s = sistemaDe(c, m, epsg);
  let pontos = 0, ruins = 0, pequenos = 0;
  const converter = (r: Posicao[]) => r.flatMap(([x, y]): Posicao[] => {
    pontos++;
    if (!s.graus && Math.abs(x) <= 180 && Math.abs(y) <= 90) pequenos++;
    const p = s.converter(x, y);
    if (!p) { ruins++; return []; }
    return [p];
  });
  for (let i = 0; i < c.feicoes.length && !m.esgotada; i++) {
    const { formas, atributos } = c.feicoes[i];
    const convertidas = formas.flatMap((g): Forma[] => {
      const p = converter(g.pontos);
      if (p.length < { ponto: 1, caminho: 2, poligono: 3 }[g.tipo]) return [];
      const furos = g.furos?.map(converter).filter((f) => f.length > 2);
      return [{ tipo: g.tipo, pontos: p, ...(furos?.length && { furos }) }];
    });
    if (!convertidas.length) { m.falta('Itens sem posição válida'); continue; }
    const chaves = Object.keys(atributos);
    const chave = CHAVE_NOME.map((r) => chaves.find((k) => r.test(k) && atributos[k])).find((k) => k !== undefined);
    const nome = chave ? atributos[chave] : `${c.nome} ${i + 1}`;
    const descricao = chaves.find((k) => /^(description|descri[cç][aã]o)$/i.test(k));
    convertidas.forEach((g, n) => m.lugar({
      ...g, pasta, nome: convertidas.length > 1 ? `${nome.slice(0, 110)} (${n + 1})` : nome,
      descricao: descricao ? htmlParaTexto(atributos[descricao]) : '', cor: COR, visivel: true,
      ...(chaves.length && { atributos }),
    }));
  }
  if (pontos && ruins === pontos) throw new SistemaDesconhecido(`Nenhuma coordenada de "${c.nome}" faz sentido no sistema ${s.nome}. Deve ser outro sistema de coordenadas: informe qual é.`);
  if (ruins) m.falta('Pontos com coordenadas inválidas', ruins);
  if (pontos && pequenos === pontos) m.c.avisos.push(`"${c.nome}" declara ${s.nome}, mas os valores parecem estar em graus; confira a posição`);
}
