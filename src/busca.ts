import { lerCoordenadas, lerGraus } from './comum/projeto.ts';

export interface Resultado { nome: string; detalhe: string; lat: number; lon: number; area?: [oeste: number, sul: number, leste: number, norte: number] }

// Fila única da busca por nome e da busca de endereço: o serviço aceita no máximo um pedido por segundo.
let ultima = -Infinity;
let fila: Promise<void> = Promise.resolve();
/** Espera a vez de fazer um pedido. Chamadas simultâneas entram uma atrás da outra. */
function minhaVez(): Promise<void> {
  fila = fila.then(async () => {
    // Relógio que só avança: acertar a hora do computador não trava nem adianta a fila.
    for (let falta; (falta = ultima + 1000 - performance.now()) > 0;) await new Promise((r) => setTimeout(r, Math.ceil(falta)));
    ultima = performance.now();
  });
  return fila;
}

/** Sem nenhuma palavra (as letras de hemisfério soltas não contam). Um CEP com traço é a exceção: segue para a busca. */
function soNumeros(texto: string): boolean {
  const t = texto.trim();
  return /\d/.test(t) && !/^\d{5}-\d{3}$/.test(t) && !/\p{L}/u.test(t.replace(/(?<!\p{L})[NSLOEW](?!\p{L})/giu, '').replace(/º/g, ''));
}

/** Coordenadas são resolvidas aqui; nomes vão para o Nominatim, no máximo um pedido por segundo e só ao confirmar. */
export async function buscar(texto: string): Promise<Resultado[]> {
  const c = lerCoordenadas(texto);
  if (c) return [{ nome: texto.trim(), detalhe: 'Coordenadas', ...c }];
  // Oito dígitos seguidos são um CEP escrito sem o traço, e o serviço só o entende com ele.
  const pedido = texto.trim().replace(/^(\d{5})(\d{3})$/, '$1-$2');
  if (soNumeros(pedido)) throw new Error('Não reconheci esses números. Para coordenadas, escreva a latitude e a longitude, como -23,55 -46,63. Para um CEP, escreva os 8 números, como 01310-100.');
  await minhaVez();
  const q = new URLSearchParams({ format: 'jsonv2', limit: '6', 'accept-language': 'pt-BR', q: pedido.slice(0, 200) });
  let resposta: Response;
  try { resposta = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { signal: AbortSignal.timeout(12_000) }); }
  catch { throw new Error('A busca não respondeu. Confira sua conexão.'); }
  if (!resposta.ok) throw new Error('A busca está indisponível agora. Tente de novo em instantes.');
  const lista = (await resposta.json()) as { name?: string; display_name: string; lat: string; lon: string; boundingbox: string[] }[];
  return lista.flatMap((r): Resultado[] => {
    const lat = lerGraus(String(r.lat), 90), lon = lerGraus(String(r.lon), 180);
    if (lat === null || lon === null) return [];
    const [sul, norte, oeste, leste] = r.boundingbox.map(Number);
    const detalhe = limpar(r.display_name);
    const nome = limpar(r.name || '') || detalhe.split(',')[0];
    return [{ nome, detalhe, lat, lon, area: [oeste, sul, leste, norte] }];
  });
}

// ---------------------------------------------------------------- endereço de um ponto
const MAX_ENDERECOS = 20;
const MAX_TEXTO = 300;
/** Últimos pontos pedidos, do mais antigo para o mais recente. Guardar a promessa também evita pedir duas vezes ao mesmo tempo. */
const enderecos = new Map<string, Promise<Endereco>>();
export type FormatoEndereco = 'curto' | 'completo';
type Endereco = Record<FormatoEndereco, string>;
/** "Este ponto não tem endereço" é uma resposta do serviço, não uma falha: fica guardada. */
class SemEndereco extends Error {
  constructor() { super('Não há endereço para este ponto.'); }
}

