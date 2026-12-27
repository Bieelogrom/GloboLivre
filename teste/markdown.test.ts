import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { achar, emSecoes, lerMarkdown, lerTrechos, textoDe, type Bloco, type Trecho } from '../src/comum/markdown.ts';

test('negrito, código e link; código dentro de negrito', () => {
  assert.deepEqual(lerTrechos('a **b `c` d** `**e**` [f](https://x.org/g)'), [
    { tipo: 'texto', texto: 'a ' },
    { tipo: 'negrito', filhos: [{ tipo: 'texto', texto: 'b ' }, { tipo: 'codigo', texto: 'c' }, { tipo: 'texto', texto: ' d' }] },
    { tipo: 'texto', texto: ' ' }, { tipo: 'codigo', texto: '**e**' }, { tipo: 'texto', texto: ' ' },
    { tipo: 'link', texto: 'f', url: 'https://x.org/g' },
  ]);
  assert.equal(textoDe(lerTrechos('[x](javascript:alert(1)) <b>')), '[x](javascript:alert(1)) <b>');
});

test('títulos, parágrafos, listas, tabela e seções', () => {
  const b = lerMarkdown('# T\r\n\r\nAbre.\r\n\r\n## Um\r\n\r\n- a\r\n- b\r\n1. c\r\n\r\n### Dois\r\n| x | y |\r\n|---|---|\r\n| 1 | 2 |\r\nfim\r\ncontinua');
  const { abertura, secoes } = emSecoes(b);
  assert.equal(abertura.length, 1);
  assert.deepEqual(secoes.map((s) => s.titulo), ['Um']);
  assert.deepEqual(secoes[0].blocos.map((x) => x.tipo), ['lista', 'lista', 'titulo', 'tabela', 'paragrafo']);
  const tabela = secoes[0].blocos[3] as Extract<Bloco, { tipo: 'tabela' }>;
  assert.equal(tabela.linhas.length, 1);
  assert.equal(textoDe(tabela.linhas[0][1]), '2');
});

test('busca sem acento nem maiúscula devolve o trecho original', () => {
  const t = 'Salvamento AUTOMÁTICO do projeto';
  const [i, f] = achar(t, 'automatico')!;
  assert.equal(t.slice(i, f), 'AUTOMÁTICO');
  const composto = 'Ca\u0301lculo';
  assert.deepEqual(achar(composto, 'calc'), [0, 5]);
  assert.equal(achar(t, 'xyz'), null);
  assert.equal(achar(t, '   '), null);
});

test('a ajuda e as novidades são lidas sem sobrar marcação', () => {
  for (const arquivo of ['docs/ajuda.md', 'NOVIDADES.md']) {
    const texto = (t: Trecho[]): string => t.map((x) => (x.tipo === 'codigo' ? '' : x.tipo === 'negrito' ? texto(x.filhos) : x.texto)).join('');
    const blocos = lerMarkdown(readFileSync(arquivo, 'utf8'));
    for (const b of blocos) {
      const partes = b.tipo === 'lista' ? b.itens : b.tipo === 'tabela' ? [...b.cabeca, ...b.linhas.flat()] : [b.texto];
      for (const p of partes) assert.doesNotMatch(texto(p), /\*\*|`|\]\(/, `${arquivo}: ${texto(p)}`);
    }
    assert.ok(emSecoes(blocos).secoes.length > 1);
  }
});
