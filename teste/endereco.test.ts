// Endereço de um ponto e fila do serviço de busca. Tudo com fetch simulado: nenhum pedido sai para a rede.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buscar, enderecoDe } from '../src/busca.ts';

let pedidos: { url: URL; quando: number }[] = [];
let responder: (url: URL) => Response | Promise<Response>;
globalThis.fetch = (async (alvo: string) => {
  const url = new URL(alvo);
  pedidos.push({ url, quando: performance.now() });
  return responder(url);
}) as typeof fetch;

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
const normal = (url: URL) => json(url.pathname === '/search' ? [] : { display_name: `Rua ${url.searchParams.get('lat')}` });
const comecar = (r: typeof responder = normal) => { pedidos = []; responder = r; };
const intervalos = () => pedidos.slice(1).map((p, i) => p.quando - pedidos[i].quando);

// Primeiro, com o relógio de verdade (leva uns 2 segundos).
test('chamadas simultâneas das duas buscas saem uma por segundo', async () => {
  comecar();
  const inicio = performance.now();
  await Promise.all([enderecoDe(1, 1), buscar('Recife'), enderecoDe(2, 2)]);
  assert.deepEqual(pedidos.map((p) => p.url.pathname), ['/reverse', '/search', '/reverse']);
  // Conta do começo: com o computador ocupado, o primeiro pedido pode ser medido com atraso.
  pedidos.forEach((p, i) => assert.ok(p.quando - inicio >= i * 1000, `pedido ${i + 1} saiu aos ${p.quando - inicio} ms`));
});

