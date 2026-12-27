import { rename, writeFile } from 'node:fs/promises';

/** Maior projeto que o programa abre; por isso, também o maior que ele grava. */
export const TAMANHO_MAX = 200 * 1024 * 1024;

/**
 * Grava em arquivo temporário e troca no fim: uma queda no meio não estraga o projeto anterior.
 * O JSON vai sem recuos, que mais que dobram o tamanho de um projeto com muitos vértices.
 */
export async function gravar(caminho: string, dados: unknown, limite = TAMANHO_MAX) {
  let texto: string | null = null;
  try { texto = JSON.stringify(dados); } catch (e) { if (!(e instanceof RangeError)) throw e; }
  if (texto === null || Buffer.byteLength(texto) > limite)
    throw new Error(`O projeto passaria de ${Math.round(limite / 1024 / 1024)} MB e não poderia ser aberto de novo, por isso não foi salvo. O arquivo anterior continua como estava. Remova parte dos dados ou mantenha-os ligados à fonte.`);
  const temp = `${caminho}.tmp`;
  await writeFile(temp, texto, 'utf8');
  await trocar(temp, caminho);
}

/** No Windows, a troca é recusada enquanto outro programa (antivírus, nuvem, cópia de segurança) lê o arquivo: tenta por uns 3 segundos. */
async function trocar(temp: string, caminho: string) {
  for (let espera = 20; ; espera *= 2) {
    try { await rename(temp, caminho); return; }
    catch (e) {
      if (espera > 1500 || !['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await new Promise((ok) => setTimeout(ok, espera));
    }
  }
}
