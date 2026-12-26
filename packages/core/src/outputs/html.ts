import type { BlockData, CalcDocument, Formula } from '../engine.ts';
import { errorNote, isMistyped } from './errors.ts';
import type { ErrorOptions } from './errors.ts';

export interface HtmlOptions extends ErrorOptions {
  /** A complete page with styling that also prints well, instead of only the content. */
  page?: boolean;
  /** Title of the page. Defaults to the first heading. */
  title?: string;
  /** Width of charts and other drawn blocks, in pixels. */
  width?: number;
}

const escape = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const tag = (name: string, content: string, attributes = '') => `<${name}${attributes}>${content}</${name}>`;

function resultHtml({ result, subtracted }: Formula): string {
  return result.ok ? tag('span', escape((subtracted ? '-' : '') + result.text), ' class="calcdown-result"') : tag('span', escape(`⚠ ${result.error.message}`), ' class="calcdown-error"');
}

/** Bold, italic, code and links. Everything else is escaped, so a document cannot add its own HTML. */
function inline(document: CalcDocument, line: number, from: number, to: number, skipErrors: boolean): string {
  const source = document.lines[line]!, kept: string[] = [];
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;
  const clean = (s: string) => s.replaceAll('\u0000', '');
  let text = '', at = from;
  for (const formula of document.formulasOnLine(line)) {
    if (formula.kind !== 'inline' || formula.outerStart < from || formula.outerEnd > to) continue;
    text += clean(source.slice(at, formula.outerStart)) + keep(formula.result.ok || !skipErrors ? resultHtml(formula) : '…');
    at = formula.outerEnd;
  }
  text += clean(source.slice(at, to));
  text = escape(text.replace(/`([^`]+)`/g, (_, code: string) => keep(tag('code', escape(code)))))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, label: string, url: string) => (/^(https?:|mailto:|&#35;|#)/i.test(url) ? `${keep(`<a href="${url}" rel="noopener noreferrer">`)}${label}</a>` : all))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>');
  return text.replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[+i]!);
}

export function html(document: CalcDocument, { errors = 'skip', page = false, title, width = 640 }: HtmlOptions = {}): string {
  const skipErrors = errors !== 'show', { lines } = document;
  const wholeLine = (line: number) => document.formulasOnLine(line).find(f => f.kind === 'line' || f.kind === 'definition');
  const isLeftOut = (f: Formula | undefined) => !!f && !f.result.ok && skipErrors && !isMistyped(f);
  /** A line that may be a calculation itself: `10% on price` becomes `10% on price = €13.75`. */
  const lineHtml = (line: number, from: number) => {
    const formula = wholeLine(line), text = inline(document, line, from, document.commentStart(line) ?? lines[line]!.length, skipErrors);
    if (!formula || formula.kind !== 'line' || (formula.literal && formula.result.ok) || (isMistyped(formula) && skipErrors)) return text;
    return formula.result.ok && /:\s*$/.test(lines[line]!.slice(0, formula.start))
      ? `${inline(document, line, from, formula.start, skipErrors)}${resultHtml(formula)}`
      : `${escape(lines[line]!.slice(from, formula.end))} = ${resultHtml(formula)}`;
  };
  const range = ({ start, end }: { start: number; end: number }) => Array.from({ length: end - start }, (_, i) => start + i).filter(line => document.commentStart(line) !== 0);

  function calculation(block: BlockData): string {
    const rows = range(block).flatMap(line => {
      const formula = wholeLine(line)!;
      if (isLeftOut(formula)) return [];
      const label = lines[line]!.slice(0, formula.start).trim().replace(/\s*[:=]$/, '');
      const isInput = (formula.literal && formula.result.ok) || (isMistyped(formula) && skipErrors);
      return tag('tr', tag('th', escape(label || (isInput ? '' : formula.source)), ' scope="row"') + tag('td', isInput ? escape((formula.subtracted ? '-' : '') + formula.source) : resultHtml(formula)));
    });
    return rows.length ? tag('table', tag('tbody', rows.join('')), ' class="calcdown-calculation"') : '';
  }

  function table(block: BlockData & { type: 'table' }): string {
    const [header = [], ...body] = block.rows;
    const cells = (row: typeof header, name: string) => header.map((_, i) => {
      const cell = row[i], formula = cell && cell.formula !== null ? document.formulas[cell.formula]! : undefined;
      const isNumber = formula?.result.ok && !['text', 'boolean', 'list', 'empty'].includes(formula.result.value.type);
      const align = block.alignments[i] ?? (isNumber ? 'right' : null);
      const isFormula = formula && formula.outerStart !== formula.start;
      const content = !cell ? '' : isFormula ? (formula.result.ok || !skipErrors ? resultHtml(formula) : '') : inline(document, cell.line, cell.start, cell.end, skipErrors);
      return tag(name, content, align ? ` style="text-align:${align}"` : '');
    }).join('');
    return tag('table', (block.named ? tag('caption', escape(block.name)) : '') + tag('thead', tag('tr', cells(header, 'th'))) + tag('tbody', body.map(row => tag('tr', cells(row, 'td'))).join('')), ' class="calcdown-table"');
  }

  function list(block: BlockData): string {
    const items = range(block).filter(line => !isLeftOut(wholeLine(line))).map(line => {
      const [marker = '', indent = '', sign = ''] = /^(\s*)([-*+]|\d+[.)])\s+/.exec(lines[line]!) ?? [];
      const box = /^\[( |x)\]\s/i.exec(lines[line]!.slice(marker.length));
      return { depth: indent.replaceAll('\t', '  ').length, ordered: /\d/.test(sign), start: parseInt(sign, 10), content: (box ? (box[1] === ' ' ? '☐ ' : '☑ ') : '') + lineHtml(line, marker.length + (box ? box[0].length : 0)) };
    });
    function build(from: number, to: number): string {
      const first = items[from]!;
      let out = '';
      for (let i = from; i < to;) {
        let end = i + 1;
        while (end < to && items[end]!.depth > first.depth) end++;
        out += tag('li', items[i]!.content + (end > i + 1 ? build(i + 1, end) : ''));
        i = end;
      }
      return tag(first.ordered ? 'ol' : 'ul', out, first.ordered && first.start !== 1 ? ` start="${first.start}"` : '');
    }
    return items.length ? build(0, items.length) : '';
  }

  const content = document.blocks.map(block => {
    switch (block.type) {
      case 'heading': return tag(`h${block.level}`, inline(document, block.start, block.level + 1, lines[block.start]!.length, skipErrors));
      case 'paragraph': return tag('p', range(block).map(line => lineHtml(line, 0)).join('<br>'));
      case 'quote': return tag('blockquote', range(block).filter(line => !isLeftOut(wholeLine(line))).map(line => lineHtml(line, /^>\s?/.exec(lines[line]!)![0].length)).join('<br>'));
      case 'rule': return '<hr>';
      case 'comment': return '';
      case 'code': return tag('pre', tag('code', escape(lines.slice(block.start + 1, lines[block.end - 1]!.startsWith('```') && block.end > block.start + 1 ? block.end - 1 : block.end).join('\n'))));
      case 'calculation': return calculation(block);
      case 'table': return table(block);
      case 'list': return list(block);
      case 'extension': {
        const drawing = document.drawExtension(block.start, width);
        return drawing.ok ? tag('figure', drawing.html) : skipErrors ? '' : tag('p', tag('span', escape(`⚠ ${drawing.error.message}`), ' class="calcdown-error"'));
      }
    }
  }).filter(Boolean);
  const note = errors === 'note' && errorNote(document);
  if (note) content.push(tag('p', escape(note), ' class="calcdown-note"'));

  const body = content.join('\n');
  if (!page) return body;
  const heading = document.blocks.find(b => b.type === 'heading');
  const name = title ?? (heading ? inline(document, heading.start, /^#+\s+/.exec(lines[heading.start]!)![0].length, lines[heading.start]!.length, true).replace(/<[^>]*>/g, '') : 'Calcdown');
  return `<!DOCTYPE html>
<html lang="${escape(document.locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title === undefined ? name : escape(name)}</title>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

const STYLE = `
:root { color-scheme: light; }
body { max-width: 720px; margin: 40px auto; padding: 0 20px; font: 400 17px/1.55 "Source Sans 3", Calibri, system-ui, sans-serif; color: #403c3e; background: #fff; }
h1, h2, h3, h4, h5, h6 { line-height: 1.2; margin: 1.4em 0 .5em; font-weight: 800; }
h1 { margin-top: 0; font-size: 34px; font-weight: 900; }
h2 { font-size: 24px; }
h3, h4, h5, h6 { font-size: 19px; }
a, .calcdown-error { color: #E11486; }
table { border-collapse: collapse; margin: 1em 0; font-variant-numeric: tabular-nums; }
caption { text-align: left; font-weight: 700; padding-bottom: 4px; }
th, td { padding: 6px 14px; border-bottom: 1px solid #e6e0e3; text-align: left; vertical-align: top; }
thead th { background: #E0F5FF; }
.calcdown-calculation { background: #FAF1F7; }
.calcdown-calculation th { font-weight: 400; }
.calcdown-calculation td { text-align: right; }
.calcdown-result { font-weight: 700; }
blockquote, pre, .calcdown-note { margin: 1em 0; padding: 10px 16px; border-radius: 8px; }
blockquote { background: #DFFFF3; }
pre, code { font: inherit; background: #F7F0FF; border-radius: 4px; }
pre { white-space: pre-wrap; }
code { padding: 1px 5px; }
.calcdown-note { background: #F9EFE3; }
figure { margin: 1.2em 0; }
figure svg { max-width: 100%; height: auto; }
@media screen {
  .calcdown-mermaid { overflow-x: auto; }
  .calcdown-mermaid svg { min-width: var(--calcdown-min-width, 0); }
}
hr { border: 0; border-top: 1px solid #e6e0e3; margin: 1.6em 0; }
@media screen and (max-width: 600px) {
  body { margin: 24px auto; padding: 0 16px; overflow-wrap: break-word; }
  h1 { font-size: 28px; }
  th, td { padding: 6px 8px; }
  /* The shadow at a side shows that there is more. The white that hides it moves along with the table. */
  .calcdown-table { display: block; overflow-x: auto; font-size: 15px;
    background: linear-gradient(90deg, #fff 30%, #fff0) 0 0 / 40px 100% local no-repeat, linear-gradient(270deg, #fff 30%, #fff0) 100% 0 / 40px 100% local no-repeat,
      linear-gradient(90deg, #403c3e40, #403c3e00) 0 0 / 14px 100% scroll no-repeat, linear-gradient(270deg, #403c3e40, #403c3e00) 100% 0 / 14px 100% scroll no-repeat; }
  .calcdown-table caption { font-size: 17px; }
  .calcdown-table td[style$="right"] { white-space: nowrap; }
}
@media print {
  @page { margin: 18mm; }
  body { max-width: none; margin: 0; padding: 0; font-size: 11pt; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; }
  table, tr, figure, blockquote { break-inside: avoid; }
  thead { display: table-header-group; }
}
`;