// Daqui em diante o relógio é simulado, para não esperar um segundo por pedido.
test('demais casos', async (t) => {
  let agora = performance.now();
  const esperar = globalThis.setTimeout;
  t.mock.method(performance, 'now', () => agora);
  globalThis.setTimeout = ((f: () => void, ms = 0) => { agora += ms; setImmediate(f); }) as unknown as typeof setTimeout;
  t.after(() => { globalThis.setTimeout = esperar; });

  await t.test('envia só as coordenadas, com 6 casas e longitude normalizada', async () => {
    comecar();
    await enderecoDe(-23.550520123, 313.366691987);
    const u = pedidos[0].url;
    assert.equal(u.origin + u.pathname, 'https://nominatim.openstreetmap.org/reverse');
    assert.deepEqual(Object.fromEntries(u.searchParams), { format: 'jsonv2', addressdetails: '1', 'accept-language': 'pt-BR', lat: '-23.550520', lon: '-46.633308' });
    await enderecoDe(0, -540);
    assert.equal(pedidos[1].url.searchParams.get('lon'), '-180.000000');
  });

  await t.test('recusa valores inválidos sem pedir nada', async () => {
    comecar();
    for (const [lat, lon] of [[NaN, 0], [0, NaN], [91, 0], [-91, 0], [0, Infinity]])
      await assert.rejects(enderecoDe(lat, lon), { message: 'Este ponto não tem coordenadas válidas.' });
    assert.equal(pedidos.length, 0);
  });

  await t.test('não repete o mesmo ponto, nem em chamadas simultâneas', async () => {
    comecar();
    const [a, b] = await Promise.all([enderecoDe(10, 10), enderecoDe(10.0000001, 370)]);
    assert.equal(a, b);
    assert.equal(await enderecoDe(10, 10), a);
    assert.equal(pedidos.length, 1);
  });

  await t.test('guarda só os últimos 20 pontos', async () => {
    comecar();
    for (let i = 0; i < 20; i++) await enderecoDe(30, i);
    await enderecoDe(30, 0); // usado de novo: passa a ser o mais recente
    await enderecoDe(30, 20); // sai o ponto 1
    assert.equal(pedidos.length, 21);
    await enderecoDe(30, 0);
    assert.equal(pedidos.length, 21);
    await enderecoDe(30, 1);
    assert.equal(pedidos.length, 22);
    for (const i of intervalos()) assert.ok(i >= 990);
  });

  const falhas: [string, () => Response | Promise<Response>, RegExp][] = [
    ['sem internet', () => Promise.reject(new TypeError('fetch failed')), /^Não foi possível buscar o endereço\. Confira sua conexão com a internet\.$/],
    ['tempo esgotado', () => Promise.reject(new DOMException('x', 'TimeoutError')), /demorou demais/],
    ['tempo esgotado no meio da resposta', () => new Response(new ReadableStream({ start: (c) => c.error(new DOMException('x', 'TimeoutError')) })), /demorou demais/],
    ['limite de uso', () => new Response('', { status: 429 }), /^Muitos pedidos/],
    ['serviço fora', () => new Response('<html>', { status: 503 }), /indisponível/],
    ['resposta que não é JSON', () => new Response('<html>'), /não deu para entender/],
    ['resposta JSON nula', () => json(null), /não deu para entender/],
  ];
  for (const [i, [nome, resposta, mensagem]] of falhas.entries()) {
    await t.test(`${nome}: mensagem clara, e o ponto pode ser pedido de novo`, async () => {
      comecar(resposta);
      await assert.rejects(enderecoDe(40, i), { name: 'Error', message: mensagem });
      responder = normal;
      assert.equal(await enderecoDe(40, i), 'Rua 40.000000');
      assert.equal(pedidos.length, 2);
    });
  }

  await t.test('ponto sem endereço: mensagem própria, guardada', async () => {
    comecar(() => json({ error: 'Unable to geocode' }));
    for (let i = 0; i < 2; i++) await assert.rejects(enderecoDe(0, -30), { message: 'Não há endereço para este ponto.' });
    assert.equal(pedidos.length, 1);
    comecar(() => json({ display_name: ' \n\u0000 ' }));
    await assert.rejects(enderecoDe(0, -31), /Não há endereço/);
  });

  await t.test('devolve uma linha limpa e de tamanho limitado', async () => {
    comecar(() => json({ display_name: ' Rua A,\r\n\tCentro\u0000\u2028\u202eBrasil ' }));
    assert.equal(await enderecoDe(50, 1), 'Rua A, Centro Brasil');
    responder = () => json({ display_name: '𝔸'.repeat(1000) });
    const longo = await enderecoDe(50, 2);
    assert.equal(Array.from(longo).length, 300);
    assert.ok(longo.endsWith('𝔸…'));
  });

  await t.test('formato curto e completo do mesmo ponto, com um só pedido', async () => {
    const sp = { road: 'Praça da Sé', suburb: 'Sé', city: 'São Paulo', state: 'São Paulo', 'ISO3166-2-lvl4': 'BR-SP', postcode: '01001-000', country: 'Brasil', country_code: 'br' };
    comecar(() => json({ display_name: 'Marco zero, Praça da Sé, Brasil', address: sp }));
    assert.equal(await enderecoDe(60, 1), 'Praça da Sé, Sé, São Paulo - SP, 01001-000');
    assert.equal(await enderecoDe(60, 1, 'completo'), 'Marco zero, Praça da Sé, Brasil');
    assert.equal(pedidos.length, 1);
    responder = () => json({ display_name: 'x', address: { house_number: '9', town: 'São José do Rio Claro', state: 'Mato Grosso', 'ISO3166-2-lvl4': 'BR-MT', country_code: 'br' } });
    assert.equal(await enderecoDe(60, 2), 'São José do Rio Claro - MT'); // número sem rua não diz nada
    responder = () => json({ display_name: 'x', address: { road: 'Praça Dom Pedro IV', house_number: '42', city: 'Lisboa', postcode: '1100-202', country: 'Portugal', country_code: 'pt' } });
    assert.equal(await enderecoDe(60, 3), 'Praça Dom Pedro IV, 42, Lisboa, 1100-202, Portugal');
    responder = () => json({ display_name: 'Ilha sem nome', address: {} });
    assert.equal(await enderecoDe(60, 4), 'Ilha sem nome');
  });

  await t.test('o endereço não começa como fórmula de planilha', async () => {
    const casos: [string, string][] = [
      ['=1+1', '1+1'], ['+55 Rua A', '55 Rua A'], ['-Rua B', 'Rua B'], ['@soma', 'soma'], ['＝＋－＠Rua C', 'Rua C'],
      [' " =cmd', 'cmd'], ["'“@x", 'x'], ['\u200B\uFEFF=y', 'y'], ['= - "+ z', 'z'],
      ['Rua D - Centro, a=b @c', 'Rua D - Centro, a=b @c'], ['"Praça" E', '"Praça" E'],
    ];
    for (const [i, [entrada, saida]] of casos.entries()) {
      comecar(() => json({ display_name: entrada }));
      assert.equal(await enderecoDe(70, i), saida);
      assert.equal(await enderecoDe(70, i, 'completo'), saida);
    }
    comecar(() => json({ display_name: 'x', address: { road: '=Rua F', house_number: '-2', city: 'Recife' } }));
    assert.equal(await enderecoDe(71, 1), 'Rua F, -2, Recife'); // o meio não muda
    comecar(() => json({ display_name: 'x', address: { road: '=', city: 'Recife' } }));
    assert.equal(await enderecoDe(71, 2), 'Recife');
  });

  await t.test('tira caracteres invisíveis sem quebrar acentos; sem sobra, não há endereço', async () => {
    comecar(() => json({ display_name: 'Sa\u0303o\u200B Jo\u200C\u200Dse\u0301\u2060\uFEFF\u00AD' }));
    assert.equal(await enderecoDe(72, 1), 'Sa\u0303o Jose\u0301');
    for (const [i, vazio] of ['\u200B\u2060', ' "=+-@ '.replace('"', ''), '＝'].entries()) {
      comecar(() => json({ display_name: vazio }));
      await assert.rejects(enderecoDe(73, i), { message: 'Não há endereço para este ponto.' });
    }
  });

  await t.test('buscar limpa nome e detalhe e descarta resultado sem ponto válido', async () => {
    const r = { name: 'Re\u200Bcife\n', display_name: 'Recife,\u202e PE\u0000', lat: '-8.05', lon: '-34.9', boundingbox: ['-9', '-7', '-36', '-34'] };
    comecar(() => json([r, { ...r, lat: '' }, { ...r, lon: '200' }, { ...r, lat: null }, { ...r, lon: undefined }, { ...r, name: '\u200B', display_name: '-Olinda, PE' }]));
    assert.deepEqual(await buscar('Recife'), [
      { nome: 'Recife', detalhe: 'Recife, PE', lat: -8.05, lon: -34.9, area: [-36, -9, -34, -7] },
      { nome: '-Olinda', detalhe: '-Olinda, PE', lat: -8.05, lon: -34.9, area: [-36, -9, -34, -7] },
    ]);
  });
});
