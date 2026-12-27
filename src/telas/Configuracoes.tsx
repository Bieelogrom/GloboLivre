import { useEffect, useRef, useState } from 'react';
import { api, mensagem } from '../api';
import type { Atualizacao, Config, Tema } from '../comum/config';
import { CamposFormato } from './Opcoes';

const TEMAS: [Tema, string][] = [['sistema', 'Igual ao sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']];

/** Configurações do programa, válidas para todos os projetos. */
export function Configuracoes({ config, mudar, aoFechar }: { config: Config; mudar(p: Partial<Config>): void; aoFechar(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="configuracoes" aria-label="Configurações do GloboLivre" onClose={aoFechar}>
      <h2>Configurações</h2>
      <fieldset>
        <legend>Aparência</legend>
        <div className="opcoes">
          {TEMAS.map(([v, nome]) => (
            <label key={v}><input type="radio" name="tema" value={v} checked={config.tema === v} onChange={() => mudar({ tema: v })} />{nome}</label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Novos projetos</legend>
        <div className="grade dois"><CamposFormato valores={config} mudar={mudar} /></div>
      </fieldset>
      <fieldset>
        <legend>Página inicial</legend>
        <label className="marcar"><input type="checkbox" name="frases" checked={config.frases} onChange={(e) => mudar({ frases: e.target.checked })} />Mostrar uma frase ao abrir</label>
      </fieldset>
      <fieldset>
        <legend>Atualizações</legend>
        <label className="marcar"><input type="checkbox" name="procurar" checked={config.procurarAtualizacoes} onChange={(e) => mudar({ procurarAtualizacoes: e.target.checked })} />Procurar ao abrir o programa</label>
        <Atualizacoes />
      </fieldset>
      <div className="acoes"><button className="principal" onClick={() => ref.current?.close()}>Concluir</button></div>
    </dialog>
  );
}

function Atualizacoes() {
  const [a, setA] = useState<Atualizacao | null>(null);
  const [recado, setRecado] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function tentar(texto: string, f: () => Promise<void>) {
    setOcupado(true);
    setRecado(texto);
    try { await f(); } catch (e) { setRecado(mensagem(e)); }
    setOcupado(false);
  }
  const procurar = () => tentar('Procurando…', async () => {
    const r = await api.procurarAtualizacao();
    setA(r);
    setRecado(r.situacao === 'em-dia' ? `Você já tem a versão mais recente (${r.versao}).`
      : r.situacao === 'sem-git' ? 'Esta cópia não veio do Git, então não dá para atualizar por aqui.' : '');
  });
  return (
    <div className="atualizacoes">
      {a?.situacao === 'disponivel' && <>
        <p><strong>Há uma atualização.</strong> O que mudou:</p>
        <ul>{a.novidades.map((n, i) => <li key={i}>{n}</li>)}</ul>
        {a.impedimento && <p className="erro">{a.impedimento}</p>}
      </>}
      <p role="status">{recado}</p>
      {a?.situacao === 'disponivel' && !a.impedimento
        ? <button className="principal" disabled={ocupado} onClick={() => void tentar('Baixando… O programa vai reiniciar.', api.aplicarAtualizacao)}>Baixar e reiniciar</button>
        : <button className="contorno" disabled={ocupado} onClick={() => void procurar()}>Procurar atualizações</button>}
    </div>
  );
}
