import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buscar } from '../src/busca.ts';
import { ICONES_MARCADOR } from '../src/comum/icones-marcador.ts';
import { enderecoEmFrase, lerProjeto, nomeEmFrase, type Lugar, type Projeto } from '../src/comum/projeto.ts';
import { Historico, MAX_PASSOS } from '../src/telas/historico.ts';

const lugar = (i: number, mais: Partial<Lugar> = {}): Lugar => ({ id: `l${i}`, tipo: 'ponto', nome: `L${i}`, descricao: '', cor: '#FF5230', visivel: true, pasta: null, pontos: [[-50, -20]], ...mais });
const base = (mais: object = {}) => lerProjeto({ formato: 'globolivre-projeto', versao: 2, nome: 'P', ...mais });
/** Faz como a tela: registra e aplica. */
function sessao(inicial: Projeto) {
  const h = new Historico(), s = { p: inicial, h,
    mudar(m: Partial<Projeto>, junta?: string) { h.registrar(s.p, m, junta); s.p = { ...s.p, ...m }; },
    desfazer() { const x = h.desfazer(); if (x) s.p = { ...s.p, ...x.antes }; return x?.descricao; },
    refazer() { const x = h.refazer(); if (x) s.p = { ...s.p, ...x.depois }; return x?.descricao; } };
  return s;
}

test('desfaz e refaz na ordem, dizendo o que é, sem mexer na câmera', () => {
  const s = sessao(base());
  s.mudar({ lugares: [lugar(1)] });
  s.mudar({ lugares: [{ ...s.p.lugares[0], nome: 'Casa' }] });
  s.mudar({ lugares: [{ ...s.p.lugares[0], visivel: false }] });
  s.mudar({ relevo: true });
  s.mudar({ nome: 'Outro' });
  s.p = { ...s.p, camera: { ...s.p.camera, lat: 10 } };
  assert.deepEqual([s.desfazer(), s.desfazer(), s.desfazer(), s.desfazer()], ['mudar o nome do projeto', 'mudar as configurações do projeto', 'ocultar “Casa”', 'editar “Casa”']);
  assert.equal(s.p.lugares[0].nome, 'L1');
  assert.equal(s.desfazer(), 'adicionar “L1”');
  assert.equal(s.desfazer(), undefined);
  assert.deepEqual([s.p.lugares.length, s.p.camera.lat], [0, 10]);
  assert.equal(s.refazer(), 'adicionar “L1”');
  s.mudar({ nome: 'Novo' });
  assert.equal(s.refazer(), undefined, 'mudança nova descarta o que foi desfeito');
});

test('o que não muda nada não vira passo; o mesmo gesto vira um só', () => {
  const s = sessao(base({ mapas: [{ id: 'm', nome: 'Mapa', url: 'https://x.org/{z}/{x}/{y}.png' }], lugares: [lugar(1)] }));
  s.mudar({ lugares: [{ ...s.p.lugares[0] }] });
  s.mudar({ lugares: s.p.lugares.map((l) => l) });
  s.mudar({ nome: 'P' });
  assert.equal(s.h.proximoDesfazer, undefined);
  for (const alfa of [0.8, 0.6, 0.4]) s.mudar({ mapas: [{ ...s.p.mapas[0], alfa }] }, 'alfa:m');
  s.h.fechar();
  s.mudar({ mapas: [{ ...s.p.mapas[0], alfa: 0.2 }] }, 'alfa:m');
  assert.equal(s.desfazer(), 'mudar a opacidade de “Mapa”');
  assert.equal(s.p.mapas[0].alfa, 0.4);
  s.desfazer();
  assert.equal(s.p.mapas[0].alfa, 1);
});

