import { ehLocal } from '../src/comum/enderecos.ts';

export { ehLocal };

/** `ip` como o DNS devolve, ou como em URL.hostname. Vale também para um IPv4 escrito dentro de um IPv6. */
export function ipLocal(ip: string): boolean {
  // Nome, e não IP: só o DNS dirá para onde vai.
  if (!ip.includes(':')) return /^\d+\.\d+\.\d+\.\d+$/.test(ip) && ehLocal(ip);
  let nome: string;
  try { nome = new URL(`http://[${ip.replace(/^\[|\]$/g, '').replace(/%.*$/, '')}]`).hostname; } catch { return true; }
  // ::ffff:a.b.c.d (mapeado), 64:ff9b::a.b.c.d (NAT64) e 2002:aabb:ccdd:: (6to4).
  const dentro = /^\[(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(nome) ?? /^\[2002:([0-9a-f]{1,4}):([0-9a-f]{1,4})[:\]]/.exec(nome);
  if (!dentro) return ehLocal(nome);
  const [a, b] = [parseInt(dentro[1], 16), parseInt(dentro[2], 16)];
  return ehLocal(`${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`);
}

/**
 * Um endereço digitado pela pessoa pode ser qualquer um, até da rede dela. Já um endereço que veio dentro de um
 * arquivo, ou de um redirecionamento, não pode alcançar a rede local, a não ser que tenha vindo daquela mesma máquina.
 */
export function podeSeguir(url: string, origem: string | null): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  return origem === null || mesmaMaquina(url, origem) || !(ehLocal(u.hostname) || ipLocal(u.hostname));
}

export function mesmaMaquina(a: string, b: string): boolean {
  try { return new URL(a).hostname === new URL(b).hostname && new URL(a).hostname !== ''; } catch { return false; }
}
