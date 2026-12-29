// Quanto detalhe desenhar de cada linha e polígono. Só vale para o desenho no globo: o projeto, a exportação, a
// medição e a ficha continuam com os pontos originais. Sem tela, para ser testado.
import type { Lugar, Posicao } from './projeto.ts';

/** Acima deste total de vértices em linhas e polígonos, o desenho passa a depender da distância. */
export const LIMITE_PESADO = 40_000;
/** Vértices que se procura não passar: acima disso, o que está fora da vista perde detalhe, e o que está nela, um nível. */
export const ORCAMENTO = 150_000;
/** Só acima disto o que está na vista fica mais grosso que um nível: estourar o orçamento é melhor que deformar. */
export const TETO = 600_000;
/** Depois de uma segunda falha de desenho, é o que ainda se desenha, a começar pelos lugares mais leves. */
export const ORCAMENTO_APOS_FALHA = 20_000;
/** Tolerância de cada nível, em graus, cerca do dobro da anterior. O nível 0 são os pontos originais. */
export const TOLERANCIAS = [0, 0.00005, 0.0001, 0.00025, 0.0005, 0.001, 0.002, 0.004, 0.008, 0.016, 0.03, 0.06, 0.12, 0.2];
export const NIVEL_MAXIMO = TOLERANCIAS.length - 1;

/** Prédios não entram: têm poucos vértices e a forma deles é o que se quer ver de perto. */
export const simplificavel = (l: Lugar) => l.tipo !== 'ponto' && l.altura === undefined;
export const contarVertices = (l: Lugar) => l.pontos.length + (l.furos?.reduce((s, f) => s + f.length, 0) ?? 0);

/** O nível mais grosso cujo erro ainda não passa do tolerado (em graus). */
export function nivelPara(tolerancia: number): number {
  let n = 0;
  while (n < NIVEL_MAXIMO && TOLERANCIAS[n + 1] <= tolerancia) n++;
  return n;
}

/**
 * Douglas-Peucker. Os pontos devolvidos são os próprios originais, na ordem, e nenhum ponto retirado fica a mais de
 * `tolerancia` graus do traçado novo; por isso a fresta entre vizinhos não passa de duas vezes esse valor.
 * Um anel (`fechado`) nunca fica com menos de três pontos.
 */
export function simplificar(pontos: Posicao[], tolerancia: number, fechado = false): Posicao[] {
  const n = pontos.length;
  if (tolerancia <= 0 || n <= (fechado ? 4 : 2)) return pontos;
  const escala = Math.max(0.05, Math.cos((pontos[n >> 1][1] * Math.PI) / 180)); // um grau de longitude encurta com a latitude
  // Os trechos são desenhados pelo caminho mais curto: um trecho longo se afastaria de uma divisa reta num paralelo.
  const maiorTrecho = Math.min(10, (180 / Math.PI) * Math.sqrt((16 * tolerancia * Math.PI) / 180));
  const total = fechado ? n + 1 : n; // o anel termina onde começou
  const x = (i: number) => pontos[i % n][0] * escala, y = (i: number) => pontos[i % n][1];
  /** O ponto entre `a` e `b` mais afastado do segmento que liga os dois, e a que distância. */
  const maisLonge = (a: number, b: number): [number, number] => {
    const ax = x(a), ay = y(a), dx = x(b) - ax, dy = y(b) - ay, c = dx * dx + dy * dy;
    let pior = a + 1, distancia = -1;
    for (let i = a + 1; i < b; i++) {
      const px = x(i) - ax, py = y(i) - ay;
      const t = c ? Math.min(1, Math.max(0, (px * dx + py * dy) / c)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > distancia) { distancia = d; pior = i; }
    }
    return [pior, Math.sqrt(Math.max(0, distancia))];
  };
  const fica = new Uint8Array(total);
  fica[0] = fica[total - 1] = 1;
  const pilha: [number, number][] = [];
  if (fechado) {
    // Começo e fim são o mesmo ponto: divide no mais afastado dele e no mais afastado de cada metade.
    const meio = maisLonge(0, total - 1)[0];
    fica[meio] = 1;
    for (const [a, b] of [[0, meio], [meio, total - 1]]) {
      if (b - a < 2) continue;
      const m = maisLonge(a, b)[0];
      fica[m] = 1;
      pilha.push([a, m], [m, b]);
    }
  } else pilha.push([0, total - 1]);
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    if (b - a < 2) continue;
    let [m, d] = maisLonge(a, b);
    if (d <= tolerancia) {
      if (Math.hypot(x(b) - x(a), y(b) - y(a)) <= maiorTrecho) continue;
      m = (a + b) >> 1;
    }
    fica[m] = 1;
    pilha.push([a, m], [m, b]);
  }
  return pontos.filter((_, i) => fica[i]);
}

export interface Item { id: string; /** metros da câmera ao ponto mais próximo do lugar */ distancia: number; naVista: boolean; nivel: number; vertices(nivel: number): number }

/**
 * Nível de cada lugar. Começa no pedido pela distância; se o total passar do orçamento, desce um nível por vez, dos mais
 * distantes para os mais próximos: primeiro o que está fora da vista, até o mais grosso se preciso; depois o que está
 * nela, um nível só; e além disso apenas para o total não passar do teto.
 */
export function planejar(itens: Item[], orcamento = ORCAMENTO, teto = TETO): Map<string, number> {
  const fila = [...itens].sort((a, b) => b.distancia - a.distancia).map((item) => ({ item, nivel: item.nivel, v: item.vertices(item.nivel) }));
  let total = fila.reduce((s, x) => s + x.v, 0);
  /** Baixa um nível de cada um, em voltas, até o total caber em `limite` ou não haver mais o que baixar. */
  const baixar = (quais: typeof fila, limite: number, voltas = NIVEL_MAXIMO) => {
    for (let volta = 0; volta < voltas && total > limite; volta++)
      for (const x of quais) {
        if (total <= limite) return;
        if (x.nivel >= NIVEL_MAXIMO) continue;
        const v = x.item.vertices(++x.nivel);
        total += v - x.v;
        x.v = v;
      }
  };
  const vistos = fila.filter((x) => x.item.naVista);
  baixar(fila.filter((x) => !x.item.naVista), orcamento);
  baixar(vistos, orcamento, 1);
  baixar(vistos, teto);
  return new Map(fila.map((x) => [x.item.id, x.nivel]));
}

/**
 * O que continua sendo desenhado depois de falhas. `corte` 0: tudo. 1: linhas e polígonos, dos mais leves aos mais
 * pesados, até o orçamento reduzido. 2: só os marcadores. 3: nada.
 */
export function aposFalha(lugares: Lugar[], corte: number): Lugar[] {
  if (corte <= 0) return lugares;
  if (corte >= 3) return [];
  const cabem = new Set<Lugar>();
  if (corte === 1) {
    let total = 0;
    for (const l of lugares.filter((x) => x.tipo !== 'ponto').sort((a, b) => contarVertices(a) - contarVertices(b))) {
      total += contarVertices(l);
      if (total > ORCAMENTO_APOS_FALHA) break;
      cabem.add(l);
    }
  }
  return lugares.filter((l) => l.tipo === 'ponto' || cabem.has(l));
}
