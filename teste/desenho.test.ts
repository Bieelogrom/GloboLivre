// Simplificação do desenho e limite do histórico por tamanho (D-205), com geometria inventada.
import assert from 'node:assert/strict';
import test from 'node:test';
import { aposFalha, contarVertices, NIVEL_MAXIMO, nivelPara, ORCAMENTO_APOS_FALHA, planejar, simplificar, TOLERANCIAS } from '../src/comum/desenho.ts';
import { lerProjeto, type Lugar, type Posicao, type Projeto } from '../src/comum/projeto.ts';
import { Historico, MAX_BYTES } from '../src/telas/historico.ts';

/** Distância, em graus (longitude encurtada), do ponto ao traçado. */
function ate([x, y]: Posicao, linha: Posicao[], escala: number) {
  let menor = Infinity;
  for (let i = 1; i < linha.length; i++) {
    const [ax, ay] = linha[i - 1], [bx, by] = linha[i];
    const dx = (bx - ax) * escala, dy = by - ay, px = (x - ax) * escala, py = y - ay;
    const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    menor = Math.min(menor, Math.hypot(px - t * dx, py - t * dy));
  }
  return menor;
}
const divisa: Posicao[] = Array.from({ length: 4000 }, (_, i) => [-50 + i / 1000, -10 + 0.3 * Math.sin(i / 90) + 0.002 * Math.sin(i)]);

test('simplifica sem se afastar mais que o tolerado, só com pontos originais', () => {
  for (const tolerancia of TOLERANCIAS.slice(1)) {
    const s = simplificar(divisa, tolerancia);
    assert.ok(s.length < divisa.length || tolerancia < 0.002, `${tolerancia}: ${s.length}`);
    assert.equal(s[0], divisa[0]); assert.equal(s.at(-1), divisa.at(-1));
    assert.ok(s.every((p) => divisa.includes(p)));
    // A escala usada é a do meio do trecho; a folga cobre a diferença.
    for (const p of divisa) assert.ok(ate(p, s, Math.cos((10 * Math.PI) / 180)) <= tolerancia * 1.02, `fresta com ${tolerancia}`);
  }
  assert.equal(simplificar(divisa, 0), divisa);
});

test('o anel continua sendo um anel, por maior que seja a tolerância', () => {
  const ilha: Posicao[] = Array.from({ length: 200 }, (_, i) => [0.001 * Math.cos(i / 32), 0.001 * Math.sin(i / 32)]);
  const s = simplificar(ilha, 1, true);
  assert.ok(s.length >= 3 && s.length <= 6, `${s.length}`);
  assert.equal(new Set(s.map(String)).size, s.length);
});

test('uma divisa reta num paralelo não vira um arco longo', () => {
  const paralelo: Posicao[] = Array.from({ length: 2000 }, (_, i) => [-120 + i / 80, 49]);
  const s = simplificar(paralelo, 0.016);
  const maior = Math.max(...s.slice(1).map((p, i) => p[0] - s[i][0]));
  assert.ok(maior <= 10 && s.length < 40, `${maior} graus, ${s.length} pontos`);
});

test('nível pela tolerância e orçamento pelos mais próximos', () => {
  assert.equal(nivelPara(0), 0);
  assert.equal(nivelPara(0.00004), 0);
  assert.equal(TOLERANCIAS[nivelPara(0.005)], 0.004);
  assert.equal(TOLERANCIAS[nivelPara(0.00013)], 0.0001);
  assert.equal(nivelPara(100), NIVEL_MAXIMO);
  const item = (id: string, distancia: number, naVista = true) => ({ id, distancia, naVista, nivel: 0, vertices: (n: number) => 100 - 5 * n });
  const itens = [item('longe', 3), item('perto', 1), item('fora', 2, false)];
  const niveis = (orcamento: number, teto: number) => Object.fromEntries(planejar(itens, orcamento, teto));
  assert.deepEqual(niveis(300, 600), { longe: 0, perto: 0, fora: 0 });
  assert.deepEqual(niveis(290, 600), { longe: 0, perto: 0, fora: 2 }); // primeiro o que não se vê, um nível por vez
  assert.equal(niveis(230, 600).fora, NIVEL_MAXIMO);
  assert.deepEqual(niveis(10, 600), { longe: 1, perto: 1, fora: NIVEL_MAXIMO }); // na vista, um nível só: estoura o orçamento
  assert.deepEqual(niveis(10, 180), { longe: 6, perto: 5, fora: NIVEL_MAXIMO }); // o teto, dos mais distantes em diante
});

/** A tolerância pedida a `metros` de distância: um pixel numa tela de 650 pontos de altura. */
const umPixel = (metros: number) => (metros * 2 * Math.tan(Math.PI / 6)) / 650 / 111_320;
const itemReal = (id: string, pontos: Posicao[], metros: number, fechado: boolean) => ({
  id, distancia: metros, naVista: true, nivel: nivelPara(umPixel(metros)), vertices: (n: number) => simplificar(pontos, TOLERANCIAS[n], fechado).length,
});

