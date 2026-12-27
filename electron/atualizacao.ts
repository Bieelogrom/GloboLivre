import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Atualizacao } from '../src/comum/config';

const executar = promisify(execFile);
async function git(pasta: string, ...args: string[]): Promise<string> {
  const { stdout } = await executar('git', args, {
    cwd: pasta, timeout: 60_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }, // nunca abre pedido de senha
  });
  return stdout.trim();
}

export async function verificar(pasta: string): Promise<Atualizacao> {
  if (!existsSync(path.join(pasta, '.git'))) return { situacao: 'sem-git', versao: '', novidades: [], impedimento: null };
  let versao: string;
  try { versao = await git(pasta, 'log', '-1', '--format=%h de %cd', '--date=format:%d/%m/%Y'); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('O Git não foi encontrado neste computador.');
    throw new Error('Não foi possível ler o repositório do programa.');
  }
  try { await git(pasta, 'rev-parse', '@{u}'); }
  catch { throw new Error('Esta cópia não está ligada a um repositório na internet.'); }
  try { await git(pasta, 'fetch', '--quiet'); }
  catch { throw new Error('Não foi possível falar com o repositório. Confira sua conexão.'); }
  const [locais, novos] = (await git(pasta, 'rev-list', '--left-right', '--count', 'HEAD...@{u}')).split(/\s+/).map(Number);
  if (!novos) return { situacao: 'em-dia', versao, novidades: [], impedimento: null };
  const novidades = (await git(pasta, 'log', '-20', '--format=%s', 'HEAD..@{u}')).split('\n');
  const mexido = await git(pasta, 'status', '--porcelain', '--untracked-files=no');
  const impedimento = mexido ? 'Há mudanças no código que ainda não estão em um commit. Guarde-as antes de atualizar.'
    : locais ? 'Esta cópia tem commits que não estão no repositório. Junte as versões pelo Git.' : null;
  return { situacao: 'disponivel', versao, novidades, impedimento };
}

/** Só avança (fast-forward): nunca mistura nem apaga trabalho local. */
export async function aplicar(pasta: string): Promise<void> {
  const a = await verificar(pasta);
  if (a.situacao !== 'disponivel') throw new Error('Não há atualização para baixar.');
  if (a.impedimento) throw new Error(a.impedimento);
  try { await git(pasta, 'merge', '--ff-only', '@{u}'); }
  catch { throw new Error('O Git recusou a atualização. Pode haver um arquivo seu com o mesmo nome de um arquivo novo.'); }
}
