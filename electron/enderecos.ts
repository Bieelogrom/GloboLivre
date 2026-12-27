import { ehLocal } from '../src/comum/enderecos.ts';

export { ehLocal };

/**
 * Um endereço digitado pela pessoa pode ser qualquer um, até da rede dela. Já um endereço que veio dentro de um
 * arquivo, ou de um redirecionamento, não pode alcançar a rede local, a não ser que tenha vindo daquela mesma máquina.
 */
export function podeSeguir(url: string, origem: string | null): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  return origem === null || mesmaMaquina(url, origem) || !ehLocal(u.hostname);
}

export function mesmaMaquina(a: string, b: string): boolean {
  try { return new URL(a).hostname === new URL(b).hostname && new URL(a).hostname !== ''; } catch { return false; }
}