test('pastas, mapas e muitos lugares de uma vez têm descrição própria', () => {
  const s = sessao(base());
  const pasta = { id: 'p', nome: 'Trilhas', pai: null, visivel: true };
  s.mudar({ pastas: [pasta], lugares: [lugar(1, { pasta: 'p' }), lugar(2, { pasta: 'p' })] });
  assert.equal(s.h.proximoDesfazer!.descricao, 'adicionar a pasta “Trilhas”');
  s.mudar({ lugares: s.p.lugares.map((l) => ({ ...l, visivel: false })) });
  assert.equal(s.h.proximoDesfazer!.descricao, 'marcar ou desmarcar 2 itens');
  s.mudar({ pastas: [], lugares: [] });
  assert.equal(s.h.proximoDesfazer!.descricao, 'remover a pasta “Trilhas”');
  const mapa = (id: string) => ({ id, nome: id, url: 'https://x.org/{z}/{x}/{y}.png', credito: '', nivelMax: 19, alfa: 1, visivel: true });
  s.mudar({ mapas: [mapa('a'), mapa('b')] });
  s.mudar({ mapas: [s.p.mapas[1], s.p.mapas[0]] });
  assert.equal(s.h.proximoDesfazer!.descricao, 'mudar a ordem dos mapas');
});

test('em 10 mil lugares, o passo compartilha o que não mudou, e o histórico tem limite', () => {
  const s = sessao(base({ lugares: Array.from({ length: 10_000 }, (_, i) => lugar(i)) }));
  const antes = s.p.lugares;
  for (let i = 0; i < MAX_PASSOS + 20; i++) s.mudar({ lugares: s.p.lugares.map((l, j) => (j === i ? { ...l, nome: `N${i}` } : l)) });
  assert.equal(s.p.lugares[5000], antes[5000]);
  assert.equal(s.p.lugares[0].pontos, antes[0].pontos);
  let passos = 0;
  while (s.desfazer()) passos++;
  assert.equal(passos, MAX_PASSOS);
  assert.deepEqual([s.p.lugares[19].nome, s.p.lugares[20].nome], ['N19', 'L20'], 'os passos mais antigos saíram');
  assert.equal(s.p.lugares[21 + MAX_PASSOS], antes[21 + MAX_PASSOS]);
});

test('ícone do marcador: só o que está na lista é lido; projeto antigo continua igual', () => {
  const ler = (l: object) => base({ lugares: [{ ...lugar(1), ...l }] }).lugares[0];
  for (const i of ICONES_MARCADOR.slice(1)) assert.equal(ler({ icone: i.id }).icone, i.id);
  for (const icone of ['padrao', 'foguete', 3, null, undefined]) assert.equal('icone' in ler({ icone }), false, String(icone));
  assert.equal('icone' in ler({ tipo: 'caminho', pontos: [[0, 0], [1, 1]], icone: 'casa' }), false);
});

test('nome em frase perde os comandos de direção, e só o que tem escrita da direita para a esquerda é isolado', () => {
  assert.equal(nomeEmFrase('foto\u202egnp.exe'), 'fotognp.exe');
  assert.equal(nomeEmFrase('a\u2067b\u2069c'), 'abc');
  assert.equal(nomeEmFrase('שלום\u202c'), '\u2068שלום\u2069');
});

test('só números que não são coordenada não vão para a busca', async () => {
  const antes = globalThis.fetch;
  const pedidos: string[] = [];
  globalThis.fetch = (async (u: string) => { pedidos.push(String(u)); return new Response('[]'); }) as typeof fetch;
  try {
    for (const t of ['12345', '-23,55', '95 200', '1 2 3', '23° 99\' S']) await assert.rejects(buscar(t), /Não reconheci esses números/, t);
    assert.equal(pedidos.length, 0);
    assert.equal((await buscar('-23,55 -46,63'))[0].detalhe, 'Coordenadas');
    for (const t of ['01001-000', 'BR-101', 'Rua 25 de Março']) await buscar(t);
    assert.equal(pedidos.length, 3);
  } finally { globalThis.fetch = antes; }
});

test('D-207: registrar devolve o passo, para o Desfazer do aviso saber se ele ainda é o último', () => {
  const h = new Historico(), p = base({ lugares: [lugar(1)] });
  const passo = h.registrar(p, { lugares: [] });
  assert.ok(passo);
  assert.equal(h.proximoDesfazer, passo);
  assert.equal(h.registrar(p, { nome: 'P' }), undefined);
});

