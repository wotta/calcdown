import type { CalcDocument } from '../engine.ts';

export interface CsvOptions {
  /** The table to export. Defaults to the first one. */
  table?: string;
  /** `value` (default) writes plain numbers to calculate with. `text` writes them as shown, such as `€1,200.00`. */
  numbers?: 'value' | 'text';
  /** Defaults to `;` where a comma is the decimal sign, and `,` elsewhere. This is what Excel expects. */
  separator?: string;
  /** Starts the file with a mark that Excel needs to read characters such as € and é. */
  bom?: boolean;
}

/** One table as CSV. Formulas that failed become empty cells. */
export function csv(document: CalcDocument, { table: name, numbers = 'value', separator, bom = false }: CsvOptions = {}): string {
  const table = document.blocks.find(b => b.type === 'table' && (name === undefined || b.name.toLowerCase() === name.toLowerCase()));
  if (!table || table.type !== 'table') throw new RangeError(name === undefined ? 'This document has no table' : `This document has no table called "${name}"`);
  const decimalComma = new Intl.NumberFormat(document.locale, { numberingSystem: 'latn' }).format(1.5).includes(','), between = separator ?? (decimalComma ? ';' : ',');

  const quote = (s: string) => (s.includes(between) || /["\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
  // Spreadsheets run text that starts like a formula. The apostrophe makes them show it as text.
  const safeText = (s: string) => quote(/^[=+\-@\t]/.test(s) ? `'${s}` : s);
  const [header = []] = table.rows;
  const rows = table.rows.map(row => header.map((_, i) => {
    const cell = row[i], formula = cell && cell.formula !== null ? document.formulas[cell.formula]! : undefined;
    if (!cell) return '';
    if (!formula) {
      const inline = document.formulasOnLine(cell.line).filter(f => f.kind === 'inline' && f.outerStart >= cell.start && f.outerEnd <= cell.end);
      let text = '', at = cell.start;
      for (const f of inline) {
        text += document.lines[cell.line]!.slice(at, f.outerStart) + (f.result.ok ? f.result.text : '…');
        at = f.outerEnd;
      }
      return safeText(text + document.lines[cell.line]!.slice(at, cell.end));
    }
    if (!formula.result.ok) return formula.outerStart === formula.start ? safeText(cell.text) : '';
    const { value, text } = formula.result;
    if (value.type === 'date') return quote(numbers === 'text' ? text : value.value.replace('T', ' '));
    if (value.type === 'text' || value.type === 'list' || value.type === 'boolean' || value.type === 'empty') return safeText(text);
    if (numbers === 'text') return quote(text);
    return quote(decimalComma ? value.value.replace('.', ',') : value.value) + (value.type === 'percent' ? '%' : '');
  }).join(between));
  return `${bom ? '\ufeff' : ''}${rows.join('\r\n')}\r\n`;
}
