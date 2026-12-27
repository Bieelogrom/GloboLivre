// Mapas favoritos, em um arquivo próprio na pasta de dados do programa: uma versão mais antiga regrava a
// configuração só com o que conhece, e os apagaria. Sem dependência do Electron.
import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { lerFavoritos, type Favorito } from '../src/comum/config.ts';
import { gravar } from './gravacao.ts';

export const MAX_ARQUIVO = 2 * 1024 * 1024;

export class Favoritos {
  atual: Favorito[] = [];
  private arquivo: string;
  private copiarAntes = false; // o arquivo tem algo que o programa não leu: não pode ser trocado sem cópia
  private fila: Promise<unknown> = Promise.resolve();
  constructor(arquivo: string) { this.arquivo = arquivo; }

  async carregar(): Promise<void> {
    try {
      if ((await stat(this.arquivo)).size > MAX_ARQUIVO) throw new Error('grande demais');
      const d: unknown = JSON.parse(await readFile(this.arquivo, 'utf8'));
      this.atual = lerFavoritos(d);
      this.copiarAntes = !Array.isArray(d) || this.atual.length < d.length;
    } catch (e) {
      this.atual = [];
      this.copiarAntes = (e as NodeJS.ErrnoException).code !== 'ENOENT';
    }
  }

  guardar(lista: unknown): Promise<void> {
    if (!Array.isArray(lista)) return Promise.reject(new Error('Lista de favoritos inválida.'));
    const novos = lerFavoritos(lista);
    this.atual = novos;
    const tarefa = this.fila.then(async () => {
      await mkdir(path.dirname(this.arquivo), { recursive: true });
      // Se a cópia falhar, nada é gravado por cima.
      if (this.copiarAntes) await copyFile(this.arquivo, `${this.arquivo}.${Date.now()}.copia`, constants.COPYFILE_EXCL);
      this.copiarAntes = false;
      await gravar(this.arquivo, novos, MAX_ARQUIVO);
    });
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }

  /** Termina quando não houver mais gravação na fila. */
  esperar(): Promise<unknown> { return this.fila; }
}
