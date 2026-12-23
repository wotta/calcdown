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

// A mistyped amount such as €12,50 is text the user wrote, so it is never left out.
const isMistyped = ({ kind, start, result }: Formula, line: string) =>
  !result.ok && ((kind === 'line' && result.error.code === 'syntax') || (kind === 'cell' && line[start - 1] !== '='));

/** The line with results filled in, or null when the whole line is left out. */
function renderLine(line: string, formulas: readonly Formula[], skipErrors: boolean): string | null {
  let out = '', at = 0;
  for (const formula of formulas) {
    const { kind, start, end, literal, result } = formula, failed = !result.ok;
    if (kind !== 'inline' && ((literal && !failed) || (isMistyped(formula, line) && skipErrors))) continue;
    if (failed && skipErrors && (kind === 'line' || kind === 'definition')) return null;

    const shown = !failed || !skipErrors ? resultOf(formula, line.includes('|')) : kind === 'inline' ? '…' : '';
    if (kind === 'inline') out += line.slice(at, start - 2) + shown;
    else if (kind === 'cell') out += line.slice(at, line[start - 1] === '=' ? start - 1 : start) + shown;
    else if (kind === 'definition') out += `${line.slice(at, start)} ${shown}`;
    else out += !failed && /:\s*$/.test(line.slice(0, start)) ? line.slice(at, start) + shown : `${line.slice(at, end)} = ${shown}`;
    at = kind === 'inline' ? end + 2 : kind === 'line' ? line.length : end;
  }
  return out + line.slice(at);
}

function errorNote(document: CalcDocument): string {
  const failed = document.formulas.filter(f => !f.result.ok && !isMistyped(f, document.lines[f.line]!));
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
