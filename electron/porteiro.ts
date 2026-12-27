// Confere o destino de cada pedido da janela (imagens de mapa, principalmente). Um redirecionamento, ou um nome
// público, não pode levar a um aparelho da rede local sem que a pessoa tenha digitado ou permitido aquele endereço.
// Sem dependência do Electron: quem resolve nomes e pergunta à pessoa é o processo principal.
import { ehLocal, ipLocal } from './enderecos.ts';

export const VALIDADE = 30_000;
/**
 * Segurar um pedido é seguro: nada sai. Por isso uma demora ou falha passageira do DNS espera, em vez de derrubar o
 * mapa. `total`: o máximo de espera. `novas`: intervalos entre novas tentativas depois de uma falha. `cedo`: a partir
 * daqui (ou da primeira falha) já se olha se há proxy, e quem não pode esperar (abrir e gravar) segue sem a resposta.
 */
export interface Prazos { total: number; cedo: number; novas: number[] }
export const PRAZOS: Prazos = { total: 30_000, cedo: 3_000, novas: [500, 1_000, 2_000, 4_000] };
const MAX_PERGUNTAS = 3; // por projeto aberto: um servidor não pode encher a tela de perguntas

/**
 * 'nulo': o nome só aponta para 0.0.0.0 ou ::, como fazem os bloqueadores de anúncios. 'demorou' e 'falhou' não dizem
 * para onde o nome vai: não são guardados, e o próximo pedido confere de novo.
 */
type Alcance = 'publico' | 'local' | 'nulo' | 'demorou' | 'falhou';

interface Consulta { desde: number; fim: Promise<Alcance>; tropeco: Promise<null> }

export class Resolvedor {
  private guardados = new Map<string, { ate: number; alcance: Alcance }>();
  private consultas = new Map<string, Consulta>();
  private ips: (nome: string) => Promise<string[]>;
  private agora: () => number;
  private prazos: Prazos;
  constructor(ips: (nome: string) => Promise<string[]>, agora: () => number = Date.now, prazos: Prazos = PRAZOS) {
    this.ips = ips; this.agora = agora; this.prazos = prazos;
  }

  /**
   * `nome` como em URL.hostname. Espera a resposta até o prazo total; se ela tarda ou falha e `comProxy` diz que há
   * proxy, devolve 'proxy' sem esperar mais.
   */
  async alcance(nome: string, comProxy?: () => Promise<boolean>): Promise<Alcance | 'proxy'> {
    const ja = this.pronto(nome);
    if (ja) return ja;
    const c = this.consultar(nome);
    if (comProxy) {
      const antes = await Promise.race([c.fim, c.tropeco]);
      if (antes && antes !== 'falhou' && antes !== 'demorou') return antes;
      if (await comProxy()) return 'proxy';
    }
    return c.fim;
  }

  /** Sem segurar ninguém: a resposta, se vier logo e sem falha; senão 'demorou', e a consulta continua. */
  logo(nome: string): Promise<Alcance> {
    const ja = this.pronto(nome);
    if (ja) return Promise.resolve(ja);
    const c = this.consultar(nome);
    return Promise.race([c.fim, c.tropeco.then((): Alcance => 'demorou')]);
  }

  private pronto(nome: string): Alcance | null {
    if (ehLocal(nome) || ipLocal(nome)) return 'local';
    const ja = this.guardados.get(nome);
    return ja && ja.ate > this.agora() ? ja.alcance : null;
  }

  private guardar(nome: string, ips: string[]): Alcance {
    const alcance = ips.every((ip) => ip === '0.0.0.0' || ip === '::') ? 'nulo' : ips.some(ipLocal) ? 'local' : 'publico';
    if (this.guardados.size >= 1000) this.guardados.clear();
    this.guardados.set(nome, { ate: this.agora() + VALIDADE, alcance });
    return alcance;
  }

  private consultar(nome: string): Consulta {
    const ja = this.consultas.get(nome);
    if (ja && this.agora() - ja.desde <= this.prazos.total) return ja;
    let tropecar!: (v: null) => void;
    const tropeco = new Promise<null>((ok) => { tropecar = ok; });
    const fim = new Promise<Alcance>((ok) => {
      let acabou = false;
      let outra: ReturnType<typeof setTimeout> | undefined;
      const terminar = (a: Alcance) => {
        acabou = true;
        for (const r of [total, cedo, outra]) clearTimeout(r);
        if (this.consultas.get(nome)?.fim === fim) this.consultas.delete(nome);
        tropecar(null);
        ok(a);
      };
      const total = setTimeout(terminar, this.prazos.total, 'demorou' as Alcance);
      const cedo = setTimeout(tropecar, this.prazos.cedo, null);
      const tentar = (n: number) => {
        const falhar = () => {
          if (acabou) return;
          tropecar(null);
          if (n < this.prazos.novas.length) outra = setTimeout(tentar, this.prazos.novas[n], n + 1); else terminar('falhou');
        };
        // Uma resposta que chega depois do prazo ainda vale para os próximos pedidos.
        this.ips(nome).then((ips) => { if (ips.length) terminar(this.guardar(nome, ips)); else falhar(); }, falhar);
      };
      tentar(0);
    });
    const consulta = { desde: this.agora(), fim, tropeco };
    this.consultas.set(nome, consulta);
    return consulta;
  }
}

