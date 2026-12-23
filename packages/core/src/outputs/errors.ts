import type { CalcDocument, Formula } from '../engine.ts';

export interface ErrorOptions {
  /**
   * What to do with formulas that failed. `skip` (default) leaves them out, `note` also adds a line at the end
   * that says so, and `show` prints the error message in place.
   */
  errors?: 'skip' | 'note' | 'show';
}

// Mistyped lines such as €12,50 or "20% of people" may just be text, so they are never left out.
export const isMistyped = ({ kind, start, outerStart, result }: Formula): boolean =>
  !result.ok && ((kind === 'line' && ['syntax', 'unknown-name', 'unknown-unit', 'unknown-function'].includes(result.error.code)) || (kind === 'cell' && outerStart === start));

export function errorNote(document: CalcDocument): string | null {
  const lines = document.formulas.filter(f => !f.result.ok && !isMistyped(f)).map(f => f.line + 1);
  for (const start of document.extensionLines) {
    const drawing = document.drawExtension(start), end = document.blocks.find(b => b.start === start)!.end;
    if (!drawing.ok && !lines.some(line => line > start && line <= end)) lines.push(start + 1);
  }
  if (!lines.length) return null;
  const unique = [...new Set(lines)].sort((a, b) => a - b);
  return `⚠ ${lines.length} formula${lines.length > 1 ? 's' : ''} left out because of errors (line${unique.length > 1 ? 's' : ''} ${unique.join(', ')} of the original)`;
}
