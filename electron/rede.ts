import { app, net, session } from 'electron';
import { ehLocal, mesmaMaquina, podeSeguir } from './enderecos';

export const MAX_DADOS = 100 * 1024 * 1024;
const PRAZO = 60_000;
const MAX_SALTOS = 5;

type Resposta = { destino: string } | { bytes: ArrayBuffer };

/** Um pedido só. Redirecionamentos voltam para quem chamou, que confere o destino antes de ir até ele. */
function pedir(url: string, prazo: AbortSignal): Promise<Resposta> {
  return new Promise((ok, falha) => {
    const r = net.request({ url, redirect: 'manual', credentials: 'omit', cache: 'no-cache' });
    let fim = false;
    const terminar = (f: () => void) => { if (fim) return; fim = true; prazo.removeEventListener('abort', vencer); f(); };
    const erro = (texto: string) => { terminar(() => falha(new Error(texto))); r.abort(); };
    const vencer = () => erro('O endereço demorou demais para responder.');
    prazo.addEventListener('abort', vencer);
    r.setHeader('User-Agent', app.userAgentFallback);
    r.on('redirect', (_codigo, _metodo, destino) => { terminar(() => ok({ destino })); r.abort(); });
    r.on('error', () => erro('O endereço não respondeu. Confira se ele está certo e se há conexão.'));
    r.on('response', (resposta) => {
      const { statusCode } = resposta;
      if (statusCode === 401 || statusCode === 403) { erro('O servidor exige login ou não permite o acesso.'); return; }
      if (statusCode < 200 || statusCode > 299) { erro(`O servidor respondeu com erro ${statusCode}.`); return; }
      const partes: Buffer[] = [];
      let total = 0;
      resposta.on('data', (p) => {
        if (fim) return;
        total += p.length;
        if (total > MAX_DADOS) erro('Os dados passam de 100 MB.'); else partes.push(p);
      });
      resposta.on('error', () => erro('A conexão caiu antes de os dados chegarem por inteiro.'));
      resposta.on('aborted', () => erro('A conexão caiu antes de os dados chegarem por inteiro.'));
      resposta.on('end', () => terminar(() => ok({ bytes: new Uint8Array(Buffer.concat(partes)).buffer })));
    });
    if (prazo.aborted) vencer(); else r.end();
  });
}

/** Um nome público também pode apontar para a rede local: confere os IPs antes do pedido. */
async function resolveParaLocal(url: string): Promise<boolean> {
  try {
    const { endpoints } = await session.defaultSession.resolveHost(new URL(url).hostname);
    return endpoints.some((e) => ehLocal(e.family === 'ipv6' ? `[${e.address}]` : e.address));
  } catch { return false; } // sem DNS (atrás de proxy, por exemplo), o próprio pedido dirá se há erro
}

/** Feito aqui, e não na tela, porque a maioria dos servidores de KML não libera acesso a páginas (CORS). */
export async function baixar(url: string, origem: string | null): Promise<{ url: string; bytes: ArrayBuffer }> {
  const prazo = AbortSignal.timeout(PRAZO);
  let [atual, veioDe] = [url, origem];
  for (let i = 0; i <= MAX_SALTOS; i++) {
    if (!podeSeguir(atual, veioDe) || (veioDe !== null && !mesmaMaquina(atual, veioDe) && await resolveParaLocal(atual))) throw new Error('Endereço não permitido.');
    const r = await pedir(atual, prazo);
    if ('bytes' in r) return { url: atual, bytes: r.bytes };
    [veioDe, atual] = [atual, new URL(r.destino, atual).href];
  }
  throw new Error('O endereço redireciona vezes demais.');
}
