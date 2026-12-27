// GeoPackage (.gpkg): um banco SQLite com geometrias em WKB. O SQLite é o sql.js (WebAssembly), sem módulo nativo.
import type { Database, SqlJsStatic, SqlValue } from 'sql.js';
import { porEpsg, porWkt, type Sistema } from './coordenadas.ts';
import type { Montagem } from './montagem.ts';
import type { Posicao } from './projeto.ts';
import { adicionar, Coletor, poligonos, type Forma } from './vetores.ts';

export type { SqlJsStatic };
export const ehSqlite = (b: Uint8Array) => b.length > 100 && String.fromCharCode(...b.subarray(0, 15)) === 'SQLite format 3';

/** Geometria do GeoPackage: cabeçalho "GP", envelope opcional e WKB. Devolve null quando há um tipo que não se lê (curvas). */
export function lerGeometria(b: Uint8Array, coletor: Coletor): Forma[] | null {
  if (b[0] !== 0x47 || b[1] !== 0x50) return null;
  const envelope = [0, 32, 48, 48, 64][(b[3] >> 1) & 7];
  if (envelope === undefined) return null;
  if (b[3] & 0x10) return []; // geometria vazia
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8 + envelope;
  const formas: Forma[] = [];
  const geometria = (nivel: number): boolean => {
    const le = v.getUint8(p) === 1;
    const codigo = v.getUint32(p + 1, le);
    p += 5;
    // Z e M aparecem como milhares (ISO) ou como bits altos (EWKB); só x e y são usados.
    const n = codigo & 0x1fffffff, tipo = n % 1000, dim = Math.floor(n / 1000);
    const z = dim === 1 || dim === 3 || (codigo & 0x80000000) !== 0, m = dim === 2 || dim === 3 || (codigo & 0x40000000) !== 0;
    if (codigo & 0x20000000) p += 4;
    const passo = 8 * (2 + Number(z) + Number(m));
    const quantos = () => { const q = v.getUint32(p, le); p += 4; if (q * 4 > b.length - p) throw new RangeError(); return q; };
    const ponto = (): Posicao => { const q: Posicao = [v.getFloat64(p, le), v.getFloat64(p + 8, le)]; p += passo; return q; };
    const lista = () => {
      const q = quantos();
      if (q * passo > b.length - p || !coletor.contar(q)) throw new RangeError();
      return Array.from({ length: q }, ponto);
    };
    if (tipo === 1) {
      const q = ponto();
      coletor.contar(1);
      if (!Number.isNaN(q[0])) formas.push({ tipo: 'ponto', pontos: [q] });
    } else if (tipo === 2) {
      const q = lista();
      if (q.length > 1) formas.push({ tipo: 'caminho', pontos: q });
    } else if (tipo === 3) {
      const aneis: Posicao[][] = [];
      for (let i = quantos(); i > 0; i--) aneis.push(lista());
      // No WKB o primeiro anel é o externo e os demais são furos.
      const limpos = aneis.map((r) => poligonos([r])[0]?.pontos);
      if (limpos[0]) {
        const furos = limpos.slice(1).filter((r) => r !== undefined);
        formas.push({ tipo: 'poligono', pontos: limpos[0], ...(furos.length && { furos }) });
      }
    } else if (tipo >= 4 && tipo <= 7) {
      if (nivel > 8) return false;
      for (let i = quantos(); i > 0; i--) if (!geometria(nivel + 1)) return false;
    } else return false;
    return true;
  };
  return geometria(0) ? formas : null;
}

const aspas = (nome: string) => `"${nome.replace(/"/g, '""')}"`;
function consultar(db: Database, sql: string, limite: number): SqlValue[][] {
  const s = db.prepare(sql);
  try {
    const linhas: SqlValue[][] = [];
    while (linhas.length < limite && s.step()) linhas.push(s.get());
    return linhas;
  } finally { s.free(); }
}

