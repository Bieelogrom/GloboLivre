import assert from 'node:assert/strict';
import test from 'node:test';
import { acaoDe, ATALHOS, atalhoDe, combinacaoDe, lerAtalhos, motivoRecusa, trocarAtalho, valeNoCampo, valeSempre, type Tecla } from '../src/comum/atalhos.ts';
import { CONFIG_PADRAO, ESCALAS, lerConfig } from '../src/comum/config.ts';
import { coordenadasParaCopiar, definirSeparador, formatarCoordenadas, formatarDistancia, lerCoordenadas, type CopiaCoordenadas } from '../src/comum/projeto.ts';

const t = (key: string, code = '', mods: Partial<Tecla> = {}): Tecla => ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

test('padrões: sem repetição e todos aceitos', () => {
  assert.equal(new Set(ATALHOS.map((a) => a.padrao)).size, ATALHOS.length);
  for (const a of ATALHOS) assert.equal(motivoRecusa(a.padrao), null, a.id);
});

test('teclas viram texto', () => {
  assert.equal(combinacaoDe(t('s', 'KeyS', { ctrlKey: true })), 'Ctrl+S');
  assert.equal(combinacaoDe(t('A', 'KeyA', { ctrlKey: true, shiftKey: true })), 'Ctrl+Shift+A');
  assert.equal(combinacaoDe(t('!', 'Digit1', { ctrlKey: true, shiftKey: true })), 'Ctrl+Shift+1');
  assert.equal(combinacaoDe(t('=', 'Equal', { ctrlKey: true })), 'Ctrl+Mais');
  assert.equal(combinacaoDe(t('+', 'NumpadAdd', { ctrlKey: true })), 'Ctrl+Mais');
  assert.equal(combinacaoDe(t('+', 'Equal', { ctrlKey: true, shiftKey: true })), 'Ctrl+Mais');
  assert.equal(combinacaoDe(t('-', 'Minus', { ctrlKey: true })), 'Ctrl+Menos');
  assert.equal(combinacaoDe(t(',', 'Comma', { metaKey: true })), 'Ctrl+Vírgula');
  assert.equal(combinacaoDe(t('End', 'Numpad1')), 'End');
  assert.equal(combinacaoDe(t('Control', 'ControlLeft', { ctrlKey: true })), null);
});

