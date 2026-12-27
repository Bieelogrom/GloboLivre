/**
 * Copia um texto. O programa nega todas as permissões ao conteúdo, então a área de transferência do navegador pode falhar:
 * nesse caso usa o comando de copiar com um campo temporário, que só funciona logo depois de um clique ou tecla.
 */
export async function copiar(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* sem permissão: tenta do outro jeito */ }
  const antes = document.activeElement as HTMLElement | null;
  const campo = document.createElement('textarea');
  campo.value = texto;
  campo.style.position = 'fixed';
  campo.style.opacity = '0';
  // Com um diálogo aberto, o resto da página não pode receber foco.
  (document.querySelector('dialog[open]') ?? document.body).appendChild(campo);
  campo.select();
  const copiou = document.execCommand('copy');
  campo.remove();
  antes?.focus({ preventScroll: true });
  return copiou;
}
