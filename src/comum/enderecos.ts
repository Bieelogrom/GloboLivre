// Endereços que pedem cuidado: os da rede local e os que levam senha ou chave. Usado pela janela e pelo processo principal. Sem dependências.
import type { Projeto } from './projeto.ts';

const FAIXAS = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[(::|f[cd]|fe[89ab]))/i;

/** `nome` como em URL.hostname: IPv6 entre colchetes. Nome sem ponto só existe na rede de quem usa. */
export const ehLocal = (nome: string): boolean =>
  FAIXAS.test(nome) || /(^|\.)(localhost|local|internal|lan|home)\.?$/i.test(nome) || (!nome.includes('.') && nome[0] !== '[');

const servidor = (url: string): string | null => { try { return new URL(url).hostname; } catch { return null; } };

/** Fim de nome público: ponto e um sufixo só de letras (ou internacional), que nunca é lido como número de IP. */
const SUFIXO = /\.(xn--[a-z0-9-]+|[a-z]{2,})\.?$/i;

/** Diz se o endereço, ou um modelo de mapa depois de preenchido, pode chegar à rede local. */
function alcancaRedeLocal(url: string): boolean {
  // O motor do globo desfaz %7B e %7D antes de preencher o modelo: confere o endereço como ele o verá.
  const modelo = url.replace(/%7b/gi, '{').replace(/%7d/gi, '}');
  // Os campos viram números. Se um muda o nome do servidor, ou sobra chave nele, só um nome público escapa.
  const [um, dois] = ['1', '2'].map((n) => servidor(modelo.replace(/\{[^{}]*\}/g, n)));
  if (um === null || dois === null) return true; // servidor que não se entende
  const variavel = um !== dois || /[{}]|%7[bd]/i.test(um);
  return [um, dois].some((h) => ehLocal(h) || ehLocal(h.replace(/\.$/, '')) || (variavel && !SUFIXO.test(h)));
}

/** Endereços distintos de mapas e dados ligados do projeto cujo servidor é da rede local. */
export const enderecosLocais = (p: Projeto): string[] =>
  [...new Set([...p.mapas, ...p.ligacoes].map((x) => x.url))].filter(alcancaRedeLocal);

const OCULTO = '•••';
/** Palavras que, sozinhas no nome de um parâmetro (api_key, X-Amz-Signature, accessToken), indicam segredo. */
const PALAVRAS = /^(appid|tk|key|token|secret|password|passwd|pass|pwd|senha|chave|sig|signature|auth|authorization|credential|credentials|jwt)$/;
/** As mesmas, coladas em outra palavra (apikey, accesstoken). Só as que não dão falso positivo, como "monkey". */
const COLADAS = /(token|secret|password|passwd|senha|signature|(api|access|auth|private|client|subscription|app|map)key|appid)$/;
/** Chaves que se reconhecem pelo formato, qualquer que seja o lugar: JWT e outros formatos de prefixo conhecido. */
const FORMATOS = /(?:[ps]k\.)?eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]+)?|AIza[\w-]{30,}/g;
/** Campo do modelo de mapa: é preenchido pelo programa, não é segredo. */
const CAMPOS = /^(\{(s|x|y|z|-y)\})*$/;

const decodificado = (t: string) => { try { return decodeURIComponent(t); } catch { return t; } };
const nomeSecreto = (nome: string) => {
  const palavras = decodificado(nome).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return palavras.some((p) => PALAVRAS.test(p)) || COLADAS.test(palavras.join(''));
};

function parametro(tudo: string, nome: string, valor: string): string {
  if (CAMPOS.test(valor)) return tudo;
  if (nomeSecreto(nome)) return `${nome}=${OCULTO}`;
  // Um endereço dentro de outro (serviço intermediário) também pode levar a chave.
  const dentro = decodificado(valor);
  return /^https?:/i.test(dentro) && temSegredo(dentro) ? `${nome}=${OCULTO}` : tudo;
}

/** O endereço como pode ser mostrado na tela: usuário, senha e chaves trocados por "•••". */
export function semSegredo(url: string): string {
  const semLogin = url.replace(/^(\s*[a-z][\w+.-]*:[/\\]*)([^/\\?#]*)@/i, (tudo, inicio: string, login: string) =>
    (login.replace(':', '') ? `${inicio}${OCULTO}@` : tudo));
  const corte = semLogin.search(/[?#]/);
  const [caminho, resto] = corte < 0 ? [semLogin, ''] : [semLogin.slice(0, corte), semLogin.slice(corte)];
  return (
    caminho
      .replace(/([^/=;]+)=([^/;]*)/g, parametro)
      // /token/abc123def: só quando o trecho seguinte é longo e mistura letras e números.
      .replace(/(\/(?:key|apikey|api_key|token|access_token|secret|password|senha)\/)(?=[^/]*\d)(?=[^/]*[a-z])[\w.~%-]{8,}/gi, `$1${OCULTO}`) +
    resto.replace(/([^=&#?;]+)=([^&#]*)/g, parametro)
  ).replace(FORMATOS, OCULTO);
}

/** Usuário ou senha no endereço, ou um parâmetro ou trecho com cara de chave de acesso. */
export const temSegredo = (url: string): boolean => semSegredo(url) !== url;
