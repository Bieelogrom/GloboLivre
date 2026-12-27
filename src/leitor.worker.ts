import { lerDados } from './comum/dados';

self.onmessage = (e: MessageEvent<{ bytes: Uint8Array; nome: string }>) => {
  try { self.postMessage({ ok: lerDados(e.data.bytes, e.data.nome) }); }
  catch (erro) { self.postMessage({ erro: erro instanceof Error ? erro.message : String(erro) }); }
};
