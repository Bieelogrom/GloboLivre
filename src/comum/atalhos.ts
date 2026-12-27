// Atalhos de teclado: a lista, o padrão de cada um e as regras para trocar. Sem tela, para poder ser testado.

export const ATALHOS = [
  { id: 'salvar', nome: 'Salvar agora', padrao: 'Ctrl+S' },
  { id: 'marcador', nome: 'Novo marcador', padrao: 'Ctrl+M' },
  { id: 'caminho', nome: 'Novo caminho', padrao: 'Ctrl+L' },
  { id: 'poligono', nome: 'Novo polígono', padrao: 'Ctrl+G' },
  { id: 'medir', nome: 'Medir distância e área', padrao: 'Ctrl+D' },
  { id: 'buscar', nome: 'Buscar lugar', padrao: 'Ctrl+F' },
  { id: 'adicionarDados', nome: 'Adicionar dados', padrao: 'Ctrl+O' },
  { id: 'painel', nome: 'Painel lateral', padrao: 'Ctrl+B' },
  { id: 'norte', nome: 'Norte para cima', padrao: 'Ctrl+Shift+N' },
  { id: 'inclinar', nome: 'Inclinar ou ver de cima', padrao: 'Ctrl+I' },
  { id: 'aproximar', nome: 'Aproximar', padrao: 'Ctrl+Mais' },
  { id: 'afastar', nome: 'Afastar', padrao: 'Ctrl+Menos' },
  { id: 'configuracoes', nome: 'Configurações do programa', padrao: 'Ctrl+Vírgula' },
  { id: 'marcarTodos', nome: 'Marcar todos os lugares', padrao: 'Ctrl+Shift+A' },
  { id: 'desmarcarTodos', nome: 'Desmarcar todos os lugares', padrao: 'Ctrl+Shift+D' },
  { id: 'abrirPastas', nome: 'Abrir todas as pastas', padrao: 'Ctrl+Shift+E' },
  { id: 'fecharPastas', nome: 'Fechar todas as pastas', padrao: 'Ctrl+Shift+R' },
  { id: 'documentacao', nome: 'Documentação', padrao: 'F1' },
] as const;

export type IdAtalho = (typeof ATALHOS)[number]['id'];
/** Só o que difere do padrão é guardado. */
export type Personalizados = Partial<Record<IdAtalho, string>>;

export const nomeDoAtalho = (id: IdAtalho) => ATALHOS.find((a) => a.id === id)!.nome;
export const padraoDe = (id: IdAtalho): string => ATALHOS.find((a) => a.id === id)!.padrao;
/** O atalho em vigor. */
export const atalhoDe = (p: Personalizados, id: IdAtalho) => p[id] ?? padraoDe(id);
export const acaoDe = (p: Personalizados, combinacao: string) => ATALHOS.find((a) => atalhoDe(p, a.id) === combinacao)?.id;

/** Salvar vale até com o cursor em um campo ou com um diálogo aberto, desde que o atalho não seja algo que se digita. */
export const valeSempre = (id: IdAtalho, combinacao: string) => id === 'salvar' && /(Ctrl|Alt)\+/.test(combinacao);

/** A Documentação abre com o cursor em um campo, se o atalho não for algo que se digita; com diálogo aberto, não. */
export const valeNoCampo = (id: IdAtalho, combinacao: string) => valeSempre(id, combinacao) || (id === 'documentacao' && /(Ctrl|Alt)\+|(^|\+)F\d+$/.test(combinacao));

export interface Tecla { key: string; code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
const NOMES: Record<string, string> = {
  '+': 'Mais', '=': 'Mais', '-': 'Menos', _: 'Menos', ',': 'Vírgula', '.': 'Ponto', '/': 'Barra', ' ': 'Espaço', Escape: 'Esc',
};

/** Transforma a tecla apertada em texto, como "Ctrl+Shift+A". `null` quando só há Ctrl, Alt ou Shift. */
export function combinacaoDe(e: Tecla): string | null {
  if (['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)) return null;
  const digito = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
  // Com Shift, o número vira símbolo; no teclado numérico sem NumLock, vira seta: aí vale a tecla.
  let tecla = digito && (e.code.startsWith('Digit') || /^\d$/.test(e.key)) ? digito[1] : NOMES[e.key] ?? e.key;
  if (/^[a-z]$/i.test(tecla)) tecla = tecla.toUpperCase();
  // "+" e "_" já pedem Shift em muitos teclados.
  const shift = e.shiftKey && e.key !== '+' && e.key !== '_';
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${shift ? 'Shift+' : ''}${tecla}`;
}

const FORMA = /^(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F[1-9]|F1[0-2]|Mais|Menos|Vírgula|Ponto|Barra)$/;
const DO_SISTEMA = /(^|\+)(Tab|Esc|Enter|Backspace|Delete|Insert|Espaço|Home|End|PageUp|PageDown|Arrow\w+|ContextMenu)$/;
const RESERVADAS = new Set(['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Shift+Z', 'Ctrl+Shift+V', 'Alt+F4', 'Shift+F10']);

/** Por que a combinação não pode virar atalho; `null` se pode. */
export function motivoRecusa(c: string): string | null {
  if (DO_SISTEMA.test(c) || RESERVADAS.has(c)) return `${c} é usada pelo sistema ou pelos campos de texto. Escolha outra combinação.`;
  if (c.startsWith('Ctrl+Alt+')) return 'Ctrl+Alt é o mesmo que AltGr, usado para digitar símbolos. Escolha outra combinação.';
  if (!FORMA.test(c)) return 'Essa tecla não serve para atalho. Use letra, número ou F1 a F12, com ou sem Ctrl, Alt e Shift.';
  return null;
}

/** Troca um atalho. Recusa combinação reservada ou já usada por outra ação. */
export function trocarAtalho(p: Personalizados, id: IdAtalho, combinacao: string): { atalhos: Personalizados } | { erro: string } {
  const recusa = motivoRecusa(combinacao);
  if (recusa) return { erro: recusa };
  const outro = acaoDe(p, combinacao);
  if (outro && outro !== id) return { erro: `${combinacao} já é usada em “${nomeDoAtalho(outro)}”. Troque primeiro aquele atalho ou escolha outra combinação.` };
  const atalhos = { ...p };
  if (combinacao === padraoDe(id)) delete atalhos[id]; else atalhos[id] = combinacao;
  return { atalhos };
}

/** Aproveita do arquivo só o que for válido e sem repetição; o resto volta ao padrão. */
export function lerAtalhos(dados: unknown): Personalizados {
  const d = (dados && typeof dados === 'object' ? dados : {}) as Record<string, unknown>;
  const p: Personalizados = {};
  for (const { id, padrao } of ATALHOS) {
    const c = d[id];
    if (typeof c === 'string' && c !== padrao && !motivoRecusa(c)) p[id] = c;
  }
  // Devolver um ao padrão pode criar outra repetição: repete até não sobrar nenhuma.
  for (;;) {
    const usos = new Map<string, IdAtalho[]>();
    for (const { id } of ATALHOS) usos.set(atalhoDe(p, id), [...(usos.get(atalhoDe(p, id)) ?? []), id]);
    const repetidos = [...usos.values()].filter((ids) => ids.length > 1).flat().filter((id) => id in p);
    if (!repetidos.length) return p;
    delete p[repetidos.at(-1)!];
  }
}
