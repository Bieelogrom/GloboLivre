// MapInfo Interchange Format: .mif (geometria e sistema de coordenadas) e .mid (atributos).
import { porCoordSys } from './coordenadas.ts';
import { decodificadorDe } from './codificacao.ts';
import type { Montagem } from './montagem.ts';
import type { Posicao } from './projeto.ts';
import { Coletor, poligonos, type Conjunto, type Forma } from './vetores.ts';

const DANIFICADO = 'O arquivo MIF está danificado e não pôde ser lido.';
const inicio = (b: Uint8Array) => String.fromCharCode(...b.subarray(0, 60)).replace(/^\xef\xbb\xbf/, '').trimStart();
export const ehMif = (b: Uint8Array) => /^version\s+\d/i.test(inicio(b));
export const ehTab = (b: Uint8Array) => /^!table/i.test(inicio(b));
export const AVISO_TAB = 'O formato nativo do MapInfo (.tab, com .dat, .map e .id) ainda não é lido. No MapInfo, use "Tabela > Exportar" e escolha MapInfo Interchange (.mif); no QGIS, exporte como "MapInfo MIF" ou GeoPackage.';

const CHARSETS: Record<string, string> = {
  WINDOWSLATIN1: '1252', WINDOWSLATIN2: '1250', WINDOWSCYRILLIC: '1251', CODEPAGE850: '850', CODEPAGE437: '437', UTF8: 'UTF8', ISO88591: '88591',
};

/** Linhas de um CSV do MID: aspas protegem o separador, a quebra de linha e, dobradas, a própria aspa. */
function* linhasMid(t: string, separador: string): Generator<string[]> {
  let campos: string[] = [], atual = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c !== '"') atual += c; else if (t[i + 1] === '"') { atual += '"'; i++; } else aspas = false;
    } else if (c === '"' && !atual) aspas = true;
    else if (c === separador) { campos.push(atual); atual = ''; }
    else if (c === '\n') { campos.push(atual); yield campos; campos = []; atual = ''; }
    else if (c !== '\r') atual += c;
  }
  if (atual || campos.length) { campos.push(atual); yield campos; }
}

