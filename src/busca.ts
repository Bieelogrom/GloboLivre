import { lerCoordenadas } from './comum/projeto';

export interface Resultado { nome: string; detalhe: string; lat: number; lon: number; area?: [oeste: number, sul: number, leste: number, norte: number] }

let ultima = 0;
/** Coordenadas são resolvidas aqui; nomes vão para o Nominatim, no máximo um pedido por segundo e só ao confirmar. */
export async function buscar(texto: string): Promise<Resultado[]> {
  const c = lerCoordenadas(texto);
  if (c) return [{ nome: texto.trim(), detalhe: 'Coordenadas', ...c }];
  const falta = ultima + 1000 - Date.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  ultima = Date.now();
  const q = new URLSearchParams({ format: 'jsonv2', limit: '6', 'accept-language': 'pt-BR', q: texto.trim().slice(0, 200) });
  let resposta: Response;
  try { resposta = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { signal: AbortSignal.timeout(12_000) }); }
  catch { throw new Error('A busca não respondeu. Confira sua conexão.'); }
  if (!resposta.ok) throw new Error('A busca está indisponível agora. Tente de novo em instantes.');
  const lista = (await resposta.json()) as { name?: string; display_name: string; lat: string; lon: string; boundingbox: string[] }[];
  return lista.map((r) => {
    const [sul, norte, oeste, leste] = r.boundingbox.map(Number);
    const nome = r.name || r.display_name.split(',')[0];
    return { nome, detalhe: r.display_name, lat: Number(r.lat), lon: Number(r.lon), area: [oeste, sul, leste, norte] };
  });
}
