// Shapefile (.shp com .dbf, .prj e .cpg), conforme a especificação "ESRI Shapefile Technical Description" (1998) e o formato dBASE.
import { porWkt } from './coordenadas.ts';
import { automatico, decodificadorDe, type Decodificador } from './codificacao.ts';
import type { Montagem } from './montagem.ts';
import type { Posicao } from './projeto.ts';
import { Coletor, poligonos, type Conjunto, type Forma } from './vetores.ts';

const DANIFICADO = 'O Shapefile está danificado ou incompleto.';
export const ehShp = (b: Uint8Array) => b.length >= 100 && b[0] === 0 && b[1] === 0 && b[2] === 0x27 && b[3] === 0x0a;

/** Idioma gravado no byte 29 do DBF. */
const LDID: Record<number, string> = { 0x01: '437', 0x02: '850', 0x03: '1252', 0x57: '1252', 0x58: '1252', 0x59: '1252', 0xc8: '1250', 0xc9: '1251' };

/** Devolve uma função que lê a linha `i` da tabela (null quando a linha está marcada como apagada). */
function lerDbf(b: Uint8Array, cpg: string, m: Montagem): (i: number) => Record<string, string> | null {
  if (b.length < 33) throw new Error(DANIFICADO);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const total = v.getUint32(4, true), inicio = v.getUint16(8, true), tamanho = v.getUint16(10, true);
  if (!tamanho) throw new Error(DANIFICADO);
  const texto: Decodificador = decodificadorDe(cpg || LDID[b[29]] || '');
  const campos: { nome: string; tipo: string; de: number; tam: number }[] = [];
  let de = 1;
  for (let p = 32; p + 32 <= Math.min(inicio, b.length) && b[p] !== 0x0d && campos.length < 2000; p += 32) {
    const zero = b.subarray(p, p + 11).indexOf(0);
    const campo = { nome: texto(b.subarray(p, p + (zero < 0 ? 11 : zero))).trim(), tipo: String.fromCharCode(b[p + 11]), de, tam: b[p + 16] };
    de += campo.tam;
    if (campo.tipo === 'M' || campo.tipo === 'B' || campo.tipo === 'G') m.falta(`Campo de texto longo ou binário não lido: ${campo.nome}`);
    else if (campo.nome) campos.push(campo);
  }
  if (de > tamanho) throw new Error(DANIFICADO);
  return (i) => {
    const p = inicio + i * tamanho;
    if (i >= total || p + tamanho > b.length) return {};
    if (b[p] === 0x2a) return null;
    const linha: [string, string][] = [];
    for (const c of campos) {
      let t = c.tipo === 'I' && c.tam === 4 ? String(v.getInt32(p + c.de, true))
        : texto(b.subarray(p + c.de, p + c.de + c.tam)).replace(/\0/g, '').trim();
      if ((c.tipo === 'N' || c.tipo === 'F') && /^\*+$/.test(t)) t = '';
      else if (c.tipo === 'D' && /^0{8}$/.test(t)) t = '';
      else if (c.tipo === 'D' && /^\d{8}$/.test(t)) t = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}`;
      if (t) linha.push([c.nome, t]);
    }
    return Object.fromEntries(linha);
  };
}

export interface ArquivosShp { nome: string; shp: Uint8Array; dbf?: Uint8Array; prj?: Uint8Array; cpg?: Uint8Array }

export function lerShapefile(a: ArquivosShp, m: Montagem): Conjunto {
  const b = a.shp;
  if (!ehShp(b)) throw new Error(DANIFICADO);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const prj = a.prj ? automatico(a.prj).trim() : '';
  if (!a.dbf) m.c.avisos.push(`"${a.nome}" veio sem o arquivo .dbf: os itens ficaram sem atributos`);
  const linha = a.dbf ? lerDbf(a.dbf, a.cpg ? automatico(a.cpg.subarray(0, 100)).trim() : '', m) : null;
  const coletor = new Coletor();
  const declarado = v.getInt32(24, false) * 2;
  if (declarado > b.length) m.c.avisos.push(`"${a.nome}" está incompleto (cortado): só o começo foi lido`);
  const fim = Math.min(declarado, b.length);
  let p = 100;
  for (let i = 0; p + 12 <= fim && !coletor.cheio; i++) {
    const tam = v.getInt32(p + 4, false) * 2;
    const ini = p + 8;
    if (tam < 4 || ini + tam > b.length) { m.falta('Registros danificados no .shp'); break; }
    p = ini + tam;
    const atributos = linha ? linha(i) : {};
    if (atributos === null) continue; // apagado
    const tipo = v.getInt32(ini, true);
    const base = tipo % 10; // 11 a 18 têm Z e 21 a 28 têm M, depois das coordenadas x e y
    if (tipo === 0) { m.falta('Itens sem posição válida'); continue; }
    if (tipo < 0 || tipo > 28 || ![1, 3, 5, 8].includes(base)) { m.falta('Geometrias de um tipo não lido (MultiPatch)'); continue; }
    const ponto = (o: number): Posicao => [v.getFloat64(o, true), v.getFloat64(o + 8, true)];
    const formas: Forma[] = [];
    if (base === 1) {
      if (tam < 20) throw new Error(DANIFICADO);
      coletor.contar(1);
      formas.push({ tipo: 'ponto', pontos: [ponto(ini + 4)] });
    } else {
      if (tam < 40) throw new Error(DANIFICADO);
      const partes = base === 8 ? 0 : v.getInt32(ini + 36, true);
      const n = v.getInt32(base === 8 ? ini + 36 : ini + 40, true);
      const pontos = base === 8 ? ini + 40 : ini + 44 + partes * 4;
      if (partes < 0 || n < 0 || pontos + n * 16 > ini + tam) throw new Error(DANIFICADO);
      if (!coletor.contar(n)) break;
      const todos = Array.from({ length: n }, (_, k) => ponto(pontos + k * 16));
      if (base === 8) formas.push(...todos.map((q): Forma => ({ tipo: 'ponto', pontos: [q] })));
      else {
        const cortes = Array.from({ length: partes }, (_, k) => v.getInt32(ini + 44 + k * 4, true));
        const trechos = cortes.map((c, k) => {
          const ate = cortes[k + 1] ?? n;
          if (c < 0 || ate < c || ate > n) throw new Error(DANIFICADO);
          return todos.slice(c, ate);
        });
        if (base === 3) for (const t of trechos) { if (t.length > 1) formas.push({ tipo: 'caminho', pontos: t }); }
        else for (const f of poligonos(trechos)) formas.push(f);
      }
    }
    coletor.juntar({ formas, atributos });
  }
  const sistema = prj ? porWkt(prj) ?? (/(?:PROJCS|GEOGCS)\[\s*"([^"]*)"/.exec(prj.slice(0, 500))?.[1] || '.prj não reconhecido') : null;
  return { nome: a.nome, feicoes: coletor.feicoes, sistema };
}
