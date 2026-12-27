import { useEffect, useRef } from 'react';
import { acaoDe, combinacaoDe, valeNoCampo, valeSempre, type IdAtalho, type Personalizados } from '../comum/atalhos';

const DIGITANDO = 'input:not([type=checkbox], [type=radio], [type=range]), textarea, select, [contenteditable]';

/** Dispara as ações dos atalhos em vigor, menos com o menu do globo aberto, dentro de um menu, enquanto se digita ou com um diálogo aberto (exceções em valeSempre e valeNoCampo). */
export function useAtalhos(personalizados: Personalizados, acoes: Partial<Record<IdAtalho, () => void>>) {
  const atual = useRef({ personalizados, acoes });
  useEffect(() => { atual.current = { personalizados, acoes }; });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const combinacao = combinacaoDe(e);
      const id = combinacao && acaoDe(atual.current.personalizados, combinacao);
      const acao = id && atual.current.acoes[id];
      if (!acao || (e.target as Element).closest?.('[role=menu]') || document.querySelector('.menu-globo')) return;
      if (!valeNoCampo(id, combinacao) && (e.target as Element).closest?.(DIGITANDO)) return;
      if (!valeSempre(id, combinacao) && document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (!e.repeat || id === 'aproximar' || id === 'afastar') acao();
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, []);
}
