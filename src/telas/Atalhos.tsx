import { useState, type KeyboardEvent } from 'react';
import { atalhoDe, ATALHOS, combinacaoDe, padraoDe, trocarAtalho, type IdAtalho, type Personalizados } from '../comum/atalhos';

/** Lista dos atalhos dentro das configurações do programa. */
export function Atalhos({ atalhos, mudar }: { atalhos: Personalizados; mudar(p: Personalizados): void }) {
  const [esperando, setEsperando] = useState<IdAtalho | null>(null);
  const [erro, setErro] = useState('');

  function guardar(id: IdAtalho, combinacao: string) {
    const r = trocarAtalho(atalhos, id, combinacao);
    if ('erro' in r) { setErro(r.erro); return; }
    mudar(r.atalhos);
    setEsperando(null);
    setErro('');
  }
  function tecla(e: KeyboardEvent, id: IdAtalho) {
    if (esperando !== id) return;
    const combinacao = combinacaoDe(e.nativeEvent);
    if (!combinacao) return;
    // Tab continua andando pela tela, para o teclado nunca ficar preso aqui. Alt+F4 continua fechando.
    if (combinacao.endsWith('Tab') || combinacao === 'Alt+F4') { guardar(id, combinacao); setEsperando(null); return; }
    e.preventDefault();
    e.stopPropagation();
    if (combinacao === 'Esc') { setEsperando(null); setErro(''); } else guardar(id, combinacao);
  }

  return (
    <details>
      <summary>Ver e trocar atalhos</summary>
      <p className="nota">Clique no atalho e aperte a nova combinação. Esc cancela.</p>
      <p className="nota">Fixos: Ctrl+Z desfaz e Ctrl+Y refaz. Com o globo em foco (clique nele ou chegue com Tab): as setas movem, Shift com as setas gira e inclina, + e − aproximam e afastam, Shift+F10 abre o menu do ponto no centro.</p>
      <ul className="atalhos">
        {ATALHOS.map(({ id, nome }) => (
          <li key={id} data-id={id}>
            <span>{nome}</span>
            <button type="button" className="contorno tecla" aria-label={`Trocar atalho: ${nome} (${esperando === id ? 'aguardando a tecla' : atalhoDe(atalhos, id)})`}
              onClick={() => { setEsperando(id); setErro(''); }} onKeyDown={(e) => tecla(e, id)} onBlur={() => setEsperando((x) => (x === id ? null : x))}>
              {esperando === id ? 'Aperte…' : atalhoDe(atalhos, id)}
            </button>
            <button type="button" className="restaurar" aria-label={`Restaurar atalho: ${nome}`} title={`Voltar para ${padraoDe(id)}`}
              disabled={atalhos[id] === undefined} onClick={() => guardar(id, padraoDe(id))}>↺</button>
          </li>
        ))}
      </ul>
      <p className="erro" role="alert">{erro}</p>
      <button type="button" className="contorno" disabled={!Object.keys(atalhos).length} onClick={() => { mudar({}); setEsperando(null); setErro(''); }}>Restaurar todos os atalhos</button>
    </details>
  );
}
