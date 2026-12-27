const LOCAL = /^(localhost|.*\.(localhost|local|internal|lan|home)|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[(::|f[cd]|fe[89ab]))/i;

/**
 * Um endereço digitado pela pessoa pode ser qualquer um, até da rede dela. Já um endereço que veio dentro de um
 * arquivo não pode alcançar a rede local, a não ser que o próprio arquivo tenha vindo daquela máquina.
 */
export function podeSeguir(url: string, origem: string | null): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (origem === null) return true;
  let host = '';
  try { host = new URL(origem).host; } catch { /* veio de um arquivo do computador */ }
  return u.host === host || !LOCAL.test(u.hostname);
}