/** Endereço do ponto em uma linha. Em caso de falha, rejeita com um Error cuja mensagem pode ir direto para a tela. */
export async function enderecoDe(lat: number, lon: number, formato: FormatoEndereco = 'curto'): Promise<string> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90) throw new Error('Este ponto não tem coordenadas válidas.');
  const volta = Math.abs(lon) <= 180 ? lon : ((((lon + 180) % 360) + 360) % 360) - 180;
  const y = lat.toFixed(6), x = volta.toFixed(6), chave = `${y},${x}`;
  let pedido = enderecos.get(chave);
  if (pedido) enderecos.delete(chave); // volta para o fim da lista
  else {
    pedido = pedirEndereco(y, x);
    pedido.catch((erro) => { if (!(erro instanceof SemEndereco)) enderecos.delete(chave); });
  }
  enderecos.set(chave, pedido);
  if (enderecos.size > MAX_ENDERECOS) enderecos.delete(enderecos.keys().next().value!);
  return (await pedido)[formato];
}

/** Rua e número, bairro, cidade com a sigla do estado e CEP. Fora do Brasil, estado por extenso e país. */
function curto(dados: unknown): string {
  const a = (dados && typeof dados === 'object' ? dados : {}) as Record<string, unknown>;
  const um = (...nomes: string[]) => { for (const n of nomes) { const v = a[n]; if (typeof v === 'string' && v.trim()) return limpar(v); } return ''; };
  const rua = um('road', 'pedestrian', 'footway', 'path', 'square');
  const cidade = um('city', 'town', 'village', 'municipality');
  const brasil = a.country_code === 'br';
  const uf = brasil ? /^BR-([A-Z]{2})$/.exec(um('ISO3166-2-lvl4'))?.[1] : undefined;
  const partes = [
    rua, rua && um('house_number'), um('suburb', 'neighbourhood', 'quarter', 'city_district'),
    cidade && uf ? `${cidade} - ${uf}` : cidade, uf && cidade ? '' : um('state'), um('postcode'), brasil ? '' : um('country'),
  ].filter(Boolean);
  return umaLinha(partes.filter((p, i) => p !== partes[i - 1]).join(', '));
}

async function pedirEndereco(lat: string, lon: string): Promise<Endereco> {
  await minhaVez();
  const q = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', 'accept-language': 'pt-BR', lat, lon });
  const semResposta = (erro: unknown) => new Error((erro as Error)?.name === 'TimeoutError'
    ? 'O serviço de endereços demorou demais para responder. Tente de novo.'
    : 'Não foi possível buscar o endereço. Confira sua conexão com a internet.');
  let resposta: Response, corpo: string;
  try { resposta = await fetch(`https://nominatim.openstreetmap.org/reverse?${q}`, { signal: AbortSignal.timeout(12_000) }); }
  catch (erro) { throw semResposta(erro); }
  if (resposta.status === 429) throw new Error('Muitos pedidos ao serviço de endereços. Espere um pouco e tente de novo.');
  if (!resposta.ok) throw new Error('O serviço de endereços está indisponível agora. Tente de novo em instantes.');
  try { corpo = await resposta.text(); }
  catch (erro) { throw semResposta(erro); }
  let dados: { error?: unknown; display_name?: unknown; address?: unknown } | null = null;
  try { dados = JSON.parse(corpo); } catch { /* tratado abaixo */ }
  if (!dados || typeof dados !== 'object') throw new Error('O serviço de endereços enviou uma resposta que não deu para entender. Tente de novo em instantes.');
  const texto = !dados.error && typeof dados.display_name === 'string' ? umaLinha(dados.display_name) : '';
  if (!texto) throw new SemEndereco();
  return { completo: texto, curto: curto(dados.address) || texto };
}

/** Uma linha só, sem caracteres invisíveis (largura zero, direção) nem de controle. Acentos combinados ficam. */
function limpar(texto: string): string {
  // Os invisíveis saem antes: alguns (U+FEFF) também contam como espaço.
  return texto.replace(/[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}]+/gu, '').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
}

/** Sinais que fariam uma planilha ler o texto colado como fórmula, mesmo depois de espaço ou aspas. */
const INICIO_DE_FORMULA = /^(?:[\s,"'`“”„‘’‚«»‹›＂＇]*[=+\-@＝＋－＠])+[\s,]*/u;

/** O texto vai para a área de transferência: limpo, sem começo de fórmula e com tamanho limitado. */
function umaLinha(texto: string): string {
  const limpo = limpar(texto).replace(INICIO_DE_FORMULA, '');
  const letras = Array.from(limpo); // não corta um caractere ao meio
  return letras.length <= MAX_TEXTO ? limpo : `${letras.slice(0, MAX_TEXTO - 1).join('').trimEnd()}…`;
}
