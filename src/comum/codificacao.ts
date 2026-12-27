// Textos de arquivos antigos: o TextDecoder não conhece as páginas de código do DOS.
// Parte alta (128 a 255) da página 850, comum em DBF brasileiro antigo.
const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';

export type Decodificador = (b: Uint8Array) => string;

export const automatico: Decodificador = (b) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
};
const cp850: Decodificador = (b) => { let s = ''; for (const c of b) s += c < 128 ? String.fromCharCode(c) : CP850[c - 128]; return s; };

/** Aceita os nomes usados nos .cpg, no cabeçalho do DBF e no Charset do MIF. Sem nome conhecido, tenta UTF-8 e depois Windows-1252. */
export function decodificadorDe(nome: string): Decodificador {
  const n = nome.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^(CP|OEM|IBM|DOS|CODEPAGE)?(850|437)$/.test(n)) return cp850; // 437 e 850 coincidem nas letras mais usadas
  const rotulo = /^(UTF8|65001)$/.test(n) ? 'utf-8'
    : /^((ISO)?88591|LATIN1|(WINDOWS|ANSI|CP)?1252|ANSI)$/.test(n) ? 'windows-1252'
      : /^(WINDOWS|ANSI|CP)?125[0-8]$/.test(n) ? `windows-${n.slice(-4)}`
        : /^(ISO)?8859\d{1,2}$/.test(n) ? `iso-8859-${n.replace(/^(ISO)?8859/, '')}` : '';
  if (!rotulo) return automatico;
  try { const d = new TextDecoder(rotulo); return (b) => d.decode(b); } catch { return automatico; }
}
