// Desfazer e refazer das mudanças do projeto. Cada passo guarda só as partes que mudaram; o que não mudou dentro
// delas é o mesmo objeto, então um projeto grande não é copiado. A câmera não entra. Sem tela, para ser testado.
import { nomeEmFrase, type Projeto } from '../comum/projeto.ts';

export const MAX_PASSOS = 100;
/** Memória que os passos podem segurar, por estimativa. O passo mais novo fica sempre, qualquer que seja o tamanho. */
export const MAX_BYTES = 200 * 1024 * 1024;
const PARTES = ['nome', 'mapas', 'pastas', 'lugares', 'ligacoes', 'relevo', 'unidades', 'coordenadas'] as const;

export interface Passo {
  antes: Partial<Projeto>; depois: Partial<Projeto>; descricao: string;
  /** Mudanças seguidas com a mesma marca (arrastar a opacidade, digitar o nome) viram um passo só. */
  junta?: string;
  /** O que dava para refazer antes deste passo. Só o passo mais novo guarda. */
  refazer: Passo[];
  /** Estimativa do que este passo segura sozinho na memória, em bytes. */
  peso: number;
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

type Pesado = { pontos?: unknown[]; furos?: unknown[][]; atributos?: Record<string, string>; descricao?: unknown };
/** O item e o que há dentro dele; com `outro`, só o que os dois não têm em comum. Cerca de 80 bytes por vértice. */
const bytes = (x: Pesado, outro?: Pesado) => 150
  + (x.pontos && x.pontos !== outro?.pontos ? x.pontos.length * 80 : 0)
  + (x.furos && x.furos !== outro?.furos ? x.furos.reduce((s, f) => s + f.length * 80, 0) : 0)
  + (x.atributos && x.atributos !== outro?.atributos ? Object.entries(x.atributos).reduce((s, [k, v]) => s + 2 * (k.length + v.length) + 32, 0) : 0)
  + (typeof x.descricao === 'string' && x.descricao !== outro?.descricao ? 2 * x.descricao.length : 0);

/** O que o passo segura e o projeto de hoje pode não ter mais: as listas, o que saiu e a versão antiga do que mudou. */
function pesar(antes: Partial<Projeto>, depois: Partial<Projeto>): number {
  let total = 0;
  for (const k of PARTES) {
    const a = antes[k], b = depois[k];
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    const d = comparar(a as Item[], b as Item[]);
    total += 8 * (a.length + b.length);
    for (const x of d.sairam) total += bytes(x as Pesado);
    for (const [velho, novo] of d.mudaram) total += bytes(velho as Pesado, novo as Pesado);
  }
  return total;
}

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
      if (PARTES.some((k) => k in topo.depois && mudou(k, topo.antes, topo.depois))) {
        topo.peso = pesar(topo.antes, topo.depois);
        this.aparar();
        return topo;
      }
      // Voltou ao começo no mesmo gesto: não há o que desfazer, e o que dava para refazer continua.
      this.feitos.pop();
      this.desfeitos = topo.refazer;
      this.aberto = false;
      return;
    }
    const passo: Passo = { antes: de(atual), depois: de(p), descricao: descrever(atual, p, partes), junta, refazer, peso: pesar(atual, de(p)) };
    if (topo) topo.refazer = []; // já não é o mais novo: soltar o que estava preso a ele
    this.feitos.push(passo);
    this.aparar();
    this.aberto = true;
    return passo;
  }
  /** Esquece os passos mais antigos quando passam do número ou do tamanho. */
  private aparar() {
    let total = this.feitos.reduce((s, x) => s + x.peso, 0);
    while (this.feitos.length > 1 && (this.feitos.length > MAX_PASSOS || total > MAX_BYTES)) total -= this.feitos.shift()!.peso;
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
