import type { CalcDocument, Formula } from '../engine.ts';
import { errorNote, isMistyped } from './errors.ts';
import type { ErrorOptions } from './errors.ts';

export type MarkdownOptions = ErrorOptions;

const escapeText = (s: string) => s.replace(/[\\`*_[\]<>]/g, '\\$&');

function resultOf({ result }: Formula, inTable: boolean): string {
  if (!result.ok) return `⚠ ${result.error.message}`;
  const text = result.value.type === 'text' ? escapeText(result.text) : result.text;
  return inTable ? text.replaceAll('|', '\\|') : text;
}

/** The line with results filled in, or null when the whole line is left out. */
function renderLine(line: string, formulas: readonly Formula[], skipErrors: boolean): string | null {
  let out = '', at = 0;
  // Without the formulas, the + or - at the end of a line goes to the amount that it belongs to.
  const whole = formulas.find(f => (f.kind === 'line' || f.kind === 'definition') && f.result.ok);
  if (whole && /^\s*[-+−–]\s*$/.test(line.slice(whole.outerEnd))) line = line.slice(0, whole.outerEnd);
  const minus = whole?.subtracted ? '-' : '';
  if (whole && minus && whole.literal) return `${line.slice(0, whole.start).trimEnd()} ${minus}${whole.source}`;
  for (const formula of formulas) {
    const { kind, start, end, outerStart, outerEnd, literal, result } = formula, failed = !result.ok;
    if (kind !== 'inline' && ((literal && !failed) || (isMistyped(formula) && skipErrors))) continue;
    if (failed && skipErrors && (kind === 'line' || kind === 'definition')) return null;

    const shown = !failed || !skipErrors ? (formula === whole ? minus : '') + resultOf(formula, line.includes('|')) : kind === 'inline' ? '…' : '';
    if (kind === 'definition') out += `${line.slice(at, start).trimEnd()} ${shown}`;
    else if (kind === 'line') out += !failed && /:\s*$/.test(line.slice(0, start)) ? line.slice(at, start) + shown : `${line.slice(at, end)} = ${shown}`;
    else out += line.slice(at, outerStart) + shown;
    at = kind === 'line' ? line.length : outerEnd;
  }
  return out + line.slice(at);
}

/** The document as Markdown, with formulas replaced by their results. */
export function markdown(document: CalcDocument, { errors = 'skip' }: MarkdownOptions = {}): string {
  const lines = document.lines.map((line, i) => {
    const comment = document.commentStart(i);
    return comment === 0 ? null : renderLine(comment === null ? line : line.slice(0, comment).trimEnd(), document.formulasOnLine(i), errors !== 'show');
  });
  for (const block of document.blocks) {
    if (block.type === 'calculation') {
      const kept = [];
      for (let i = block.start; i < block.end; i++) if (lines[i] !== null) kept.push(i);
      // Two spaces at the end keep calculations on separate lines instead of joining them into one paragraph.
      for (const i of kept.slice(0, -1)) lines[i] = `${lines[i]!.trimEnd()}  `;
    }
    if (block.type === 'extension') {
      const drawing = document.drawExtension(block.start);
      lines.fill(null, block.start, block.end);
      if (drawing.ok) lines[block.start] = drawing.markdown ?? null;
      else if (errors === 'show') lines[block.start] = `⚠ ${drawing.error.message}`;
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
  const note = errors === 'note' && errorNote(document);
  return note ? `${text.trimEnd()}\n\n> ${note}` : text;
}