test('D-208: oito dígitos seguidos vão para a busca como CEP com traço; o aviso fala de coordenadas e de CEP', async () => {
  const antes = globalThis.fetch;
  const pedidos: (string | null)[] = [];
  globalThis.fetch = (async (u: string) => { pedidos.push(new URL(u).searchParams.get('q')); return new Response('[]'); }) as typeof fetch;
  try {
    await buscar(' 01310100 ');
    assert.deepEqual(pedidos, ['01310-100']);
    for (const t of ['1234567', '123456789']) await assert.rejects(buscar(t), /latitude e a longitude.*CEP.*01310-100/, t);
  } finally { globalThis.fetch = antes; }
});

test('D-209: no endereço, os caracteres de direção aparecem codificados, nunca removidos', () => {
  assert.equal(enderecoEmFrase('http://x/\u202egnp.kml\u200f'), 'http://x/%E2%80%AEgnp.kml%E2%80%8F');
  assert.equal(enderecoEmFrase('http://x/ação.kml'), 'http://x/ação.kml');
});

test('D-210: levar a opacidade e voltar no mesmo gesto não deixa passo nem descarta o refazer', () => {
  const s = sessao(base({ mapas: [{ id: 'm', nome: 'Mapa', url: 'https://x.org/{z}/{x}/{y}.png' }] }));
  s.mudar({ relevo: true });
  s.mudar({ nome: 'Outro' });
  s.desfazer();
  for (const alfa of [0.8, 0.5, 1]) s.mudar({ mapas: [{ ...s.p.mapas[0], alfa }] }, 'alfa:m');
  assert.equal(s.h.proximoDesfazer!.descricao, 'mudar as configurações do projeto');
  assert.equal(s.h.proximoRefazer!.descricao, 'mudar o nome do projeto');
  s.mudar({ mapas: [{ ...s.p.mapas[0], alfa: 0.3 }] }, 'alfa:m');
  assert.equal(s.desfazer(), 'mudar a opacidade de “Mapa”');
  assert.equal(s.p.mapas[0].alfa, 1);
});

test('D-200: o local inicial é opcional, conferido na leitura, e não muda a versão', () => {
  const de = (inicio?: unknown) => lerProjeto({ formato: 'globolivre-projeto', versao: 1, inicio });
  assert.deepEqual(de({ lon: -46, lat: -23, altura: 50_000 }).inicio, { lon: -46, lat: -23, altura: 50_000, direcao: 0, inclinacao: -90 });
  assert.equal(de({ lon: 999, lat: -999, altura: 5 }).inicio!.lon, 180);
  for (const ruim of [undefined, null, 'x', {}, { lon: '1', lat: 2, altura: 3 }, { lon: 1, lat: 2 }]) assert.ok(!('inicio' in de(ruim)), JSON.stringify(ruim));
});

test('D-200: local inicial com valores absurdos é deixado de fora ou trazido para os limites', () => {
  const de = (inicio: unknown) => lerProjeto({ formato: 'globolivre-projeto', versao: 1, inicio }).inicio;
  const bom = { lon: -46, lat: -23, altura: 50_000 };
  for (const ruim of [7, true, [], [1, 2, 3], 'aqui', { ...bom, lat: NaN }, { ...bom, lon: Infinity }, { ...bom, altura: '50000' }, { ...bom, altura: null }, { lat: -23, altura: 5 }])
    assert.equal(de(ruim), undefined, String(JSON.stringify(ruim)));
  assert.deepEqual(de({ lon: 1e308, lat: -1e308, altura: 1e308, direcao: 1e308, inclinacao: 'torta' }), { lon: 180, lat: -90, altura: 1e8, direcao: 360, inclinacao: -90 });
  assert.equal(de({ ...bom, altura: -1e308 })!.altura, 1);
});
