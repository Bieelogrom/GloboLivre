import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SISTEMAS, sistemaConhecido } from '../comum/coordenadas';
import { semSegredo } from '../comum/enderecos';
import { erroUrlDados, type Ligacao, type Pasta } from '../comum/projeto';
import { NotaSegredo } from './Avisos';
import { Icone } from './Icone';

const INTERVALOS: [number, string][] = [[0, 'Só ao abrir ou quando eu pedir'], [1, 'A cada minuto'], [5, 'A cada 5 minutos'], [15, 'A cada 15 minutos'], [60, 'A cada hora']];
const useModal = () => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return ref;
};
const Intervalo = ({ valor, mudar }: { valor: number; mudar(n: number): void }) => (
  <label>Atualizar
    <select name="intervalo" value={valor} onChange={(e) => mudar(Number(e.target.value))}>{INTERVALOS.map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select>
  </label>
);

export function AdicionarDados({ aoArquivo, aoCopiar, aoLigar, aoFechar }: { aoArquivo(): void; aoCopiar(url: string): void; aoLigar(l: Ligacao): void; aoFechar(): void }) {
  const ref = useModal();
  const [url, setUrl] = useState('');
  const [nome, setNome] = useState('');
  const [modo, setModo] = useState<'copia' | 'ligado'>('copia');
  const [intervalo, setIntervalo] = useState(0);
  const [erro, setErro] = useState('');
  function enviar(e: FormEvent) {
    e.preventDefault();
    const u = url.trim();
    const problema = erroUrlDados(u);
    if (problema) { setErro(problema); return; }
    if (modo === 'copia') aoCopiar(u);
    else aoLigar({ id: crypto.randomUUID(), nome: nome.trim() || new URL(u).pathname.split('/').pop() || new URL(u).hostname, url: u, intervalo, visivel: true });
    aoFechar();
  }
  return (
    <dialog ref={ref} aria-label="Adicionar dados" onClose={aoFechar}>
      <h2>Adicionar dados</h2>
      <p>Aceita KML, KMZ, GeoJSON, Shapefile (.shp ou .zip), GeoPackage e MapInfo.</p>
      <button type="button" className="escolher-arquivo" onClick={() => { aoFechar(); aoArquivo(); }}><Icone nome="documento" />Escolher arquivo do computador…</button>
      <form onSubmit={enviar} noValidate>
        <h3>Ou use um endereço</h3>
        <label>Endereço<input name="endereco" value={url} spellCheck={false} placeholder="https://servidor/dados.kml" onChange={(e) => { setUrl(e.target.value); setErro(''); }} /></label>
        <fieldset className="modos">
          <legend>O que fazer</legend>
          <label><input type="radio" name="modo" value="copia" checked={modo === 'copia'} onChange={() => setModo('copia')} /><span>Importar uma cópia<small>Vai para o projeto e pode ser editada.</small></span></label>
          <label><input type="radio" name="modo" value="ligado" checked={modo === 'ligado'} onChange={() => setModo('ligado')} /><span>Manter ligado ao endereço<small>Acompanha a fonte. Não pode ser editado.</small></span></label>
        </fieldset>
        {modo === 'ligado' && <NotaSegredo url={url} />}
        {modo === 'ligado' && <div className="grade dois"><label>Nome<input name="nomeLigacao" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></label><Intervalo valor={intervalo} mudar={setIntervalo} /></div>}
        <p className="erro" role="alert">{erro}</p>
        <div className="acoes"><button type="button" onClick={aoFechar}>Cancelar</button><button className="principal">{modo === 'copia' ? 'Importar' : 'Ligar'}</button></div>
      </form>
    </dialog>
  );
}

/** Aparece quando o arquivo não informa o sistema de coordenadas. */
export function EscolherSistema({ aoConfirmar, aoFechar }: { aoConfirmar(epsg: number): void; aoFechar(): void }) {
  const ref = useModal();
  const [escolha, setEscolha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!escolha) { setErro('Escolha um sistema na lista.'); return; }
    if (escolha !== 'outro') { aoConfirmar(Number(escolha)); return; }
    const epsg = Number(/^\s*(?:EPSG\s*:?\s*)?(\d+)\s*$/i.exec(codigo)?.[1]);
    if (!epsg) setErro('Digite só o número do código, como 31983.');
    else if (!sistemaConhecido(epsg)) setErro(`O GloboLivre não conhece o código EPSG:${epsg}.`);
    else aoConfirmar(epsg);
  }
  return (
    <dialog ref={ref} aria-label="Sistema de coordenadas" onClose={aoFechar}>
      <form onSubmit={enviar} noValidate>
        <h2>Sistema de coordenadas</h2>
        <p>O arquivo não diz em que sistema de coordenadas está. Sem isso, não dá para pôr os lugares no ponto certo do globo. Se não souber qual é, pergunte a quem criou o arquivo.</p>
        <label>Sistema
          <select name="sistema" value={escolha} onChange={(e) => { setEscolha(e.target.value); setErro(''); }}>
            <option value="" disabled>Escolha…</option>
            {SISTEMAS.map((s) => <option key={s.epsg} value={s.epsg}>{s.nome.includes(String(s.epsg)) ? s.nome : `${s.nome} (EPSG:${s.epsg})`}</option>)}
            <option value="outro">Outro código EPSG…</option>
          </select>
        </label>
        {escolha === 'outro' && <label>Código EPSG<input name="epsg" value={codigo} inputMode="numeric" autoFocus spellCheck={false} placeholder="31983" onChange={(e) => { setCodigo(e.target.value); setErro(''); }} /></label>}
        <p className="erro" role="alert">{erro}</p>
        <div className="acoes"><button type="button" onClick={aoFechar}>Cancelar</button><button className="principal">Importar</button></div>
      </form>
    </dialog>
  );
}

