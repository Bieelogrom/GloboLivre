import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { CONFIG_PADRAO, lerConfig } from '../src/comum/config';
import { gravar, TAMANHO_MAX } from './gravacao';
import { existeSemTocarNaRede } from './protecoes';
import { lerProjeto, type Projeto, type Recente } from '../src/comum/projeto';

let fila: Promise<unknown> = Promise.resolve();
export function gravarProjeto(caminho: string, projeto: unknown): Promise<Projeto> {
  const p = lerProjeto(projeto);
  const tarefa = fila.then(() => gravar(caminho, p)).then(() => p);
  fila = tarefa.catch(() => {});
  return tarefa;
}

/** Termina quando não houver mais gravação na fila: fechar antes disso perderia o que falta. */
export const esperarGravacoes = () => fila.then(() => {});

export async function carregarProjeto(caminho: string): Promise<Projeto> {
  if ((await stat(caminho)).size > TAMANHO_MAX) throw new Error('O arquivo é grande demais para ser um projeto.');
  const conteudo = await readFile(caminho, 'utf8');
  let dados: unknown;
  try { dados = JSON.parse(conteudo); } catch { throw new Error('O arquivo está danificado ou não é um projeto do GloboLivre.'); }
  return lerProjeto(dados);
}

export class Configuracao {
  atual = CONFIG_PADRAO;
  constructor(private arquivo: string) {}
  async carregar() {
    try { this.atual = lerConfig(JSON.parse(await readFile(this.arquivo, 'utf8'))); } catch { /* ainda não existe: fica o padrão */ }
  }
  async mudar(p: unknown) {
    this.atual = lerConfig({ ...this.atual, ...(p && typeof p === 'object' ? p : {}) });
    const copia = this.atual;
    const tarefa = fila.then(async () => { await mkdir(path.dirname(this.arquivo), { recursive: true }); await gravar(this.arquivo, copia); });
    fila = tarefa.catch(() => {});
    return tarefa;
  }
}

export class Recentes {
  private lista: Omit<Recente, 'existe'>[] = [];
  constructor(private arquivo: string) {}

  async carregar() {
    try {
      const d: unknown = JSON.parse(await readFile(this.arquivo, 'utf8'));
      if (Array.isArray(d))
        this.lista = d.filter((r) => r && typeof r.caminho === 'string' && typeof r.nome === 'string' && typeof r.aberto === 'number');
    } catch { /* primeira execução ou lista ilegível: começa vazia */ }
  }
  ver(): Recente[] { return this.lista.map((r) => ({ ...r, existe: existeSemTocarNaRede(r.caminho) })); }
  contem(caminho: string) { return this.lista.some((r) => r.caminho === caminho); }
  async registrar(caminho: string, nome: string) {
    this.lista = [{ caminho, nome, aberto: Date.now() }, ...this.lista.filter((r) => r.caminho !== caminho)].slice(0, 12);
    await this.persistir();
  }
  async esquecer(caminho: string) {
    this.lista = this.lista.filter((r) => r.caminho !== caminho);
    await this.persistir();
  }
  private async persistir() {
    try {
      await mkdir(path.dirname(this.arquivo), { recursive: true });
      await gravar(this.arquivo, this.lista);
    } catch (e) { console.error('Não foi possível gravar os recentes:', e); }
  }
}