/** Servidor e porta, com a porta sempre escrita: é a isso que uma permissão vale. */
const chave = (u: URL) => `${u.hostname}:${u.port || (/^(https|wss):$/.test(u.protocol) ? '443' : '80')}`;
const nomeDe = (servidor: string) => servidor.slice(0, servidor.lastIndexOf(':'));
const ler = (url: string) => { try { return new URL(url); } catch { return null; } };
/** O mesmo servidor e porta, ou a troca de http por https no mesmo nome. */
export function mesmoServidor(a: string, b: string): boolean {
  const [u, v] = [ler(a), ler(b)];
  if (!u || !v || !u.hostname) return false;
  return chave(u) === chave(v) || (u.hostname === v.hostname && u.protocol === 'http:' && !u.port && v.protocol === 'https:' && !v.port);
}

/** Servidores ("nome:porta") que um endereço, ou um modelo de mapa, pode usar. */
export function servidores(url: string): string[] {
  const modelo = url.replace(/%7b/gi, '{').replace(/%7d/gi, '}');
  const achados = ['a', 'b', 'c'].map((s) => {
    const u = ler(modelo.replace(/\{s\}/g, s).replace(/\{[^{}]*\}/g, '1'));
    return u?.hostname ? chave(u) : '';
  });
  return [...new Set(achados)].filter(Boolean);
}

export interface Acoes {
  /** A pessoa já respondeu "Permitir" para este servidor e porta, neste projeto? */
  lembrado(caminho: string, servidor: string): Promise<boolean>;
  lembrar(caminho: string, servidor: string): Promise<void>;
  /** `veioDe` é o servidor que redirecionou; null quando o próprio nome aponta para a rede local. */
  perguntar(destino: string, veioDe: string | null, pedido: 'imagens' | 'dados'): Promise<boolean>;
  /** O pedido deste endereço sairia por um proxy? Só então um nome que o DNS não resolve pode seguir. */
  temProxy(url: string): Promise<boolean>;
  /** Mudou a lista dos endereços do projeto que estão barrados. */
  avisar?(barradas: string[]): void;
}

interface Sessao {
  caminho: string;
  doArquivo: Set<string>; // endereços que vieram no arquivo: não foram digitados agora
  vistos: Set<string>; // endereços acrescentados nesta sessão que já não contam como digitados agora
  permitidos: Set<string>; // servidores, como os demais abaixo
  recusados: Set<string>; // dos endereços retidos ao abrir
  negados: Set<string>; // a pergunta teve "Bloquear", ou já não podia ser feita
  perguntando: Set<string>;
  barrados: Set<string>; // servidores escritos no projeto cujos pedidos foram bloqueados
  respostas: Map<string, Promise<boolean>>;
  perguntas: number;
}

export class Porteiro {
  private sessao: Sessao | null = null;
  // Por id do pedido. `local`: o último salto foi para um aparelho da rede local, e foi aceito.
  private saltos = new Map<number, { inicio: string; anterior: string; local: boolean }>();
  private soltar!: () => void;
  private solta!: Promise<null>; // resolve quando o projeto é trocado ou fechado
  private fila: Promise<unknown> = Promise.resolve();
  private resolvedor: Resolvedor;
  private acoes: Acoes;
  private esperaDigitado: number;
  constructor(resolvedor: Resolvedor, acoes: Acoes, esperaDigitado = 3_000) {
    this.resolvedor = resolvedor; this.acoes = acoes; this.esperaDigitado = esperaDigitado;
    this.renovar();
  }

  /** Os pedidos à espera do DNS são do projeto que saiu: nenhum segue. */
  private renovar(): void {
    this.soltar?.();
    this.solta = new Promise((ok) => { this.soltar = () => ok(null); });
  }

  /** O alcance do destino de um pedido, que pode ficar segurado; null se o projeto mudou enquanto isso. */
  private esperar(url: string, nome: string): Promise<Alcance | 'proxy' | null> {
    const solta = this.solta;
    return Promise.race([solta, this.resolvedor.alcance(nome, () => this.acoes.temProxy(url))]);
  }

