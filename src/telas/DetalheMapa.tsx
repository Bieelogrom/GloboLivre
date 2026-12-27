import type { DetalheCatalogo, ItemCatalogo } from '../comum/catalogo';
import type { Favorito } from '../comum/config';

export const TIPOS: Record<ItemCatalogo['tipo'], string> = { tms: 'Por link', wms: 'WMS', outro: 'Outro tipo' };
export const SITUACOES: Record<ItemCatalogo['situacao'], string> = { funciona: 'Funcionando', 'com-problema': 'Com falhas', desconhecida: 'Sem informação' };
export const temLicenca = (d: { licenca: string; licencaUrl: string }) => !!(d.licenca || d.licencaUrl);

/** O que a tela sabe do mapa escolhido. `dados` falta enquanto o catálogo não responde, ou quando o mapa não abre aqui. */
export interface Escolhido {
  nome: string; sub: string; descricao: string;
  dados?: Favorito;
  detalhe?: DetalheCatalogo; // resposta do catálogo, quando já veio
  pronto?: boolean; // um dos mapas prontos do programa: a licença foi conferida, e não informada por terceiros
}

const servidorDe = (url: string) => { try { return new URL(url.replace(/\{[^{}]*\}/g, 'a')).hostname; } catch { return ''; } };
const minuscula = (t: string) => (/^\p{Lu}[\p{Ll}\s]/u.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
/** Abre no navegador, fora do programa. Com `site`, o nome dele vai ao lado, para a pessoa saber aonde o link leva. */
const Fora = ({ url, site, children }: { url: string; site: boolean; children: React.ReactNode }) =>
  <><a href={url} target="_blank" rel="noreferrer">{children}</a>{site && ` (${servidorDe(url)})`}</>;

export function DetalheMapa({ mapa, carregando, falha, noProjeto, favorito, recado, titulo, aoVoltar, aoTentar, aoAdicionar, aoFavoritar }: {
  mapa: Escolhido | null; carregando: boolean; falha: string; noProjeto: boolean; favorito: boolean; recado: string;
  titulo: React.RefObject<HTMLHeadingElement | null>; aoVoltar(): void; aoTentar(): void; aoAdicionar(d: Favorito): void; aoFavoritar(d: Favorito): void;
}) {
  if (!mapa) return <p className="nota">Escolha um mapa para ver a fonte e a licença.</p>;
  const d = mapa.dados, info = d ?? mapa.detalhe;
  const servidor = d ? servidorDe(d.url) : '';
  const terceiros = !mapa.pronto;
  const { taxas, restricoes } = mapa.detalhe ?? {};
  return <>
    <button type="button" className="contorno cat-voltar" onClick={aoVoltar}>← Voltar à lista</button>
    <h3 ref={titulo} tabIndex={-1}>{mapa.nome}</h3>
    <p className="nota">{mapa.sub}</p>
    {carregando && <p role="status">Carregando os dados do mapa…</p>}
    {falha && <>
      <p className="erro" role="alert">Não foi possível carregar os dados deste mapa.</p>
      <p className="nota">{falha}</p>
      <div className="cat-acoes"><button type="button" className="contorno" onClick={aoTentar}>Tentar de novo</button></div>
    </>}
    {info && <>
      <p className="descricao">{mapa.descricao || 'O catálogo não traz descrição deste mapa.'}</p>
      <dl className="cat-dados">
        <dt>Fonte</dt><dd>{info.fonte || 'Não informada'}</dd>
        <dt>Licença</dt><dd>{info.licencaUrl ? <Fora url={info.licencaUrl} site={terceiros}>{info.licenca || 'Ler a licença'}</Fora> : info.licenca || 'Não informada'}
          {terceiros && temLicenca(info) && <small>Informada por quem cadastrou o mapa no catálogo.</small>}</dd>
        <dt>Termos</dt><dd>{info.termosUrl ? <Fora url={info.termosUrl} site={terceiros}>Ler os termos de uso</Fora> : 'Não informados'}</dd>
        {servidor && <><dt>Servidor</dt><dd>{servidor}</dd></>}
      </dl>
      {!temLicenca(info) && <div className="cat-aviso" role="note"><strong>Licença não informada</strong>O catálogo não diz como este mapa pode ser usado. Isso não significa que o uso é livre. Antes de usar em trabalho ou publicar imagens, confira com o responsável pelo mapa.</div>}
      {!d && <p className="erro" id="cat-motivo" role="status">Não abre aqui: {minuscula(mapa.detalhe!.motivo)}</p>}
      {d && noProjeto && <p className="nota" id="cat-motivo">Este mapa já está neste projeto.</p>}
      {recado && <p className="erro" role="alert">{recado}</p>}
      {(taxas || restricoes) && <div className="condicoes">
        {taxas && <p><strong>Taxas informadas pelo serviço:</strong> {taxas}</p>}
        {restricoes && <p><strong>Restrições de uso informadas pelo serviço:</strong> {restricoes}</p>}
      </div>}
      <div className="cat-acoes">
        <button type="button" className="principal" disabled={!d || noProjeto} aria-describedby={!d || noProjeto ? 'cat-motivo' : undefined}
          onClick={() => aoAdicionar(d!)}>{d && noProjeto ? 'Já está no projeto' : 'Adicionar ao projeto'}</button>
        {d && <button type="button" className="contorno" aria-pressed={favorito} onClick={() => aoFavoritar(d)}>{favorito ? '★ Nos favoritos' : '☆ Favoritar'}</button>}
      </div>
    </>}
  </>;
}
