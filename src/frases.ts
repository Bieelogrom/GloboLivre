export interface Frase { texto: string; autor: string | null; fonte: string | null }

// Só autores em domínio público com página em português no Wikiquote.
const AUTORES = ['Fernando Pessoa', 'Luís de Camões', 'Eça de Queirós', 'Lima Barreto', 'Charles Darwin'];
// Escritas para o GloboLivre: aparecem sem internet.
const PROPRIAS = ['Todo mapa começa com uma pergunta.', 'O mundo é grande. Comece por um ponto.', 'Subir um pouco muda o que se vê.', 'Toda viagem cabe primeiro num mapa.'];
const VALIDADE = 7 * 24 * 3600 * 1000;
const sortear = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];

/** Tira as citações curtas do texto de uma página, pulando seções que falam sobre o autor ou têm autoria duvidosa. */
export function extrairFrases(wiki: string): string[] {
  const saida = new Set<string>();
  let pular = 0;
  for (const linha of wiki.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '').split('\n')) {
    const titulo = /^(=+)\s*(.*?)\s*=+\s*$/.exec(linha);
    if (titulo) {
      const nivel = titulo[1].length;
      if (pular && nivel <= pular) pular = 0;
      if (!pular && /sobre|atribu|duvid|disput|incorret|falsa|ver também|veja também|liga[çc]|refer|fonte/i.test(titulo[2])) pular = nivel;
      continue;
    }
    if (pular || !/^\*\s*[^*:#\s]/.test(linha)) continue;
    const t = linha.slice(1).replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<br\s*\/?>/gi, ' / ')
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().replace(/^["“”«']+\s*|\s*["“”»']+(?=[.!?]?$)/g, '').trim();
    if (t.length >= 25 && t.length <= 160 && /[.!?…]$/.test(t) && !/[{}[\]<>|=]|https?:|\(\.\.\.\)|\d{4}/.test(t)) saida.add(t);
  }
  return [...saida];
}

/** Uma página por vez, guardada por uma semana: o Wikiquote limita pedidos seguidos. */
export async function fraseAleatoria(): Promise<Frase> {
  const autor = sortear(AUTORES);
  const chave = `frases:${autor}`;
  const fonte = `https://pt.wikiquote.org/wiki/${encodeURIComponent(autor.replace(/ /g, '_'))}`;
  let lista: string[] = [];
  try {
    const g = JSON.parse(localStorage.getItem(chave) ?? 'null') as { em: number; lista: string[] } | null;
    if (g && Date.now() - g.em < VALIDADE) lista = g.lista;
    else {
      const q = new URLSearchParams({ action: 'parse', page: autor, prop: 'wikitext', format: 'json', formatversion: '2', redirects: '1', origin: '*' });
      const r = await fetch(`https://pt.wikiquote.org/w/api.php?${q}`, { signal: AbortSignal.timeout(6000) });
      if (r.ok) lista = extrairFrases(((await r.json()) as { parse?: { wikitext: string } }).parse?.wikitext ?? '');
      if (lista.length) localStorage.setItem(chave, JSON.stringify({ em: Date.now(), lista }));
    }
  } catch { /* sem internet: usa as próprias */ }
  return lista.length ? { texto: sortear(lista), autor, fonte } : { texto: sortear(PROPRIAS), autor: null, fonte: null };
}
