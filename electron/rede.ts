import { app, net } from 'electron';
import { podeSeguir } from './enderecos';

export const MAX_DADOS = 100 * 1024 * 1024;

/** Feito aqui, e não na tela, porque a maioria dos servidores de KML não libera acesso a páginas (CORS). */
export async function baixar(url: string, origem: string | null): Promise<{ url: string; bytes: ArrayBuffer }> {
  if (!podeSeguir(url, origem)) throw new Error('Endereço não permitido.');
  let r: Response;
  try {
    r = await net.fetch(url, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': app.userAgentFallback } });
  } catch { throw new Error('O endereço não respondeu. Confira se ele está certo e se há conexão.'); }
  const final = r.url || url;
  if (!podeSeguir(final, origem)) { void r.body?.cancel(); throw new Error('Endereço não permitido.'); }
  if (r.status === 401 || r.status === 403) throw new Error('O servidor exige login ou não permite o acesso.');
  if (!r.ok || !r.body) throw new Error(`O servidor respondeu com erro ${r.status}.`);
  const partes: Uint8Array[] = [];
  let total = 0;
  const leitor = r.body.getReader();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > MAX_DADOS) { void leitor.cancel(); throw new Error('Os dados passam de 100 MB.'); }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { bytes.set(p, i); i += p.length; }
  return { url: final, bytes: bytes.buffer };
}
