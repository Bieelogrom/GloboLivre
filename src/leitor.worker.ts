import initSqlJs from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { SistemaDesconhecido } from './comum/coordenadas.ts';
import { lerDados, precisaSqlite, type Arquivo } from './comum/dados.ts';

export interface Pedido { bytes: Uint8Array; nome: string; epsg?: number; extras?: Arquivo[] }

self.onmessage = async (e: MessageEvent<Pedido>) => {
  const { bytes, nome, epsg, extras } = e.data;
  try {
    // O WebAssembly do SQLite só é carregado quando há um GeoPackage.
    const sqlite = precisaSqlite(bytes) ? await initSqlJs({ locateFile: () => wasm }) : undefined;
    self.postMessage({ ok: lerDados(bytes, nome, { epsg, extras, sqlite }) });
  } catch (erro) {
    self.postMessage({ erro: erro instanceof Error ? erro.message : String(erro), semSistema: erro instanceof SistemaDesconhecido });
  }
};
