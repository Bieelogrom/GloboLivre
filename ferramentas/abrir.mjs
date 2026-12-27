// Prepara e abre o GloboLivre. Depois de uma atualização, espera a janela antiga fechar (--espera=PID).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const raiz = path.join(import.meta.dirname, '..');
const npm = (comando, saida) => spawnSync(`npm ${comando}`, { cwd: raiz, shell: true, stdio: saida, encoding: 'utf8' });
const sair = (texto) => { console.error(`\n${texto}`); process.exit(1); };

const pid = Number(process.argv.find((a) => a.startsWith('--espera='))?.slice(9));
if (pid) {
  console.log('Atualizando o GloboLivre...');
  const vivo = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const fim = Date.now() + 60_000;
  while (vivo() && Date.now() < fim) await new Promise((r) => setTimeout(r, 200));
  if (vivo()) sair('O GloboLivre continua aberto. Feche-o e abra de novo.');
}

// As dependências só são instaladas de novo quando a lista delas muda.
const lista = readFileSync(path.join(raiz, 'package-lock.json'), 'utf8');
const marca = path.join(raiz, 'node_modules', '.globolivre-lock');
const tem = existsSync(path.join(raiz, 'node_modules/electron/dist'));
if (!tem || !existsSync(marca) || readFileSync(marca, 'utf8') !== lista) {
  console.log('Instalando as dependências...');
  // "ci" não altera o package-lock.json; "install" pode alterar, e aí o Git recusaria a próxima atualização.
  if (npm('ci --no-fund --no-audit', 'inherit').status !== 0) sair('A instalação falhou.');
  writeFileSync(marca, readFileSync(path.join(raiz, 'package-lock.json'), 'utf8'));
}
console.log('Preparando o GloboLivre...');
const r = npm('run build --silent', 'pipe');
if (r.status !== 0) sair(`${r.stdout}${r.stderr}\nA preparação falhou.`);

const { default: electron } = await import('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
spawn(electron, ['.', ...process.argv.slice(2).filter((a) => !a.startsWith('--espera='))], { cwd: raiz, env, detached: true, stdio: 'ignore' }).unref();