export function lerMif(nome: string, mif: Uint8Array, mid: Uint8Array | undefined, m: Montagem): Conjunto {
  const cabecaAscii = String.fromCharCode(...mif.subarray(0, 2000));
  const texto = decodificadorDe(CHARSETS[/^charset[ \t]+"([^"]*)"/im.exec(cabecaAscii)?.[1].toUpperCase().replace(/[^A-Z0-9]/g, '') ?? ''] ?? '');
  const t = texto(mif).replace(/^\uFEFF/, '');
  const marca = /^data[ \t]*\r?$/im.exec(t);
  if (!marca) throw new Error(DANIFICADO);
  const cabecalho = t.slice(0, Math.min(marca.index, 200_000)).split('\n').map((l) => l.trim());

  let separador = '\t', coordsys = '', escala = [1, 1, 0, 0];
  const colunas: { nome: string; tipo: string }[] = [];
  for (let i = 0; i < cabecalho.length; i++) {
    const l = cabecalho[i];
    let r: RegExpExecArray | null;
    if ((r = /^delimiter\s+"(.)"/i.exec(l))) separador = r[1];
    else if ((r = /^coordsys\s+(.*)/i.exec(l))) coordsys = r[1];
    else if ((r = /^transform\s+(.*)/i.exec(l))) {
      const [a, b, c, d] = r[1].split(',').map(Number);
      escala = [a || 1, b || 1, c || 0, d || 0];
    } else if ((r = /^columns\s+(\d+)/i.exec(l))) {
      for (let k = Math.min(Number(r[1]), 2000); k > 0; k--) {
        const c = /^(\S+)\s+(\w+)/.exec(cabecalho[++i] ?? '');
        if (!c) throw new Error(DANIFICADO);
        colunas.push({ nome: c[1], tipo: c[2].toLowerCase() });
      }
    }
  }

  if (colunas.length && !mid) m.c.avisos.push(`"${nome}" veio sem o arquivo .mid: os itens ficaram sem atributos`);
  const linhas = mid && colunas.length ? linhasMid(texto(mid).replace(/^\uFEFF/, ''), separador) : null;
  const atributos = (): Record<string, string> => {
    const v = linhas?.next().value;
    if (!v) return {};
    return Object.fromEntries(colunas.flatMap((c, i): [string, string][] => {
      let x = (v[i] ?? '').trim();
      if (c.tipo === 'date' && /^\d{8}$/.test(x)) x = `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`;
      return x ? [[c.nome, x]] : [];
    }));
  };

  // Palavras da seção de dados; textos entre aspas nunca são confundidos com comandos.
  const dados = t.slice(marca.index + marca[0].length).matchAll(/"(?:[^"\r\n]|"")*"?|[^\s,()"]+/g);
  let adiante: string | undefined;
  const espiar = (): string | undefined => adiante ??= dados.next().value?.[0];
  const proxima = () => { const p = espiar(); adiante = undefined; return p; };
  const numero = () => { const n = Number(proxima()); if (!Number.isFinite(n)) throw new Error(DANIFICADO); return n; };
  const contagem = () => { const n = numero(); if (!Number.isInteger(n) || n < 0 || n > 1e7) throw new Error(DANIFICADO); return n; };
  const coletor = new Coletor();
  const ponto = (): Posicao => { const x = numero(), y = numero(); return [x * escala[0] + escala[2], y * escala[1] + escala[3]]; };
  const lista = (n: number) => {
    const p: Posicao[] = [];
    if (coletor.contar(n)) for (let i = 0; i < n; i++) p.push(ponto());
    return p;
  };
  const retangulo = (): Posicao[] => { const [a, b] = ponto(), [c, d] = ponto(); return [[a, b], [c, b], [c, d], [a, d]]; };
  const caminho = (p: Posicao[]): Forma[] => (p.length > 1 ? [{ tipo: 'caminho', pontos: p }] : []);

  /** Lê o objeto que começa com `comando`; devolve null para o que não é geometria (estilos). */
  const objeto = (comando: string, nivel: number): Forma[] | null => {
    if (comando === 'none') return [];
    if (comando === 'point') { coletor.contar(1); return [{ tipo: 'ponto', pontos: [ponto()] }]; }
    if (comando === 'line') return caminho(lista(2));
    if (comando === 'pline') {
      let partes = 1;
      if (espiar()?.toLowerCase() === 'multiple') { proxima(); partes = contagem(); }
      const f: Forma[] = [];
      for (let i = 0; i < partes && !coletor.cheio; i++) f.push(...caminho(lista(contagem())));
      return f;
    }
    if (comando === 'region') {
      const aneis: Posicao[][] = [];
      for (let i = contagem(); i > 0 && !coletor.cheio; i--) aneis.push(lista(contagem()));
      return poligonos(aneis);
    }
    if (comando === 'multipoint') return lista(contagem()).map((p): Forma => ({ tipo: 'ponto', pontos: [p] }));
    if (comando === 'rect') return poligonos([retangulo()]);
    if (comando === 'roundrect') { const r = retangulo(); numero(); return poligonos([r]); }
    if (comando === 'ellipse') {
      const [[a, b], , [c, d]] = retangulo();
      coletor.contar(64);
      return poligonos([Array.from({ length: 64 }, (_, i): Posicao =>
        [(a + c) / 2 + (Math.abs(c - a) / 2) * Math.cos((i * Math.PI) / 32), (b + d) / 2 + (Math.abs(d - b) / 2) * Math.sin((i * Math.PI) / 32)])]);
    }
    if (comando === 'arc') { for (let i = 0; i < 6; i++) numero(); m.falta('Arcos do MapInfo'); return []; }
    if (comando === 'text') { proxima(); for (let i = 0; i < 4; i++) numero(); m.falta('Textos do MapInfo'); return []; }
    if (comando === 'collection') {
      const f: Forma[] = [];
      for (let i = contagem(); i > 0 && !coletor.cheio; i--) {
        let p = proxima()?.toLowerCase();
        while (p && !['region', 'pline', 'multipoint', 'line', 'point'].includes(p)) p = proxima()?.toLowerCase(); // estilos entre as partes
        if (!p || nivel > 2) throw new Error(DANIFICADO);
        f.push(...objeto(p, nivel + 1)!);
      }
      return f;
    }
    return null;
  };

  while (!coletor.cheio) {
    const comando = proxima()?.toLowerCase();
    if (comando === undefined) break;
    if (comando === 'label') { proxima(); proxima(); continue; } // "Label Line ..." é estilo, não uma linha
    const formas = objeto(comando, 0);
    if (!formas) continue;
    const linha = atributos(); // cada objeto, mesmo sem geometria, ocupa uma linha do .mid
    if (formas.length) coletor.juntar({ formas, atributos: linha });
    else if (comando === 'none') m.falta('Itens sem posição válida');
  }
  return { nome, feicoes: coletor.feicoes, sistema: coordsys ? porCoordSys(coordsys) ?? `CoordSys ${coordsys}` : null };
}
