import { app, net } from 'electron';
import { podeSeguir } from './enderecos';

export const MAX_DADOS = 100 * 1024 * 1024;
const PRAZO = 60_000;
const MAX_SALTOS = 5;
const SEM_RESPOSTA = 'O endereço não respondeu. Confira se ele está certo e se há conexão.';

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
    r.on('error', () => erro(SEM_RESPOSTA));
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

/** Feito aqui, e não na tela, porque a maioria dos servidores de KML não libera acesso a páginas (CORS). */
export async function baixar(
  url: string, origem: string | null,
  conferir: (url: string, anterior: string | null) => Promise<boolean | 'sem-resposta'>, // o destino, pelo DNS (porteiro.ts)
): Promise<{ url: string; bytes: ArrayBuffer }> {
  const prazo = AbortSignal.timeout(PRAZO);
  let [atual, veioDe] = [url, origem];
  for (let i = 0; i <= MAX_SALTOS; i++) {
    const pode = podeSeguir(atual, veioDe) && await conferir(atual, veioDe);
    if (pode === 'sem-resposta') throw new Error(SEM_RESPOSTA);
    if (!pode) throw new Error('Endereço não permitido.');
    const r = await pedir(atual, prazo);
    if ('bytes' in r) return { url: atual, bytes: r.bytes };
    [veioDe, atual] = [atual, new URL(r.destino, atual).href];
  }
  throw new Error('O endereço redireciona vezes demais.');
}
