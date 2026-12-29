import { useEffect, useState, type FormEvent } from 'react';
import { api, mensagem } from '../api';
import logo from '../ativos/logo-escuro.png';
import miniRuas from '../ativos/mini-ruas.svg';
import miniSatelite from '../ativos/mini-satelite.svg';
import miniTopografico from '../ativos/mini-topografico.svg';
import { CATALOGO, LOCAIS, novoMapa } from '../comum/catalogo';
import { erroUrlMapa, lerGraus, VERSAO, type Aberto, type Coordenadas, type Mapa, type Recente, type Unidades } from '../comum/projeto';
import type { Config } from '../comum/config';
import { pareceWms } from '../comum/wms';
import { fraseAleatoria, type Frase } from '../frases';
import { NotaSegredo } from './Avisos';
import { Documentacao } from './Documentacao';
import { Novidades } from './Novidades';
import { useAtalhos } from './useAtalhos';
import { atalhoDe } from '../comum/atalhos';
import { Icone } from './Icone';
import { Opcoes } from './Opcoes';

// Aqui só entra link com {z}/{x}/{y}; o serviço WMS é escolhido já com o projeto aberto.
const ORIENTACAO_WMS = 'Este é o endereço de um serviço de mapas (WMS). Crie o projeto com outro mapa base e, depois que ele abrir, cole o endereço em Adicionar mapa.';
// Desenhos que vêm no programa: a tela inicial não pede nada aos servidores de mapas.
const MINIATURAS: Record<string, string> = { nasa: miniSatelite, osm: miniRuas, topo: miniTopografico };
const data = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

// Uma procura por vez que o programa abre, não a cada volta à tela inicial.
let procura: Promise<boolean> | null = null;

