import type { CalcDocument, Formula } from '../engine.ts';

export interface MarkdownOptions {
  /**
   * What to do with formulas that failed. `skip` (default) leaves them out, `note` also adds a line at the end
   * that says so, and `show` prints the error message in place.
   */
  errors?: 'skip' | 'note' | 'show';
}

const escapeText = (s: string) => s.replace(/[\\`*_[\]<>]/g, '\\$&');

function resultOf({ result }: Formula, inTable: boolean): string {
  if (!result.ok) return `⚠ ${result.error.message}`;
  const text = result.value.type === 'text' ? escapeText(result.text) : result.text;
  return inTable ? text.replaceAll('|', '\\|') : text;
}

// Mistyped lines such as €12,50 or "20% of people" may just be text, so they are never left out.
const isMistyped = ({ kind, start, outerStart, result }: Formula) =>
  !result.ok && ((kind === 'line' && ['syntax', 'unknown-name', 'unknown-unit', 'unknown-function'].includes(result.error.code)) || (kind === 'cell' && outerStart === start));

/** The line with results filled in, or null when the whole line is left out. */
function renderLine(line: string, formulas: readonly Formula[], skipErrors: boolean): string | null {
  let out = '', at = 0;
  for (const formula of formulas) {
    const { kind, start, end, outerStart, outerEnd, literal, result } = formula, failed = !result.ok;
    if (kind !== 'inline' && ((literal && !failed) || (isMistyped(formula) && skipErrors))) continue;
    if (failed && skipErrors && (kind === 'line' || kind === 'definition')) return null;

    const shown = !failed || !skipErrors ? resultOf(formula, line.includes('|')) : kind === 'inline' ? '…' : '';
    if (kind === 'definition') out += `${line.slice(at, start)} ${shown}`;
    else if (kind === 'line') out += !failed && /:\s*$/.test(line.slice(0, start)) ? line.slice(at, start) + shown : `${line.slice(at, end)} = ${shown}`;
    else out += line.slice(at, outerStart) + shown;
    at = kind === 'line' ? line.length : outerEnd;
  }
  return out + line.slice(at);
}

function errorNote(document: CalcDocument): string {
  const failed = document.formulas.filter(f => !f.result.ok && !isMistyped(f));
  if (!failed.length) return '';
  const lines = [...new Set(failed.map(f => f.line + 1))].sort((a, b) => a - b);
  return `\n\n> ⚠ ${failed.length} formula${failed.length > 1 ? 's' : ''} left out because of errors (line${lines.length > 1 ? 's' : ''} ${lines.join(', ')} of the original)`;
}

/** The document as Markdown, with formulas replaced by their results. */
export function markdown(document: CalcDocument, { errors = 'skip' }: MarkdownOptions = {}): string {
  const lines = document.lines.map((line, i) => renderLine(line, document.formulasOnLine(i), errors !== 'show'));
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
  const text = out.join('\n');
  return errors === 'note' ? text.trimEnd() + errorNote(document) : text;
}
