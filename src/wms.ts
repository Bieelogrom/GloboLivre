// Busca a lista de camadas de um serviço WMS. O pedido é feito pelo processo principal, como o dos dados ligados.
import { api, mensagem } from './api';
import { decodificadorDe } from './comum/codificacao';
import { lerCapacidades, urlCapacidades } from './comum/wms';

export async function abrirWms(url: string, sinal: AbortSignal): Promise<ReturnType<typeof lerCapacidades>> {
  sinal.throwIfAborted();
  const pedido = urlCapacidades(url);
  let parar = () => {};
  const cancelado = new Promise<never>((_, falha) => { parar = () => falha(sinal.reason); sinal.addEventListener('abort', parar); });
  try {
    // O download já começado não é interrompido; o resultado dele é que deixa de ser esperado.
    const { bytes } = await Promise.race([api.baixar(pedido, null), cancelado]);
    const dados = new Uint8Array(bytes);
    const declarada = /^[^>]*encoding=["']([\w.-]+)["']/.exec(new TextDecoder('windows-1252').decode(dados.subarray(0, 200)))?.[1];
    return lerCapacidades(decodificadorDe(declarada ?? 'utf-8')(dados), url.trim());
  } catch (e) {
    sinal.throwIfAborted();
    throw new Error(mensagem(e));
  } finally { sinal.removeEventListener('abort', parar); }
}