export function Inicio({ config, aoAbrir, aoConfigurar }: { config: Config; aoAbrir(a: Aberto): void; aoConfigurar(): void }) {
  const [frase, setFrase] = useState<Frase | null>(null);
  const [novaVersao, setNovaVersao] = useState(false);
  const [recentes, setRecentes] = useState<Recente[]>([]);
  const [erro, setErro] = useState('');
  const [documentacao, setDocumentacao] = useState(false);
  useAtalhos(config.atalhos, { documentacao: () => setDocumentacao(true) });
  const [ocupado, setOcupado] = useState(false);
  const [nome, setNome] = useState('Meu projeto');
  const [base, setBase] = useState('nasa');
  const [url, setUrl] = useState('');
  const [credito, setCredito] = useState('');
  const [local, setLocal] = useState('brasil');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [op, setOp] = useState<{ relevo: boolean; unidades: Unidades; coordenadas: Coordenadas }>({ relevo: true, unidades: config.unidades, coordenadas: config.coordenadas });

  useEffect(() => { api.recentes().then(setRecentes, (e) => setErro(mensagem(e))); }, []);

  useEffect(() => { setOp((o) => ({ ...o, unidades: config.unidades, coordenadas: config.coordenadas })); }, [config.unidades, config.coordenadas]);
  useEffect(() => {
    let ativo = true;
    if (config.frases) void fraseAleatoria().then((f) => { if (ativo) setFrase(f); }); else setFrase(null);
    return () => { ativo = false; };
  }, [config.frases]);
  useEffect(() => {
    if (!config.procurarAtualizacoes) return;
    procura ??= api.procurarAtualizacao().then((a) => a.situacao === 'disponivel', () => false);
    void procura.then(setNovaVersao);
  }, [config.procurarAtualizacoes]);

  async function tentar(f: () => Promise<Aberto | null>) {
    setErro('');
    setOcupado(true);
    try {
      const a = await f();
      if (a) { aoAbrir(a); return; }
    } catch (e) {
      setErro(mensagem(e));
      api.recentes().then(setRecentes, () => {});
    }
    setOcupado(false);
  }

  function criar(e: FormEvent) {
    e.preventDefault();
    void tentar(async () => {
      if (!nome.trim()) throw new Error('Dê um nome ao projeto.');
      let mapas: Mapa[] = [];
      if (base === 'url') {
        const problema = pareceWms(url.trim()) ? ORIENTACAO_WMS : erroUrlMapa(url.trim());
        if (problema) throw new Error(problema);
        mapas = [novoMapa({ nome: 'Meu mapa', url: url.trim(), credito: credito.trim(), nivelMax: 19 })];
      } else mapas = CATALOGO.filter((m) => m.chave === base).map(novoMapa);
      let camera = LOCAIS[local]?.camera;
      if (!camera) {
        const la = lerGraus(lat, 90), lo = lerGraus(lon, 180);
        if (la === null || lo === null) throw new Error('Digite a latitude (até 90) e a longitude (até 180) em graus decimais, como -23,55.');
        camera = { lat: la, lon: lo, altura: 50_000, direcao: 0, inclinacao: -90 };
      }
      return api.criar({ formato: 'globolivre-projeto', versao: VERSAO, nome, mapas, pastas: [], lugares: [], ligacoes: [], camera, inicio: camera, ...op });
    });
  }

  return (
    <div className="inicio">
      <aside>
        <img className="logo" src={logo} alt="GloboLivre" />
        <button className="claro" disabled={ocupado} onClick={() => void tentar(() => api.abrir())}>Abrir projeto…</button>
        <h2>Recentes</h2>
        {recentes.length === 0 && <p className="vazio">Os projetos que você criar ou abrir aparecem aqui.</p>}
        <ul className="recentes">
          {recentes.map((r) => (
            <li key={r.caminho}>
              <button className="recente" disabled={ocupado || !r.existe} title={r.caminho} onClick={() => void tentar(() => api.abrir(r.caminho))}>
                <strong>{r.nome}</strong>
                <span>{r.existe ? data(r.aberto) : 'Arquivo não encontrado'}</span>
              </button>
              <button className="esquecer" aria-label={`Tirar ${r.nome} da lista`} title="Tirar da lista (não apaga o arquivo)"
                onClick={() => void api.esquecer(r.caminho).then(setRecentes)}>×</button>
            </li>
          ))}
        </ul>
        <button className="configurar documentar" aria-keyshortcuts={atalhoDe(config.atalhos, 'documentacao')} onClick={() => setDocumentacao(true)}>
          <Icone nome="info" />Documentação<kbd>{atalhoDe(config.atalhos, 'documentacao')}</kbd>
        </button>
        <button className="configurar" onClick={aoConfigurar}><Icone nome="configurarPrograma" />Configurações{novaVersao && <em>Atualização</em>}</button>
      </aside>

      <main>
        {config.frases && (
          <figure className="frase">
            {frase && <>
              <blockquote>{frase.texto}</blockquote>
              {frase.autor && <figcaption>{frase.autor}, via <a href={frase.fonte!} target="_blank" rel="noreferrer">Wikiquote</a> (CC BY-SA)</figcaption>}
            </>}
          </figure>
        )}
        <Novidades />
        <form onSubmit={criar} noValidate>
          <h1>Novo projeto</h1>
          <label>Nome
            <input name="nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} />
          </label>

          <fieldset>
            <legend>Mapa base</legend>
            <div className="cartoes">
              {CATALOGO.map((m) => (
                <label key={m.chave} className="cartao">
                  <input type="radio" name="base" value={m.chave} checked={base === m.chave} onChange={() => setBase(m.chave)} />
                  <img src={MINIATURAS[m.chave]} alt="" />
                  <strong>{m.nome}</strong><span>{m.resumo}</span>
                </label>
              ))}
              <label className="cartao">
                <input type="radio" name="base" value="url" checked={base === 'url'} onChange={() => setBase('url')} />
                <i aria-hidden="true">{'{z}/{x}/{y}'}</i>
                <strong>Seu mapa</strong><span>Cole a URL de um mapa da web</span>
              </label>
            </div>
          </fieldset>
          {base === 'url' && (
            <div className="grade dois">
              <label>Endereço do mapa
                <input name="url" value={url} spellCheck={false} placeholder="https://servidor/{z}/{x}/{y}.png" onChange={(e) => setUrl(e.target.value)} />
              </label>
              <label>Autor ou fonte do mapa
                <input name="credito" value={credito} onChange={(e) => setCredito(e.target.value)} />
              </label>
            </div>
          )}
          {base === 'url' && pareceWms(url.trim()) && <p className="nota" role="status">{ORIENTACAO_WMS}</p>}
          {base === 'url' && <NotaSegredo url={url} />}

          <div className="grade">
            <label>Local inicial
              <select name="local" value={local} onChange={(e) => setLocal(e.target.value)}>
                {Object.entries(LOCAIS).map(([k, l]) => <option key={k} value={k}>{l.nome}</option>)}
                <option value="outro">Digitar coordenadas</option>
              </select>
            </label>
            <Opcoes valores={op} mudar={(p) => setOp((o) => ({ ...o, ...p }))} />
          </div>
          {local === 'outro' && (
            <div className="grade dois">
              <label>Latitude<input name="lat" value={lat} placeholder="-23,55" onChange={(e) => setLat(e.target.value)} /></label>
              <label>Longitude<input name="lon" value={lon} placeholder="-46,63" onChange={(e) => setLon(e.target.value)} /></label>
            </div>
          )}

          <footer>
            <p className="erro" role="alert">{erro}</p>
            <button className="principal" disabled={ocupado}>Criar projeto</button>
          </footer>
        </form>
      </main>
      {documentacao && <Documentacao aoFechar={() => setDocumentacao(false)} />}
    </div>
  );
}
