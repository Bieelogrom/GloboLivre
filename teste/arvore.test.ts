import { test } from 'node:test';
import assert from 'node:assert/strict';
import { definirSeparador, formatarContagem, lerCoordenadas } from '../src/comum/projeto.ts';

test('contagens seguem o separador escolhido', () => {
  try {
    assert.equal(formatarContagem(1234567), '1.234.567');
    definirSeparador('ponto');
    assert.equal(formatarContagem(1234567), '1,234,567');
    assert.equal(formatarContagem(999), '999');
  } finally { definirSeparador('virgula'); }
});

test('coordenadas com aspas curvas, dois apóstrofos, sem espaços e letras minúsculas', () => {
  const lat = -(23 + 33 / 60 + 1 / 3600), lon = -(46 + 38 / 60);
  for (const t of [`23°33’1”S 46°38’0”W`, `23°33‘1“S 46°38‘0“W`, `23°33′1″S 46°38′0″O`, `23°33'1''S 46°38'0''W`, `23°33’1’’S, 46°38’0’’W`,
    `23° 33’ 1” s; 46° 38’ 0” o`, `23°33'1"s 46°38'0"w`]) assert.deepEqual(lerCoordenadas(t), { lat, lon }, t);
  assert.deepEqual(lerCoordenadas(`23°33,5’S 46°38.5’W`), { lat: -(23 + 33.5 / 60), lon: -(46 + 38.5 / 60) });
});

test('texto incompleto ou ambíguo continua recusado', () => {
  for (const t of [`23°33''S 46°38''W`, `23°33’1’S 46°38’0’W`, `23°33’1”’S 46°38’0”W`, `23°33’1” 46°38’0”`, `23°33”1’S 46°38”0’W`, `23°33’1”S46°38’0”W`, `23°33’60”S 46°38’0”W`])
    assert.equal(lerCoordenadas(t), null, t);
});

test('texto longo é recusado sem demora', () => {
  const n = 200_000;
  const inicio = performance.now();
  for (const t of [`23°${' '.repeat(n)}x`, `23°33’${' '.repeat(n)}x`, `23°33’1${' '.repeat(n)}x`, `23°33’1”S${' '.repeat(n)}x`, `${'1'.repeat(n)}°`, `23°33’${'’'.repeat(n)}`, `1${' '.repeat(n)};x`])
    assert.equal(lerCoordenadas(t), null);
  assert.ok(performance.now() - inicio < 500);
});
