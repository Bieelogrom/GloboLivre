import { useEffect, useRef, useState } from 'react';
import { version } from '../../package.json';
import { api, mensagem } from '../api';
import type { Atualizacao, Config, Fonte, Tema } from '../comum/config';
import { Atalhos } from './Atalhos';
import { coordenadasParaCopiar } from '../comum/projeto';
import { CamposFormato, FORMATOS_COPIA } from './Opcoes';
import { Icone, type NomeIcone } from './Icone';

const TEMAS: [Tema, string][] = [['sistema', 'Igual ao sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']];

const FONTES: [Fonte, string][] = [['pequena', 'Pequena'], ['normal', 'Normal'], ['grande', 'Grande'], ['muito-grande', 'Muito grande']];

// Na mesma ordem dos blocos da janela.
const SECOES: [string, NomeIcone][] = [['Aparência', 'aparencia'], ['Formatos', 'formatos'], ['Atalhos de teclado', 'teclado'],
  ['Novos projetos', 'novoProjeto'], ['Página inicial', 'inicio'], ['Atualizações', 'atualizar']];

/** Configurações do programa, válidas para todos os projetos. */
export function Configuracoes({ config, mudar, aoFechar }: { config: Config; mudar(p: Partial<Config>): void; aoFechar(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const conteudo = useRef<HTMLDivElement>(null);
  const indice = useRef<HTMLElement>(null);
  const [atual, setAtual] = useState(0);
  const parada = useRef(-1);
  useEffect(() => { ref.current?.showModal(); indice.current?.querySelector('button')?.focus(); }, []);
  const partes = () => [...conteudo.current!.querySelectorAll<HTMLElement>(':scope > fieldset')];
  function irPara(i: number) {
    const area = conteudo.current!, parte = partes()[i];
    area.scrollTop += parte.getBoundingClientRect().top - area.getBoundingClientRect().top - 8;
    parte.querySelector<HTMLElement>('input:checked, input, select, button, summary')?.focus({ preventScroll: true });
    parada.current = area.scrollTop;
    setAtual(i);
  }
  /** O índice acompanha a rolagem, como na Documentação. */
  function rolou() {
    const area = conteudo.current!;
    if (area.scrollTop === parada.current) return; // foi o clique no índice: as últimas seções cabem juntas na tela
    parada.current = -1;
    const limite = area.getBoundingClientRect().top + area.clientHeight / 4;
    const fim = area.scrollTop + area.clientHeight >= area.scrollHeight - 2;
    setAtual(fim ? SECOES.length - 1 : Math.max(0, partes().findLastIndex((p) => p.getBoundingClientRect().top <= limite)));
  }
  return (
    <dialog ref={ref} className="janela-dupla configuracoes" aria-label="Configurações do GloboLivre" onClose={aoFechar}>
      <header>
        <h2>Configurações</h2>
        <button type="button" className="contorno" onClick={() => ref.current?.close()}>Fechar</button>
      </header>
      <nav ref={indice} aria-label="Seções das configurações">
        {SECOES.map(([nome, icone], i) => <button key={nome} type="button" aria-current={i === atual ? 'true' : undefined} onClick={() => irPara(i)}><Icone nome={icone} />{nome}</button>)}
      </nav>
      <div className="conteudo" ref={conteudo} onScroll={rolou}>
        <fieldset>
          <legend>Aparência</legend>
          <div className="opcoes">
            {TEMAS.map(([v, nome]) => (
              <label key={v}><input type="radio" name="tema" value={v} checked={config.tema === v} onChange={() => mudar({ tema: v })} />{nome}</label>
            ))}
          </div>
          <label className="fonte">Tamanho da fonte
            <select name="fonte" value={config.fonte} onChange={(e) => mudar({ fonte: e.target.value as Fonte })}>
              {FONTES.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}
            </select>
          </label>
        </fieldset>
        <fieldset>
          <legend>Formatos</legend>
          <fieldset className="modos">
            <legend>Coordenadas ao copiar</legend>
            {FORMATOS_COPIA.map(([v, nome]) => (
              <label key={v}><input type="radio" name="copiarCoordenadas" value={v} checked={config.copiarCoordenadas === v} onChange={() => mudar({ copiarCoordenadas: v })} />
                <span>{nome}<small>{v === 'projeto' ? 'Segue o formato de coordenadas do projeto aberto.' : `Exemplo: ${coordenadasParaCopiar(-23.55052, -46.633309, v, 'decimal')}`}</small></span></label>
            ))}
          </fieldset>
          <label className="fonte">Separador decimal na tela
            <select name="separador" value={config.separador} onChange={(e) => mudar({ separador: e.target.value as Config['separador'] })}>
              <option value="virgula">Vírgula (12,5)</option>
              <option value="ponto">Ponto (12.5)</option>
            </select>
          </label>
          <fieldset className="modos endereco-copia">
            <legend>Endereço ao copiar</legend>
            {([['curto', 'Curto', 'Praça da Sé, Sé, São Paulo - SP, 01001-000'], ['completo', 'Completo', 'Praça da Sé, Sé, São Paulo, Região Metropolitana de São Paulo, São Paulo, Região Sudeste, 01001-000, Brasil']] as const).map(([v, nome, exemplo]) => (
              <label key={v}><input type="radio" name="copiarEndereco" value={v} checked={config.copiarEndereco === v} onChange={() => mudar({ copiarEndereco: v })} />
                <span>{nome}<small>Exemplo: {exemplo}</small></span></label>
            ))}
          </fieldset>
        </fieldset>
        <fieldset>
          <legend>Atalhos de teclado</legend>
          <Atalhos atalhos={config.atalhos} mudar={(atalhos) => mudar({ atalhos })} />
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
      </div>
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
      <div className="procurar">
        {a?.situacao === 'disponivel' && !a.impedimento
          ? <button className="principal" disabled={ocupado} onClick={() => void tentar('Baixando… O programa vai reiniciar.', api.aplicarAtualizacao)}>Baixar e reiniciar</button>
          : <button className="contorno" disabled={ocupado} onClick={() => void procurar()}>Procurar atualizações</button>}
        <span>Versão atual: {version}</span>
      </div>
    </div>
  );
}