test('recusa o que o sistema e os campos de texto usam', () => {
  for (const c of ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Alt+F4', 'Tab', 'Shift+Tab', 'Esc', 'Enter', 'Ctrl+Enter', 'Backspace', 'Ctrl+Backspace', 'Delete', 'Espaço', 'Ctrl+ArrowLeft', 'Ctrl+Alt+E', 'Ctrl+Dead'])
    assert.ok(motivoRecusa(c), c);
  for (const c of ['M', 'Ctrl+K', 'Alt+Shift+P', 'F5', 'Ctrl+1']) assert.equal(motivoRecusa(c), null, c);
});

test('trocar, conflito e restaurar', () => {
  const r = trocarAtalho({}, 'medir', 'Ctrl+K');
  assert.ok('atalhos' in r);
  assert.equal(atalhoDe(r.atalhos, 'medir'), 'Ctrl+K');
  assert.equal(acaoDe(r.atalhos, 'Ctrl+K'), 'medir');
  assert.equal(acaoDe(r.atalhos, 'Ctrl+D'), undefined);
  const conflito = trocarAtalho(r.atalhos, 'painel', 'Ctrl+K');
  assert.ok('erro' in conflito && conflito.erro.includes('Medir distância e área'));
  const reservado = trocarAtalho({}, 'painel', 'F1');
  assert.ok('erro' in reservado && reservado.erro.includes('Documentação'));
  assert.deepEqual(trocarAtalho(r.atalhos, 'medir', 'Ctrl+D'), { atalhos: {} });
});

test('arquivo de configuração: antigo, inválido e com repetição', () => {
  assert.deepEqual(lerConfig({ tema: 'escuro' }), { ...CONFIG_PADRAO, tema: 'escuro' });
  assert.equal(lerConfig({ fonte: 'muito-grande' }).fonte, 'muito-grande');
  assert.equal(lerConfig({ fonte: 'enorme' }).fonte, 'normal');
  assert.deepEqual(Object.keys(ESCALAS), ['pequena', 'normal', 'grande', 'muito-grande']);
  assert.deepEqual(lerConfig({ atalhos: 'x' }).atalhos, {});
  assert.deepEqual(lerAtalhos({ medir: 'Ctrl+C', painel: 7, nada: 'Ctrl+K', salvar: 'Ctrl+S', norte: 'Ctrl+K' }), { norte: 'Ctrl+K' });
  assert.deepEqual(lerAtalhos({ marcador: 'Ctrl+L', caminho: 'Ctrl+M' }), { marcador: 'Ctrl+L', caminho: 'Ctrl+M' }, 'troca entre dois vale');
  assert.deepEqual(lerAtalhos({ medir: 'Ctrl+S' }), {});
  assert.deepEqual(lerAtalhos({ medir: 'Ctrl+K', painel: 'Ctrl+K' }), { medir: 'Ctrl+K' });
  // Devolver um ao padrão pode repetir com outro trocado: nada fica em dobro.
  const p = lerAtalhos({ medir: 'Ctrl+B', painel: 'Ctrl+S' });
  assert.equal(new Set(ATALHOS.map((a) => atalhoDe(p, a.id))).size, ATALHOS.length);
});

test('formatos de cópia: exemplos e ajustes antigos', () => {
  assert.equal(coordenadasParaCopiar(-41.8231, 21.9992, 'ponto', 'decimal'), '-41.823100, 21.999200');
  assert.equal(coordenadasParaCopiar(-41.8231, 21.9992, 'virgula', 'decimal'), '-41,823100 21,999200');
  assert.equal(coordenadasParaCopiar(-0.0000001, 0, 'ponto', 'decimal'), '0.000000, 0.000000');
  const c = lerConfig({ tema: 'claro', copiarCoordenadas: 'xx', separador: 'ponto' });
  assert.deepEqual([c.copiarCoordenadas, c.separador, c.copiarEndereco], ['ponto', 'ponto', 'curto']);
});

test('o que se copia volta ao mesmo ponto na busca', () => {
  const pontos = [[-23.55052, -46.633309], [48.8584, 2.2945], [-33.8568, 151.2153], [40.6892, -74.0445], [0, 0], [-0.000001, 0.000001], [0.000001, -0.000001], [-0.0000001, -0.0000001], [-89.999999, -179.999999], [90, 180]];
  const formatos: CopiaCoordenadas[] = ['ponto', 'virgula', 'gms', 'gm', 'projeto'];
  try {
    for (const separador of ['virgula', 'ponto'] as const) {
      definirSeparador(separador);
      for (const [lat, lon] of pontos) for (const formato of formatos) for (const noProjeto of ['decimal', 'gms', 'gm'] as const) {
        const texto = coordenadasParaCopiar(lat, lon, formato, noProjeto);
        const volta = lerCoordenadas(texto);
        assert.ok(volta, texto);
        // Segundos com uma casa: cerca de 3 metros.
        assert.ok(Math.abs(volta.lat - lat) < 3e-5 && Math.abs(volta.lon - lon) < 3e-5, `${texto} -> ${volta.lat}, ${volta.lon}`);
      }
    }
  } finally { definirSeparador('virgula'); }
});

test('separador decimal da tela', () => {
  try {
    definirSeparador('ponto');
    assert.equal(formatarCoordenadas(-23.55, -46.6333, 'decimal'), '-23.55000°, -46.63330°');
    assert.equal(formatarDistancia(1500, 'metrico'), '1.50 km');
  } finally { definirSeparador('virgula'); }
  assert.equal(formatarDistancia(1500, 'metrico'), '1,50 km');
});

test('graus com hemisfério inválidos são recusados', () => {
  for (const t of [`91° 0' 0" S, 10° 0' 0" O`, `10° 60' S, 10° 0' O`, `10° 0' O, 10° 0' S`, `10° 0' S`]) assert.equal(lerCoordenadas(t), null, t);
});

test('só salvar, com Ctrl ou Alt, vale em campo e com diálogo', () => {
  assert.equal(valeSempre('salvar', 'Ctrl+S'), true);
  assert.equal(valeSempre('salvar', 'Alt+Shift+G'), true);
  assert.equal(valeSempre('salvar', 'S'), false);
  assert.equal(valeSempre('salvar', 'Shift+S'), false);
  assert.equal(valeSempre('medir', 'Ctrl+D'), false);
});

test('a Documentação abre com o cursor em um campo, menos se o atalho for algo que se digita', () => {
  for (const c of ['F1', 'F12', 'Shift+F2', 'Ctrl+H', 'Alt+H']) assert.ok(valeNoCampo('documentacao', c), c);
  for (const c of ['H', 'Shift+H', 'Vírgula']) assert.ok(!valeNoCampo('documentacao', c), c);
  assert.ok(!valeNoCampo('medir', 'F1'));
  assert.ok(!valeSempre('documentacao', 'F1'), 'com diálogo aberto continua bloqueada');
});
