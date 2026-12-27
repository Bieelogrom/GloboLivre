// Regras de proteção do processo principal, sem Electron para poderem ser testadas.
import { existsSync } from 'node:fs';

/** Opções de linha de comando que abrem o programa a controle de fora ou desligam uma proteção. */
export const OPCOES_PROIBIDAS = [
  'remote-debugging-port', 'remote-debugging-pipe', 'remote-allow-origins', 'inspect', 'inspect-brk', 'js-flags',
  'ignore-certificate-errors', 'ignore-certificate-errors-spki-list', 'allow-insecure-localhost', 'allow-running-insecure-content',
  'disable-web-security', 'disable-site-isolation-trials', 'host-resolver-rules', 'host-rules', 'no-sandbox', 'disable-gpu-sandbox',
  'renderer-cmd-prefix', 'utility-cmd-prefix', 'gpu-launcher', 'browser-subprocess-path', 'load-extension',
  'proxy-server', 'proxy-pac-url', 'log-net-log', 'ssl-key-log-file', 'single-process', 'auth-server-allowlist',
];

/** Caminho em servidor de rede (\\servidor\pasta ou \\?\UNC\...): só olhar para ele já faz o Windows se conectar. */
export function ehDeRede(caminho: string): boolean {
  const c = caminho.replace(/\//g, '\\');
  if (!c.startsWith('\\\\')) return false;
  const local = /^\\\\[?.]\\([a-z]:|volume\{)/i; // \\?\C:\... e \\?\Volume{...} são discos deste computador
  return !local.test(c);
}

/** Para a lista de recentes: um caminho de rede não é consultado, e fica como disponível até a pessoa clicar. */
export const existeSemTocarNaRede = (caminho: string, existe: (c: string) => boolean = existsSync) => ehDeRede(caminho) || existe(caminho);
