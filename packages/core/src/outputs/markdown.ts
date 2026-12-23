import type { CalcDocument, Formula } from '../engine.ts';

const escapeText = (s: string) => s.replace(/[\\`*_[\]<>]/g, '\\$&');

function resultOf({ result }: Formula): string {
  if (!result.ok) return `⚠ ${result.error.message}`;
  return result.value.type === 'text' ? escapeText(result.text) : result.text;
}

/** The document as Markdown, with formulas replaced by their results. */
export function markdown(document: CalcDocument): string {
  const lines = document.lines.map((line, i) => {
    let out = '', at = 0;
    for (const formula of document.formulasOnLine(i)) {
      const { kind, start, end, literal } = formula;
      if (literal && formula.result.ok && kind !== 'inline') continue;
      const result = resultOf(formula);
      if (kind === 'inline') out += line.slice(at, start - 2) + result.replaceAll('|', '\\|');
      else if (kind === 'cell') out += line.slice(at, line[start - 1] === '=' ? start - 1 : start) + result.replaceAll('|', '\\|');
      else if (kind === 'definition') out += `${line.slice(at, start)} ${result}`;
      else out += /:\s*$/.test(line.slice(0, start)) ? line.slice(at, start) + result : `${line.slice(at, end)} = ${result}`;
      at = kind === 'inline' ? end + 2 : kind === 'cell' || kind === 'definition' ? end : line.length;
    }
    return out + line.slice(at);
  });
  for (const block of document.blocks) {
    // Two spaces at the end keep calculations on separate lines instead of joining them into one paragraph.
    if (block.type === 'calculation') for (let i = block.start; i < block.end - 1; i++) lines[i] = `${lines[i]!.trimEnd()}  `;
    if (block.type === 'table' && block.named) lines[block.start] = `**${escapeText(block.name)}**\n`;
  }
  return lines.join('\n');
}
