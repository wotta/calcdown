import type { CalcDocument, Formula } from '../engine.ts';

export interface MarkdownOptions {
  /** `skip` (default) leaves out formulas that failed. `show` prints the error message instead. */
  errors?: 'skip' | 'show';
}

const escapeText = (s: string) => s.replace(/[\\`*_[\]<>]/g, '\\$&');

function resultOf({ result }: Formula, inTable: boolean): string {
  if (!result.ok) return `⚠ ${result.error.message}`;
  const text = result.value.type === 'text' ? escapeText(result.text) : result.text;
  return inTable ? text.replaceAll('|', '\\|') : text;
}

/** The line with results filled in, or null when the whole line is left out. */
function renderLine(line: string, formulas: readonly Formula[], skipErrors: boolean): string | null {
  let out = '', at = 0;
  for (const formula of formulas) {
    const { kind, start, end, literal, result } = formula, failed = !result.ok;
    // A mistyped amount such as €12,50 is text the user wrote, so it stays.
    const isMistyped = failed && ((kind === 'line' && result.error.code === 'syntax') || (kind === 'cell' && line[start - 1] !== '='));
    if (kind !== 'inline' && ((literal && !failed) || (isMistyped && skipErrors))) continue;
    if (failed && skipErrors && (kind === 'line' || kind === 'definition')) return null;

    const shown = !failed || !skipErrors ? resultOf(formula, line.includes('|')) : kind === 'inline' ? '…' : '';
    if (kind === 'inline') out += line.slice(at, start - 2) + shown;
    else if (kind === 'cell') out += line.slice(at, line[start - 1] === '=' ? start - 1 : start) + shown;
    else if (kind === 'definition') out += `${line.slice(at, start)} ${shown}`;
    else out += /:\s*$/.test(line.slice(0, start)) ? line.slice(at, start) + shown : `${line.slice(at, end)} = ${shown}`;
    at = kind === 'inline' ? end + 2 : kind === 'line' ? line.length : end;
  }
  return out + line.slice(at);
}

/** The document as Markdown, with formulas replaced by their results. */
export function markdown(document: CalcDocument, { errors = 'skip' }: MarkdownOptions = {}): string {
  const lines = document.lines.map((line, i) => renderLine(line, document.formulasOnLine(i), errors === 'skip'));
  for (const block of document.blocks) {
    if (block.type === 'calculation') {
      const kept = [];
      for (let i = block.start; i < block.end; i++) if (lines[i] !== null) kept.push(i);
      // Two spaces at the end keep calculations on separate lines instead of joining them into one paragraph.
      for (const i of kept.slice(0, -1)) lines[i] = `${lines[i]!.trimEnd()}  `;
    }
    if (block.type === 'table' && block.named) lines[block.start] = `**${escapeText(block.name)}**\n`;
  }
  const out: string[] = [];
  let skipped = false;
  for (const line of lines) {
    if (line === null) skipped = true;
    else if (!skipped || line.trim() || out.at(-1)?.trim()) {
      out.push(line);
      skipped = false;
    }
  }
  return out.join('\n');
}