export function EditarLigacao({ ligacao, aoGuardar, aoRemover, aoFechar }: { ligacao: Ligacao; aoGuardar(l: Ligacao): void; aoRemover(): void; aoFechar(): void }) {
  const ref = useModal();
  const [l, setL] = useState(ligacao);
  return (
    <dialog ref={ref} aria-label="Dados ligados" onClose={aoFechar}>
      <form onSubmit={(e) => { e.preventDefault(); aoGuardar({ ...l, nome: l.nome.trim() || ligacao.nome }); }}>
        <h2>Dados ligados</h2>
        <label>Nome<input name="nome" value={l.nome} maxLength={120} onChange={(e) => setL({ ...l, nome: e.target.value })} /></label>
        <Intervalo valor={l.intervalo} mudar={(intervalo) => setL({ ...l, intervalo })} />
        <p className="endereco">{semSegredo(l.url)}</p>
        <div className="acoes"><button type="button" className="esquerda" onClick={aoRemover}>Remover</button><button type="button" onClick={aoFechar}>Cancelar</button><button className="principal">Guardar</button></div>
      </form>
    </dialog>
  );
}

export function EditarPasta({ pasta, nova, aoGuardar, aoRemover, aoFechar }: { pasta: Pasta; nova: boolean; aoGuardar(p: Pasta): void; aoRemover(): void; aoFechar(): void }) {
  const ref = useModal();
  const [nome, setNome] = useState(pasta.nome);
  return (
    <dialog ref={ref} aria-label="Pasta" onClose={aoFechar}>
      <form onSubmit={(e) => { e.preventDefault(); aoGuardar({ ...pasta, nome: nome.trim() || pasta.nome }); }}>
        <h2>{nova ? 'Nova pasta' : 'Editar pasta'}</h2>
        <label>Nome<input name="nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></label>
        <div className="acoes">{!nova && <button type="button" className="esquerda" onClick={aoRemover}>Remover pasta e conteúdo</button>}
          <button type="button" onClick={aoFechar}>Cancelar</button><button className="principal">Guardar</button></div>
      </form>
    </dialog>
  );
}
