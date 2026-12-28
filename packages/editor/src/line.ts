import type { CalcDocument, Token } from '@calcdown/core';

export const escape = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const span = (name: string, content: string) => `<span class="calcdown-${name}">${content}</span>`;

/** A line with its colors and results. Also works without a browser, so a page can already have its first text. */
export function lineHtml(document: CalcDocument, line: number): string {
  const text = document.lines[line]!, comment = document.commentStart(line);
  if (comment === 0) return span('comment', escape(text));
  let html = '', at = 0;
  for (const { start, end, kind } of document.tokens(line)) {
    html += escape(text.slice(at, start)) + (kind === 'operator' ? escape(text.slice(start, end)) : span(kind satisfies Token['kind'], escape(text.slice(start, end))));
    at = end;
  }
  const commentAt = comment ?? text.length;
  html += escape(text.slice(at, commentAt)) + (commentAt < text.length ? span('comment', escape(text.slice(commentAt))) : '');
  if (/^#{1,6}\s/.test(text)) html = span('heading', html);

  const results = document.formulasOnLine(line).map(({ kind, literal, source, result, skipped }) => {
    if (!result.ok) return span('error', escape(`⚠ ${result.error.message}`));
    const warning = skipped.length ? span('warning', escape(`⚠ ${skipped.length > 1 ? 'Lines' : 'Line'} ${skipped.map(n => n + 1).join(', ')} not counted`)) : '';
    return (literal || kind === 'block' || result.text === source ? '' : span('result', escape(result.text))) + warning;
  }).join('');
  return html + (results && span('results', results));
}
