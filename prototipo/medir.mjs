// Mede cada cenário em um processo novo, um por vez, para um não atrapalhar o outro.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import electron from 'electron';

const pasta = 'resultados';
mkdirSync(pasta, { recursive: true });
const pedidos = process.argv.slice(2);
const cenarios = pedidos.length ? pedidos : ['base', 'relevo', 'marcadores', 'completo'];
const lista = [];
for (const c of cenarios) {
  const codigo = await new Promise((ok) => {
    const p = spawn(electron, ['.', `--cenario=${c}`, `--saida=${pasta}`], { stdio: ['ignore', 'ignore', 'inherit'] });
    const t = setTimeout(() => p.kill(), 60_000);
    p.on('exit', (x) => { clearTimeout(t); ok(x); });
  });
  if (codigo !== 0) { console.error(`${c}: falhou (código ${codigo})`); process.exitCode = 1; continue; }
  const r = JSON.parse(readFileSync(`${pasta}/${c}.json`, 'utf8'));
  lista.push(r);
  console.log(JSON.stringify(r));
}
writeFileSync(`${pasta}/resumo.json`, JSON.stringify(lista, null, 2));
