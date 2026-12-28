// Desfazer e refazer das mudanças do projeto. Cada passo guarda só as partes que mudaram; o que não mudou dentro
// delas é o mesmo objeto, então um projeto grande não é copiado. A câmera não entra. Sem tela, para ser testado.
import { nomeEmFrase, type Projeto } from '../comum/projeto.ts';

export const MAX_PASSOS = 100;
const PARTES = ['nome', 'mapas', 'pastas', 'lugares', 'ligacoes', 'relevo', 'unidades', 'coordenadas'] as const;

export interface Passo {
  antes: Partial<Projeto>; depois: Partial<Projeto>; descricao: string;
  /** Mudanças seguidas com a mesma marca (arrastar a opacidade, digitar o nome) viram um passo só. */
  junta?: string;
  /** O que dava para refazer antes deste passo. */
  refazer: Passo[];
}

type Item = { id: string; nome: string; visivel: boolean };
/** Campos que diferem. Listas dentro do item (pontos) são comparadas pelo objeto: iguais são o mesmo. */
const campos = (a: object, b: object) => [...new Set([...Object.keys(a), ...Object.keys(b)])]
  .filter((k) => (a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k]);

interface Diferenca { entraram: Item[]; sairam: Item[]; mudaram: [Item, Item, string[]][]; ordem: boolean }
function comparar(antes: Item[], depois: Item[]): Diferenca {
  const velhos = new Map(antes.map((x) => [x.id, x]));
  const d: Diferenca = { entraram: [], sairam: [], mudaram: [], ordem: false };
  for (const novo of depois) {
    const velho = velhos.get(novo.id);
    if (!velho) { d.entraram.push(novo); continue; }
    velhos.delete(novo.id);
    if (velho !== novo) { const c = campos(velho, novo); if (c.length) d.mudaram.push([velho, novo, c]); }
  }
  d.sairam = [...velhos.values()];
  d.ordem = !d.entraram.length && !d.sairam.length && antes.some((x, i) => x.id !== depois[i].id);
  return d;
}
const vazia = (d: Diferenca) => !d.entraram.length && !d.sairam.length && !d.mudaram.length && !d.ordem;

const aspas = (nome: string) => `“${nomeEmFrase(nome.length > 40 ? `${nome.slice(0, 39).trimEnd()}…` : nome)}”`;

/** O que a mudança faz, para escrever depois de "Desfazer: ". */
function descrever(antes: Projeto, p: Partial<Projeto>, partes: readonly (typeof PARTES)[number][]): string {
  const dif = (k: 'mapas' | 'pastas' | 'lugares' | 'ligacoes') => (partes.includes(k) ? comparar(antes[k], p[k]!) : null);
  const [mapas, pastas, lugares, ligacoes] = [dif('mapas'), dif('pastas'), dif('lugares'), dif('ligacoes')];
  if (partes.includes('nome')) return 'mudar o nome do projeto';
  if (partes.includes('relevo') || partes.includes('unidades') || partes.includes('coordenadas')) return 'mudar as configurações do projeto';
  const um = (d: Diferenca, artigo: string): string => {
    if (d.entraram.length) return `adicionar ${artigo}${aspas(d.entraram[0].nome)}`;
    if (d.sairam.length) return `remover ${artigo}${aspas(d.sairam[0].nome)}`;
    if (d.ordem) return 'mudar a ordem dos mapas';
    const [, novo, c] = d.mudaram[0];
    if (c.join() === 'visivel') return `${novo.visivel ? 'mostrar' : 'ocultar'} ${aspas(novo.nome)}`;
    if (c.join() === 'alfa') return `mudar a opacidade de ${aspas(novo.nome)}`;
    if (c.join() === 'pasta' || c.join() === 'pai') return `mover ${aspas(novo.nome)}`;
    return `editar ${artigo}${aspas(novo.nome)}`;
  };
  if (mapas) return um(mapas, 'o mapa ');
  if (ligacoes) return um(ligacoes, 'os dados ligados ');
  const todas = [pastas, lugares].filter((d) => d !== null);
  const entraram = todas.flatMap((d) => d.entraram), sairam = todas.flatMap((d) => d.sairam), mudaram = todas.flatMap((d) => d.mudaram);
  if (entraram.length + sairam.length + mudaram.length === 1) return um(pastas && !vazia(pastas) ? pastas : lugares!, pastas && !vazia(pastas) ? 'a pasta ' : '');
  if (entraram.length || sairam.length) {
    const [verbo, lista, dasPastas] = entraram.length ? ['adicionar', entraram, pastas?.entraram] : ['remover', sairam, pastas?.sairam];
    // Uma pasta que entra ou sai com o conteúdo (importação, remoção) é chamada pelo nome dela.
    return dasPastas?.length ? `${verbo} a pasta ${aspas(dasPastas[0].nome)}` : `${verbo} ${lista.length} lugares`;
  }
  return mudaram.every(([, , c]) => c.join() === 'visivel') ? `marcar ou desmarcar ${mudaram.length} itens` : `mudar ${mudaram.length} itens`;
}

/** Uma parte do projeto ficou de fato diferente. */
const mudou = <K extends keyof Projeto>(k: K, a: Partial<Projeto>, b: Partial<Projeto>) =>
  a[k] !== b[k] && (!Array.isArray(b[k]) || !vazia(comparar(a[k] as Item[], b[k] as Item[])));

export class Historico {
  private feitos: Passo[] = [];
  private desfeitos: Passo[] = [];
  private aberto = false; // o último passo ainda aceita juntar

  get proximoDesfazer() { return this.feitos.at(-1); }
  get proximoRefazer() { return this.desfeitos.at(-1); }

  /** Chamado antes de `p` ser aplicado a `atual`. O que não muda nada fica de fora. */
  registrar(atual: Projeto, p: Partial<Projeto>, junta?: string): Passo | undefined {
    const partes = PARTES.filter((k) => k in p && mudou(k, atual, p));
    if (!partes.length) return;
    const topo = this.feitos.at(-1);
    const refazer = this.desfeitos;
    this.desfeitos = [];
    const de = (o: Partial<Projeto>) => Object.fromEntries(partes.map((k) => [k, o[k]])) as Partial<Projeto>;
    if (junta && this.aberto && topo?.junta === junta) {
      topo.depois = { ...topo.depois, ...de(p) };
      if (PARTES.some((k) => k in topo.depois && mudou(k, topo.antes, topo.depois))) return topo;
      // Voltou ao começo no mesmo gesto: não há o que desfazer, e o que dava para refazer continua.
      this.feitos.pop();
      this.desfeitos = topo.refazer;
      this.aberto = false;
      return;
    }
    const passo: Passo = { antes: de(atual), depois: de(p), descricao: descrever(atual, p, partes), junta, refazer };
    this.feitos.push(passo);
    if (this.feitos.length > MAX_PASSOS) this.feitos.shift();
    this.aberto = true;
    return passo;
  }
  /** Termina o gesto: a próxima mudança é outro passo. */
  fechar(): void { this.aberto = false; }

  desfazer(): Passo | undefined {
    const passo = this.feitos.pop();
    if (passo) this.desfeitos.push(passo);
    this.aberto = false;
    return passo;
  }
  refazer(): Passo | undefined {
    const passo = this.desfeitos.pop();
    if (passo) this.feitos.push(passo);
    this.aberto = false;
    return passo;
  }
}