test('trilha de 200 mil pontos em 10 km, vista a 8 km, continua sendo a trilha', () => {
  const trilha: Posicao[] = Array.from({ length: 200_000 }, (_, i) => [-46.6 + (i / 200_000) * 0.098, -23.5 + 0.004 * Math.sin(i / 900) + 0.00004 * Math.sin(i * 1.7)]);
  const nivel = planejar([itemReal('t', trilha, 8000, false)]).get('t')!;
  assert.ok(TOLERANCIAS[nivel] <= 2 * umPixel(8000), `${TOLERANCIAS[nivel]} graus`);
  const desenho = simplificar(trilha, TOLERANCIAS[nivel]);
  assert.ok(desenho.length > 100, `${desenho.length} pontos`);
  const escala = Math.cos((23.5 * Math.PI) / 180);
  for (let i = 0; i < trilha.length; i += 997) assert.ok(ate(trilha[i], desenho, escala) <= 2 * umPixel(8000));
});

test('10 mil lotes de 20 vértices a 15 km: o erro fica em até dois pixels', () => {
  const lote = (i: number): Posicao[] => Array.from({ length: 20 }, (_, k) =>
    [-46.6 + (i % 100) * 0.0005 + 0.0002 * Math.cos((k * Math.PI) / 10), -23.5 + Math.floor(i / 100) * 0.0005 + 0.0002 * Math.sin((k * Math.PI) / 10)]);
  const lotes = Array.from({ length: 10_000 }, (_, i) => itemReal(`l${i}`, lote(i), 15_000 + i, true));
  const niveis = planejar(lotes);
  assert.ok([...niveis.values()].every((n) => TOLERANCIAS[n] <= 2 * umPixel(25_000)));
});

const lugar = (id: string, tipo: Lugar['tipo'], n: number): Lugar =>
  ({ id, tipo, nome: id, descricao: '', cor: '#FF5230', visivel: true, pasta: null, pontos: divisa.slice(0, n) });

test('depois de falhas saem primeiro os mais pesados', () => {
  const lista = [lugar('marco', 'ponto', 1), lugar('leve', 'caminho', 100), ...Array.from({ length: 6 }, (_, i) => lugar(`pesado${i}`, 'caminho', 4000))];
  const ids = (corte: number) => aposFalha(lista, corte).map((l) => l.id);
  assert.equal(aposFalha(lista, 0), lista);
  const um = aposFalha(lista, 1);
  assert.ok(um.some((l) => l.id === 'leve') && um.length < lista.length);
  assert.ok(um.reduce((s, l) => s + (l.tipo === 'ponto' ? 0 : contarVertices(l)), 0) <= ORCAMENTO_APOS_FALHA);
  assert.deepEqual(ids(2), ['marco']);
  assert.deepEqual(ids(3), []);
});

const projeto = (lugares: Lugar[]): Projeto => ({ ...lerProjeto({ formato: 'globolivre-projeto', versao: 2 }), lugares });

test('histórico: passos grandes saem pelo tamanho; o mais novo fica sempre', () => {
  const h = new Historico();
  let atual = projeto(Array.from({ length: 40_000 }, (_, i) => lugar(`l${i}`, 'ponto', 1)));
  for (let i = 0; i < 100; i++) {
    const lugares = atual.lugares.map((l) => ({ ...l, visivel: !l.visivel }));
    h.registrar(atual, { lugares });
    atual = { ...atual, lugares };
  }
  let passos = 0, soma = 0;
  for (let p = h.desfazer(); p; p = h.desfazer()) { passos++; soma += p.peso; }
  assert.ok(passos >= 2 && passos < 50, `${passos} passos`);
  assert.ok(soma <= MAX_BYTES, `${soma}`);

  const enorme = new Historico();
  const grande = projeto([{ ...lugar('g', 'caminho', 2), pontos: Array.from({ length: 3_000_000 }, (): Posicao => [0, 0]) }]);
  const passo = enorme.registrar(grande, { lugares: [] })!;
  assert.ok(passo.peso > MAX_BYTES);
  assert.equal(enorme.proximoDesfazer, passo);
});

test('histórico: projeto pequeno continua com 100 passos', () => {
  const h = new Historico();
  let atual = projeto([lugar('a', 'caminho', 10)]);
  for (let i = 0; i < 130; i++) {
    const lugares = [{ ...atual.lugares[0], nome: `n${i}` }];
    h.registrar(atual, { lugares });
    atual = { ...atual, lugares };
  }
  let passos = 0;
  while (h.desfazer()) passos++;
  assert.equal(passos, 100);
});
