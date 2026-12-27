// Atualização da versão instalada: consulta a última publicação no GitHub Releases, baixa o
// instalador e confere o SHA-256 que o próprio GitHub calculou. Sem Electron aqui, para poder testar.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { open, statfs } from 'node:fs/promises';
import path from 'node:path';

export const PUBLICACOES = {
  api: 'https://api.github.com/repos/Bieelogrom/GloboLivre/releases/latest',
  downloads: 'https://github.com/Bieelogrom/GloboLivre/releases/download/',
};
const MAX_INSTALADOR = 600 * 1024 * 1024;

export type Buscar = (url: string, o: { signal: AbortSignal; headers?: Record<string, string> }) => Promise<Response>;
export interface Instalador { url: string; nome: string; sha256: string; tamanho: number }
export interface Publicacao { nova: string | null; novidades: string[]; instalador: Instalador | null }

const versao = (t: unknown) => /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(String(t))?.slice(1).map(Number) ?? null;
const maior = (a: number[], b: number[]) => { const i = a.findIndex((n, j) => n !== b[j]); return i >= 0 && a[i] > b[i]; };

export async function consultar(buscar: Buscar, onde: typeof PUBLICACOES, atual: string): Promise<Publicacao> {
  const nada = { nova: null, novidades: [], instalador: null };
  let r: Response;
  try { r = await buscar(onde.api, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/vnd.github+json' } }); }
  catch { throw new Error('Não foi possível procurar atualizações. Confira sua conexão.'); }
  if (r.status === 404) return nada; // nenhuma versão publicada
  if (!r.ok) throw new Error(`O GitHub não respondeu à procura (erro ${r.status}). Tente mais tarde.`);
  const d = await r.json().catch(() => null) as { tag_name?: unknown; body?: unknown; assets?: unknown } | null;
  const [nova, agora] = [versao(d?.tag_name), versao(atual)];
  if (!d || !nova || !agora) throw new Error('A resposta sobre a última versão não foi entendida.');
  if (!maior(nova, agora)) return nada; // nunca volta para uma versão anterior
  const tag = String(d.tag_name);
  const nome = `GloboLivre-Instalador-${nova.join('.')}.exe`;
  const a = (Array.isArray(d.assets) ? d.assets : []).find((x) => x?.name === nome);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(a?.digest))?.[1];
  const url = `${onde.downloads}${tag}/${nome}`;
  const valido = sha256 && a.browser_download_url === url && Number.isInteger(a.size) && a.size > 0 && a.size <= MAX_INSTALADOR;
  return {
    nova: nova.join('.'),
    novidades: String(d.body ?? '').split('\n').map((l) => l.replace(/^[\s#*-]+/, '').trim().slice(0, 200)).filter(Boolean).slice(0, 20),
    instalador: valido ? { url, nome, sha256, tamanho: a.size } : null,
  };
}

/** Grava o instalador em `destino` e só retorna se o tamanho e o SHA-256 forem os publicados. */
export async function baixarInstalador(buscar: Buscar, i: Instalador, destino: string): Promise<void> {
  const falhou = 'O download da atualização falhou. Nada foi instalado.';
  const arquivo = await open(destino, 'wx');
  const soma = createHash('sha256');
  let total = 0;
  try {
    const r = await buscar(i.url, { signal: AbortSignal.timeout(30 * 60_000) });
    if (!r.ok || !r.body) throw new Error(falhou);
    for await (const parte of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += parte.length;
      if (total > i.tamanho) break;
      soma.update(parte);
      await arquivo.write(parte);
    }
  } catch { throw new Error(falhou); } finally { await arquivo.close(); }
  if (total !== i.tamanho || soma.digest('hex') !== i.sha256)
    throw new Error('O arquivo baixado não é o que foi publicado. Ele foi descartado e nada foi instalado.');
}

/** Enquanto uma execução não termina, quem chamar de novo recebe a mesma. */
export function umaPorVez<T>(f: () => Promise<T>): () => Promise<T> {
  let emCurso: Promise<T> | null = null;
  return () => (emCurso ??= f().finally(() => { emCurso = null; }));
}

/** A atualização baixa de 100 MB e ocupa bem mais ao instalar; sem folga, a pessoa poderia ficar sem o programa. */
export const ESPACO_MINIMO = 1_200_000_000; // folga sobre o que o instalador exige (criar.mjs), porque o próprio download ocupa cerca de 100 MB
export async function semEspaco(pastas: string[], medir: (p: string) => Promise<{ bavail: number; bsize: number }> = statfs): Promise<string | null> {
  for (const p of pastas) {
    const s = await medir(p).catch(() => null); // sem como medir, não impede
    const livre = s ? s.bavail * s.bsize : ESPACO_MINIMO;
    if (livre < ESPACO_MINIMO)
      return `Há pouco espaço em disco para atualizar: é preciso cerca de 1,2 GB livre em ${path.parse(p).root} (há ${Math.floor(livre / 1e6)} MB). Libere espaço e tente de novo. Nada foi alterado.`;
  }
  return null;
}

export class ArquivoAlterado extends Error {}

async function conferirArquivo(arquivo: string, i: Instalador) {
  const a = await open(arquivo, 'r');
  const soma = createHash('sha256');
  try { for await (const parte of a.createReadStream({ autoClose: false })) soma.update(parte as Buffer); }
  finally { await a.close(); }
  if (soma.digest('hex') !== i.sha256)
    throw new ArquivoAlterado('O arquivo da atualização mudou depois de baixado. Ele não foi executado, e você continua com a versão atual.');
}

/** Falha se o sistema não deixar o programa começar, ou se ele sair com erro logo em seguida. */
export function lancar(programa: string, args: string[], espera = 1000): Promise<void> {
  return new Promise((ok, falha) => {
    const p = spawn(programa, args, { detached: true, stdio: 'ignore' }); // alguns bloqueios do Windows lançam aqui mesmo
    let relogio: NodeJS.Timeout | undefined;
    p.once('error', falha);
    p.once('spawn', () => { relogio = setTimeout(() => { p.unref(); ok(); }, espera); });
    p.once('exit', (codigo) => { clearTimeout(relogio); if (codigo === 0) ok(); else falha(new Error(`O instalador parou logo ao começar (código ${codigo}).`)); });
  });
}

/** O instalador já baixado, à espera de a janela poder fechar. */
export class Agendada {
  private alvo: { exe: string; instalador: Instalador } | null = null;
  get existe() { return this.alvo !== null; }
  agendar(exe: string, instalador: Instalador) { this.alvo = { exe, instalador }; }
  cancelar() { this.alvo = null; }
  /** Confere o SHA-256 outra vez, agora, e só então executa. Vale uma vez só. */
  async executar(rodar: (programa: string, args: string[]) => Promise<void> = lancar): Promise<boolean> {
    const a = this.alvo;
    this.alvo = null;
    if (!a) return false;
    await conferirArquivo(a.exe, a.instalador);
    await rodar(a.exe, ['--updated', '/S', '--force-run']);
    return true;
  }
}
