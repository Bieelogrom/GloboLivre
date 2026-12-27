// Um Shapefile ou um MIF são vários arquivos de mesmo nome. Quando a pessoa escolhe o principal, os outros são lidos aqui.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const IRMAOS: Record<string, string[]> = { '.shp': ['.dbf', '.shx', '.prj', '.cpg'], '.mif': ['.mid'] };

/** Só arquivos comuns da mesma pasta, de mesmo nome e com uma das extensões do formato; `limite` vale para a soma. */
export async function lerIrmaos(escolhido: string, limite: number): Promise<{ nome: string; bytes: ArrayBuffer }[]> {
  const ext = path.extname(escolhido);
  const aceitas = IRMAOS[ext.toLowerCase()];
  if (!aceitas) return [];
  const pasta = path.dirname(escolhido);
  const base = path.basename(escolhido, ext).toLowerCase();
  const saida: { nome: string; bytes: ArrayBuffer }[] = [];
  let total = (await stat(escolhido)).size;
  for (const item of await readdir(pasta, { withFileTypes: true })) {
    const e = path.extname(item.name).toLowerCase();
    if (!item.isFile() || !aceitas.includes(e) || item.name.slice(0, -e.length).toLowerCase() !== base || saida.length >= aceitas.length) continue;
    const caminho = path.join(pasta, item.name);
    total += (await stat(caminho)).size;
    if (total > limite) throw new Error('Os arquivos do conjunto passam de 100 MB.');
    saida.push({ nome: item.name, bytes: new Uint8Array(await readFile(caminho)).buffer });
  }
  return saida;
}