  private alcances(url: string): Promise<Alcance[]> {
    return Promise.all(servidores(url).map((s) => this.resolvedor.logo(nomeDe(s))));
  }

  /** Dos `urls`, os que o texto não mostra serem locais (`locais`), mas cujo nome aponta para a rede local. */
  async locaisPorNome(urls: string[], locais: string[]): Promise<string[]> {
    const outros = [...new Set(urls)].filter((u) => !locais.includes(u));
    const achados = await Promise.all(outros.map(async (u) => (await this.alcances(u)).includes('local')));
    return outros.filter((_, i) => achados[i]);
  }

  /**
   * Começa um projeto. `locais` são os endereços que o texto já mostra serem locais; a eles se juntam os de nome
   * público que aponta para a rede local. Devolve os que ainda precisam da permissão da pessoa.
   */
  async abrir(caminho: string, urls: string[], locais: string[], pendentes: (u: string[]) => Promise<string[]>): Promise<string[]> {
    const unicos = [...new Set(urls)];
    const todos = [...locais, ...await this.locaisPorNome(unicos, locais)];
    const conhecidos = [...new Set([...todos, ...unicos])];
    const faltam = new Set(await pendentes(conhecidos));
    const retidos = todos.filter((u) => faltam.has(u));
    this.renovar();
    this.sessao = {
      caminho, doArquivo: new Set(unicos), vistos: new Set(), respostas: new Map(), perguntas: 0,
      permitidos: new Set(conhecidos.filter((u) => !faltam.has(u)).flatMap(servidores)),
      recusados: new Set(retidos.flatMap(servidores)), negados: new Set(), perguntando: new Set(), barrados: new Set(),
    };
    return retidos;
  }

  /**
   * O projeto em `caminho` foi gravado. Só o que a pessoa acrescentou ou mudou nesta sessão conta como digitado.
   * Devolve, desses, os da rede local que podem ter a permissão guardada: nunca os de um servidor bloqueado.
   * `alheios` estão no projeto mas não foram digitados (vieram do catálogo): sem permissão, mas entram nas barradas.
   */
  async salvou(caminho: string, urls: string[], locais: string[], alheios: string[] = []): Promise<string[]> {
    const s = this.sessao;
    if (!s || s.caminho !== caminho) return [];
    for (const u of alheios) if (!s.doArquivo.has(u)) s.vistos.add(u);
    const novos = [...new Set(urls)].filter((u) => !s.doArquivo.has(u) && !s.vistos.has(u));
    const achados = await Promise.all(novos.map(async (u) => {
      const alcances = locais.includes(u) ? ['local'] : await this.alcances(u);
      if (alcances.includes('demorou')) return false; // sem resposta: fica para a próxima gravação
      s.vistos.add(u);
      return alcances.includes('local') && !servidores(u).some((n) => s.negados.has(n) || s.perguntando.has(n));
    }));
    const aceitos = novos.filter((_, i) => achados[i]);
    for (const u of aceitos) for (const n of servidores(u)) s.permitidos.add(n);
    if (s.barrados.size) this.avisar(s);
    return aceitos;
  }

  permitirRetidos(): void {
    for (const n of this.sessao?.recusados ?? []) this.sessao!.permitidos.add(n);
    this.sessao?.recusados.clear();
    this.sessao?.barrados.clear();
  }

  fechar(): void { this.sessao = null; this.renovar(); }

  terminou(id: number): void { this.saltos.delete(id); }

  /** Endereços do projeto aberto que tiveram pedidos bloqueados. */
  barradas(): string[] {
    const s = this.sessao;
    if (!s) return [];
    return [...s.doArquivo, ...s.vistos].filter((u) => servidores(u).some((n) => s.barrados.has(n)));
  }

  private avisar(s: Sessao): void { if (this.sessao === s) this.acoes.avisar?.(this.barradas()); }

  private barrar(s: Sessao, servidor: string): void {
    if (s.barrados.has(servidor)) return;
    s.barrados.add(servidor);
    this.avisar(s);
  }

