// Confere o pacote público já montado (instalador/win-unpacked), antes de publicar:
// não leva caminhos deste computador, recusa as opções proibidas e abre normalmente sem elas.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { OPCOES_PROIBIDAS } from '../../electron/protecoes.ts';

const pasta = path.resolve(import.meta.dirname, '../../instalador/win-unpacked');
const exe = path.join(pasta, 'GloboLivre.exe');
const casa = os.homedir();
const formas = [casa, casa.replaceAll('\\', '/'), casa.replaceAll('\\', '\\\\')].flatMap((t) => [Buffer.from(t, 'utf8'), Buffer.from(t, 'utf16le')]);
let falhas = 0;
const conferir = (certo, texto) => { console.log(certo ? 'ok ' : 'FALHOU ', texto); if (!certo) falhas++; };

const comCaminho = readdirSync(pasta, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath, f.name)).filter((f) => { const b = readFileSync(f); return formas.some((x) => b.includes(x)); });
conferir(!comCaminho.length, `nenhum arquivo leva o caminho deste computador ${comCaminho.join(', ')}`);

const temporaria = mkdtempSync(path.join(os.tmpdir(), 'globolivre-conferir-'));
const ouve = (porta) => new Promise((ok) => { const s = createConnection(porta, '127.0.0.1', () => { s.destroy(); ok(true); }).on('error', () => ok(false)); });
/** O código de saída, ou null se o programa continuou aberto (e aí é encerrado aqui). */
const abrir = (opcoes, i, limite, porta) => new Promise((ok) => {
  const p = spawn(exe, [`--user-data-dir=${path.join(temporaria, String(i))}`, ...opcoes], { stdio: 'ignore' });
  let abriu = false;
  const vigia = porta && setInterval(async () => { if (await ouve(porta)) abriu = true; }, 50);
  const t = setTimeout(() => { p.removeAllListeners('exit'); p.once('exit', () => ok({ codigo: null, abriu })); p.kill(); }, limite);
  p.once('exit', (codigo) => { clearTimeout(t); ok({ codigo, abriu }); });
  p.once('exit', () => clearInterval(vigia));
});
try {
  conferir((await abrir([], 'normal', 5000)).codigo === null, 'sem opções, o programa abre e continua aberto');
  const PORTA = 9404;
  const depuracao = await abrir([`--remote-debugging-port=${PORTA}`], 'depuracao', 8000, PORTA);
  conferir(depuracao.codigo === 1 && !depuracao.abriu, 'depuração remota: encerra sem abrir a porta');
  const formasDeEscrever = ['--Remote-Debugging-Port=9404', '-remote-debugging-port=9404', '/remote-debugging-port=9404'];
  const lista = [...OPCOES_PROIBIDAS.filter((o) => o !== 'remote-debugging-port').map((o) => `--${o}=1`), ...formasDeEscrever];
  for (let i = 0; i < lista.length; i += 4) {
    const r = await Promise.all(lista.slice(i, i + 4).map((o, j) => abrir([o], i + j, 8000)));
    r.forEach((x, j) => conferir(x.codigo !== null, `${lista[i + j]} encerra (código ${x.codigo})`));
  }
} finally { rmSync(temporaria, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
console.log(falhas ? `${falhas} falha(s): não publique.` : 'Pacote conferido.');
process.exitCode = falhas ? 1 : 0;
