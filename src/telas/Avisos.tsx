import { useEffect, useRef, useState } from 'react';
import { api, mensagem } from '../api';
import { semSegredo, temSegredo } from '../comum/enderecos';
import { enderecoEmFrase, nomeEmFrase, type Ligacao } from '../comum/projeto';

/** Diálogo que já abre com o foco na opção segura. */
function useAviso() {
  const ref = useRef<HTMLDialogElement>(null);
  const seguro = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.showModal(); seguro.current?.focus(); }, []);
  return { ref, seguro };
}

/** Aparece antes de o globo ser montado: nada do projeto é baixado sem a resposta. */
export function RedeLocal({ enderecos, aoPermitir, aoBloquear, aoCancelar }: { enderecos: string[]; aoPermitir(): void; aoBloquear(): void; aoCancelar(): void }) {
  const { ref, seguro } = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  // Ainda não há o que gravar: sem responder, fechar o programa esperaria o globo, que não existe.
  useEffect(() => api.aoFechar(async () => {}), []);
  async function permitir() {
    setErro('');
    setOcupado(true);
    try { await api.permitirLocais(); aoPermitir(); }
    catch (e) { setErro(mensagem(e)); setOcupado(false); }
  }
  return (
    <dialog ref={ref} aria-label="Acesso à rede local" onCancel={(e) => { if (ocupado) e.preventDefault(); }} onClose={aoCancelar}>
      <form onSubmit={(e) => e.preventDefault()}>
        <h2>Este projeto quer acessar a sua rede</h2>
        <p>Ele tem endereços de aparelhos da sua rede local, como outro computador ou um servidor da casa ou do trabalho. Isso é normal se você mesmo criou o projeto ou confia em quem o enviou.</p>
        <ul className="enderecos">{enderecos.map((u) => <li key={u}>{enderecoEmFrase(semSegredo(u))}</li>)}</ul>
        <p className="nota">Se abrir sem acessar, o que depende desses endereços fica de fora desta vez. Nada é apagado do projeto.</p>
        <p className="erro" role="alert">{erro}</p>
        <div className="acoes">
          <button type="button" className="esquerda" disabled={ocupado} onClick={aoCancelar}>Cancelar</button>
          <button type="button" className="contorno" disabled={ocupado} onClick={() => void permitir()}>Permitir</button>
          <button type="button" ref={seguro} className="principal" disabled={ocupado} onClick={aoBloquear}>Abrir sem acessar</button>
        </div>
      </form>
    </dialog>
  );
}

export function ExportarComSegredo({ ligacoes, aoExportar, aoFechar }: { ligacoes: Ligacao[]; aoExportar(comSegredo: boolean): void; aoFechar(): void }) {
  const { ref, seguro } = useAviso();
  return (
    <dialog ref={ref} aria-label="Endereços com senha ou chave" onClose={aoFechar}>
      <form onSubmit={(e) => e.preventDefault()}>
        <h2>{ligacoes.length > 1 ? 'Alguns links deste projeto contêm uma senha ou chave' : 'Um link deste projeto contém uma senha ou chave'}</h2>
        <p>Os lugares exportados levam junto os links dos dados ligados. Quem receber o arquivo poderá usar a sua senha ou chave.</p>
        <ul className="enderecos">{ligacoes.map((l) => <li key={l.id}><strong>{nomeEmFrase(l.nome)}</strong><br />{enderecoEmFrase(semSegredo(l.url))}</li>)}</ul>
        <p className="nota">Sem esses links, o arquivo sai com os seus lugares e sem estes dados ligados. O projeto não muda.</p>
        <div className="acoes">
          <button type="button" className="esquerda" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="contorno" onClick={() => aoExportar(true)}>Exportar assim mesmo</button>
          <button type="button" ref={seguro} className="principal" onClick={() => aoExportar(false)}>Exportar sem esses links</button>
        </div>
      </form>
    </dialog>
  );
}

/** Lembra, na hora de digitar, que o endereço vai inteiro para o arquivo do projeto. */
export const NotaSegredo = ({ url }: { url: string }) => (temSegredo(url.trim())
  ? <p className="nota" role="status">Este endereço tem uma senha ou chave. Ela fica guardada no arquivo do projeto: quem receber o arquivo também a terá.</p>
  : null);