  /** Chamado antes de cada pedido e, de novo, com o mesmo `id`, antes de seguir cada redirecionamento. */
  async conferir(id: number, url: string): Promise<boolean> {
    const u = ler(url);
    if (!u) return false;
    const salto = this.saltos.get(id);
    const agora = { inicio: salto?.inicio ?? chave(u), anterior: url, local: false };
    this.saltos.set(id, agora);
    const aceitar = () => { agora.local = true; return true; };
    // No mesmo servidor, não se pergunta de novo se ele já era local e aceito.
    if (salto?.local && mesmoServidor(salto.anterior, url)) return aceitar();
    // Local já no texto, sem redirecionamento: a janela só pede o que a pessoa digitou ou permitiu ao abrir.
    if (!salto && ehLocal(u.hostname)) return aceitar();
    const alcance = await this.esperar(url, u.hostname);
    if (alcance === 'publico' || alcance === 'proxy') return true;
    // Sem resposta até o prazo: este pedido não sai, e nada fica guardado.
    if (alcance === null || alcance === 'demorou' || alcance === 'falhou') return false;
    const s = this.sessao;
    if (!s) return false;
    const destino = chave(u);
    if (s.permitidos.has(destino)) return aceitar();
    if (alcance === 'nulo') return false;
    const pode = !s.recusados.has(destino) && await this.decidir(s, destino, salto ? new URL(salto.anterior).hostname : null, 'imagens');
    if (!pode) this.barrar(s, salto?.inicio ?? destino);
    return pode && aceitar();
  }

  /**
   * Cada endereço que o processo principal vai baixar (dados ligados e links), antes do pedido. `anterior` é quem
   * levou a ele: um redirecionamento ou o arquivo que o cita; null no primeiro endereço, digitado ou do projeto.
   */
  async conferirDownload(url: string, anterior: string | null): Promise<boolean | 'sem-resposta'> {
    const u = ler(url);
    if (!u) return false;
    const s = this.sessao;
    const destino = chave(u);
    // Digitado agora: não veio no arquivo nem passou por uma gravação. Decidido antes de qualquer espera.
    const digitado = !!s && !s.doArquivo.has(url) && !s.vistos.has(url);
    const aceitar = () => { s!.permitidos.add(destino); return true; };
    if (anterior !== null && s && mesmoServidor(anterior, url)) {
      const antes = new URL(anterior);
      if (ehLocal(antes.hostname) || s.permitidos.has(chave(antes))) return aceitar();
    }
    // Sem projeto aberto, nada vai à rede local.
    if (anterior === null && ehLocal(u.hostname)) return s ? aceitar() : false;
    const alcance = await this.esperar(url, u.hostname);
    // Público uma vez, deixa de ser "digitado agora", mesmo que nenhuma gravação tenha conseguido conferir o nome.
    if (alcance === 'publico' && anterior === null && digitado) s.vistos.add(url);
    if (alcance === 'publico' || alcance === 'proxy') return true;
    if (alcance === null) return false;
    if (alcance === 'demorou' || alcance === 'falhou') return 'sem-resposta';
    // Quem foi levado a um aparelho local por outro servidor não vai.
    if (anterior !== null || !s || this.sessao !== s) return false;
    if (digitado || s.permitidos.has(destino)) return aceitar();
    const pode = alcance === 'local' && !s.recusados.has(destino) && await this.decidir(s, destino, null, 'dados');
    if (!pode) this.barrar(s, destino);
    return pode;
  }

  private decidir(s: Sessao, destino: string, veioDe: string | null, pedido: 'imagens' | 'dados'): Promise<boolean> {
    let resposta = s.respostas.get(destino);
    if (!resposta) {
      resposta = this.consultar(s, destino, veioDe, pedido).catch(() => false);
      s.respostas.set(destino, resposta);
    }
    return resposta;
  }

  private async consultar(s: Sessao, destino: string, veioDe: string | null, pedido: 'imagens' | 'dados'): Promise<boolean> {
    if (await this.acoes.lembrado(s.caminho, destino)) { s.permitidos.add(destino); return true; }
    // Um mapa que a pessoa acabou de digitar é pedido antes de o projeto ser gravado: espera a gravação.
    const digitadoAgora = veioDe === null && ![...s.doArquivo].some((u) => servidores(u).includes(destino));
    for (let t = 0; digitadoAgora && t < this.esperaDigitado && !s.permitidos.has(destino); t += 100)
      await new Promise((ok) => setTimeout(ok, 100));
    if (s.permitidos.has(destino)) return true;
    s.perguntando.add(destino);
    // Uma pergunta por vez.
    const vez = this.fila.then(async () => {
      const sim = this.sessao === s && s.perguntas++ < MAX_PERGUNTAS && await this.acoes.perguntar(destino, veioDe, pedido) && this.sessao === s;
      if (!sim) { s.negados.add(destino); return false; }
      s.permitidos.add(destino);
      await this.acoes.lembrar(s.caminho, destino).catch(console.error);
      return true;
    }).finally(() => s.perguntando.delete(destino));
    this.fila = vez.catch(() => {});
    return vez;
  }
}
