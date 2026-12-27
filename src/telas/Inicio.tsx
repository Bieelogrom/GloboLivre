import { useEffect, useState, type FormEvent } from 'react';
import { api, mensagem } from '../api';
import logo from '../ativos/logo-escuro.png';
import { CATALOGO, LOCAIS, novoMapa } from '../comum/catalogo';
import { erroUrlMapa, lerGraus, VERSAO, type Aberto, type Coordenadas, type Mapa, type Recente, type Unidades } from '../comum/projeto';
import { Opcoes } from './Opcoes';

const amostra = (url: string) => url.replace('{z}', '5').replace('{x}', '11').replace('{y}', '18');
const data = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

export function Inicio({ aoAbrir }: { aoAbrir(a: Aberto): void }) {
  const [recentes, setRecentes] = useState<Recente[]>([]);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [nome, setNome] = useState('Meu projeto');
  const [base, setBase] = useState('nasa');
  const [url, setUrl] = useState('');
  const [credito, setCredito] = useState('');
  const [local, setLocal] = useState('brasil');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [op, setOp] = useState({ relevo: true, unidades: 'metrico' as Unidades, coordenadas: 'decimal' as Coordenadas });

  useEffect(() => { api.recentes().then(setRecentes, (e) => setErro(mensagem(e))); }, []);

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
        const problema = erroUrlMapa(url.trim());
        if (problema) throw new Error(problema);
        mapas = [novoMapa({ nome: 'Meu mapa', url: url.trim(), credito: credito.trim(), nivelMax: 19 })];
      } else mapas = CATALOGO.filter((m) => m.chave === base).map(novoMapa);
      let camera = LOCAIS[local]?.camera;
      if (!camera) {
        const la = lerGraus(lat, 90), lo = lerGraus(lon, 180);
        if (la === null || lo === null) throw new Error('Digite a latitude (até 90) e a longitude (até 180) em graus decimais, como -23,55.');
        camera = { lat: la, lon: lo, altura: 50_000, direcao: 0, inclinacao: -90 };
      }
      return api.criar({ formato: 'globolivre-projeto', versao: VERSAO, nome, mapas, lugares: [], camera, ...op });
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
      </aside>

      <main>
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
                  <img src={amostra(m.url)} alt="" />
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
    </div>
  );
}