function sistemaDoSrs(db: Database, id: SqlValue): Sistema | string {
  // -1 e 0 são, pela norma, "cartesiano indefinido" e "geográfico indefinido": é preciso perguntar.
  if (id === -1 || id === 0) return 'sistema indefinido no GeoPackage';
  const s = db.prepare('SELECT srs_name, organization, organization_coordsys_id, definition FROM gpkg_spatial_ref_sys WHERE srs_id = ?');
  try {
    s.bind([Number(id)]);
    if (!s.step()) return `srs_id ${String(id)} sem definição`;
    const [nome, org, codigo, definicao] = s.get();
    const conhecido = String(org).toUpperCase() === 'EPSG' ? porEpsg(Number(codigo)) : null;
    return conhecido ?? porWkt(String(definicao)) ?? `${String(nome)}, ${String(org)}:${String(codigo)}`;
  } finally { s.free(); }
}

export function lerGeopackage(bytes: Uint8Array, sqlite: SqlJsStatic, m: Montagem, epsg: number | undefined): void {
  // Um arquivo em modo WAL não abre na memória; sem o -wal ao lado, voltar ao modo comum é seguro.
  const copia = bytes.slice();
  if (copia[18] === 2) copia[18] = copia[19] = 1;
  const db = new sqlite.Database(copia);
  try {
    let tabelas: SqlValue[][];
    try {
      tabelas = consultar(db, `SELECT c.table_name, g.column_name, g.srs_id FROM gpkg_contents c
        JOIN gpkg_geometry_columns g ON lower(g.table_name) = lower(c.table_name) WHERE c.data_type = 'features' ORDER BY c.table_name`, 1000);
    } catch { throw new Error('O arquivo não é um GeoPackage válido ou está danificado.'); }
    if (!tabelas.length) throw new Error('O GeoPackage não tem nenhuma tabela de feições (imagens em GeoPackage ainda não são lidas).');
    const coletor = new Coletor();
    for (const [tabela, coluna, srs] of tabelas) {
      const nome = String(tabela).slice(0, 120);
      if (coletor.cheio || m.esgotada) { m.c.avisos.push(`A tabela "${nome}" não foi lida: o limite foi atingido`); continue; }
      const de = coletor.feicoes.length;
      try {
        const literal = String(tabela).replace(/'/g, "''");
        const chaves = new Set(consultar(db, `SELECT name FROM pragma_table_info('${literal}') WHERE pk > 0`, 100).map((l) => l[0]));
        const s = db.prepare(`SELECT * FROM ${aspas(String(tabela))}`);
        try {
          const colunas = s.getColumnNames();
          const g = colunas.findIndex((c) => c.toLowerCase() === String(coluna).toLowerCase());
          if (g < 0) throw new Error('sem coluna');
          while (!coletor.cheio && s.step()) {
            const linha = s.get();
            const blob = linha[g];
            let formas: Forma[] | null = [];
            if (blob instanceof Uint8Array) try { formas = lerGeometria(blob, coletor); } catch { m.falta('Geometrias danificadas'); continue; }
            if (!formas) { m.falta('Geometrias de um tipo não lido (curvas)'); continue; }
            const atributos = Object.fromEntries(linha.flatMap((x, i): [string, string][] =>
              i !== g && !chaves.has(colunas[i]) && x !== null && !(x instanceof Uint8Array) && x !== '' ? [[colunas[i], String(x)]] : []));
            if (formas.length) coletor.juntar({ formas, atributos });
            else m.falta('Itens sem posição válida');
          }
        } finally { s.free(); }
      } catch { m.c.avisos.push(`A tabela "${nome}" não pôde ser lida por inteiro`); }
      const feicoes = coletor.feicoes.slice(de);
      adicionar(m, { nome, feicoes, sistema: sistemaDoSrs(db, srs) }, m.pasta(nome, null), epsg);
    }
  } finally { db.close(); }
}
