// Endereços da rede local que a pessoa já permitiu, por projeto. Fica na pasta de dados do programa, nunca no
// projeto: quem envia um projeto não pode mandar a permissão junto.
import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { gravar } from './gravacao.ts';

export const MAX_ARQUIVO = 2 * 1024 * 1024;
export const MAX_PROJETOS = 200;
export const MAX_ENDERECOS = 500; // por projeto

type Permitidos = Map<string, string[]>; // caminho do projeto -> endereços, do mais antigo para o mais novo

const textos = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export class Confianca {
  private arquivo: string;
  private fila: Promise<unknown> = Promise.resolve();
  constructor(arquivo: string) { this.arquivo = arquivo; }

  /** Arquivo ausente, grande demais ou estragado: nada permitido. */
  private async ler(): Promise<Permitidos> {
    try {
      if ((await stat(this.arquivo)).size > MAX_ARQUIVO) return new Map();
      const d: unknown = JSON.parse(await readFile(this.arquivo, 'utf8'));
      if (!Array.isArray(d) || !d.every((x) => Array.isArray(x) && typeof x[0] === 'string' && textos(x[1]))) return new Map();
      return new Map(d as [string, string[]][]);
    } catch { return new Map(); }
  }

  /** Dos `enderecos` do projeto em `caminho`, os que ainda precisam da confirmação da pessoa. */
  async pendentes(caminho: string, enderecos: string[]): Promise<string[]> {
    await this.fila;
    const ja = new Set((await this.ler()).get(path.resolve(caminho)));
    return enderecos.filter((e) => !ja.has(e));
  }

  permitir(caminho: string, enderecos: string[]): Promise<void> {
    const tarefa = this.fila.then(async () => {
      const tudo = await this.ler();
      const chave = path.resolve(caminho);
      const antes = tudo.get(chave) ?? [];
      const novos = [...new Set(enderecos)].filter((e) => !antes.includes(e));
      if (!novos.length) return; // salvar acontece a toda hora: só grava quando há novidade
      tudo.delete(chave);
      tudo.set(chave, [...antes, ...novos].slice(-MAX_ENDERECOS));
      // Passou do limite: os projetos permitidos há mais tempo saem, e voltam a perguntar.
      const lista = [...tudo].slice(-MAX_PROJETOS);
      while (lista.length && Buffer.byteLength(JSON.stringify(lista)) > MAX_ARQUIVO) lista.shift();
      await mkdir(path.dirname(this.arquivo), { recursive: true });
      await gravar(this.arquivo, lista, MAX_ARQUIVO);
    });
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }
}
