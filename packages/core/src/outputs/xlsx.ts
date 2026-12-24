import type { CalcDocument, Formula } from '../engine.ts';
import type { ResultValue } from '../values.ts';
import { columnLetters as column, createTranslator } from './excel-formula.ts';
import type { Position, TableBlock } from './excel-formula.ts';
import { zip } from './zip.ts';

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const xml = (s: string) => s.replace(CONTROL, '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

function numberFormat(value: ResultValue): string {
  switch (value.type) {
    case 'money': return `[$${{ EUR: '€', USD: '$', GBP: '£' }[value.currency] ?? value.currency}] #,##0.00`;
    // Excel always prints the point of a format such as 0.##, so 10% would become 10.%
    case 'percent': return Math.round(Number(value.value) * 100) % 100 ? '0.00%' : '0%';
    case 'quantity': return `General "${value.unit.replaceAll('"', '')}"`;
    case 'date': return value.value.includes('T') ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
    default: return 'General';
  }
}

/** An Excel file with one sheet for the calculations and one per table. Formulas keep working in Excel where it calculates the same. */
export function xlsx(document: CalcDocument): Uint8Array {
  const formats = ['General'], sheets: { name: string; rows: string[] }[] = [];
  const styleOf = (format: string) => (formats.includes(format) ? formats.indexOf(format) : formats.push(format) - 1);
  const sheetName = (wanted: string) => {
    const base = wanted.replace(/[[\]:*?/\\']/g, '_').slice(0, 28);
    let name = base;
    for (let i = 2; sheets.some(s => s.name.toLowerCase() === name.toLowerCase()); i++) name = `${base}_${i}`;
    return name;
  };

  const calculations = document.formulas.filter(f => f.kind === 'definition' || f.kind === 'line' || (f.kind === 'inline' && f.name)), tables = document.blocks.filter((b): b is TableBlock => b.type === 'table');
  const variables = new Map<string, Formula>(), tableSheets = new Map<string, string>();
  const positions = new Map<Formula, Position>();

  if (calculations.length) sheets.push({ name: 'Calculations', rows: [] });
  calculations.forEach((formula, i) => {
    const position = { sheet: 'Calculations', cell: `B${i + 2}` };
    positions.set(formula, position);
    if (formula.name && !variables.has(formula.name)) variables.set(formula.name, formula);
  });
  for (const table of tables) {
    const name = sheetName(table.name);
    sheets.push({ name, rows: [] });
    tableSheets.set(table.name.toLowerCase(), name);
    table.rows.forEach((row, r) => row.forEach(({ formula }, c) => {
      if (formula !== null) positions.set(document.formulas[formula]!, { sheet: name, cell: `${column(c)}${r + 1}` });
    }));
  }

  const formulasById = document.formulas;
  const translate = createTranslator(document, { positions, variables, tables, tableSheets });

  function cell(reference: string, value: ResultValue | string, formula: string | null = null, bold = false): string {
    const f = formula ? `<f>${xml(formula)}</f>` : '';
    const inlineText = (s: string) => `<c r="${reference}" t="inlineStr"${bold ? ' s="BOLD"' : ''}><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
    if (typeof value === 'string') return value ? inlineText(value) : '';
    switch (value.type) {
      case 'empty': return '';
      case 'text': return inlineText(value.value);
      case 'list': return inlineText(JSON.stringify(value.value.map(v => ('value' in v ? v.value : null))));
      case 'boolean': return `<c r="${reference}" t="b">${f}<v>${value.value ? 1 : 0}</v></c>`;
      case 'date': return `<c r="${reference}" s="${styleOf(numberFormat(value))}">${f}<v>${Date.parse(value.value.includes('T') ? `${value.value}Z` : value.value) / 864e5 + 25569}</v></c>`;
      default: return `<c r="${reference}" s="${styleOf(numberFormat(value))}">${f}<v>${Number(value.value) / (value.type === 'percent' ? 100 : 1)}</v></c>`;
    }
  }
  const resultCell = (reference: string, formula: Formula, scope: TableBlock | null, sheet: string) =>
    (formula.result.ok ? cell(reference, formula.result.value, translate(formula, scope, sheet)) : '');

  if (calculations.length) {
    const { rows } = sheets[0]!;
    rows.push(cell('A1', 'Name', null, true) + cell('B1', 'Result', null, true) + cell('C1', 'Formula', null, true));
    // A short line of text directly above a calculation names it, such as `New laptop` above `€1,100`.
    const titles = new Map<number, string>();
    for (const block of document.blocks) {
      if (block.type !== 'paragraph' || block.end - block.start !== 1 || document.formulasOnLine(block.start).length) continue;
      const title = document.lines[block.start]!.replace(/\*\*|[*`]/g, '').trim();
      if (!/[.!?]$/.test(title)) titles.set(block.end, title.replace(/:$/, ''));
    }
    calculations.forEach((formula, i) => {
      const ownLabel = (formula.kind === 'inline' && formula.name) || document.lines[formula.line]!.slice(0, formula.start).trim().replace(/\s*[:=]$/, '').replace(/^(?:[-*+>]|\d+[.)])(?:\s+|$)/, '');
      const label = ownLabel || (formula.kind === 'line' && titles.get(formula.line)) || '';
      rows.push(cell(`A${i + 2}`, label) + resultCell(`B${i + 2}`, formula, null, 'Calculations') + (formula.literal ? '' : cell(`C${i + 2}`, formula.source)));
    });
  }
  for (const table of tables) {
    const { name, rows } = sheets.find(s => s.name === tableSheets.get(table.name.toLowerCase()))!;
    table.rows.forEach((row, r) => rows.push(row.map((data, c) => {
      const formula = data.formula === null ? undefined : formulasById[data.formula]!, reference = `${column(c)}${r + 1}`;
      return formula ? resultCell(reference, formula, table, name) : cell(reference, data.text, null, r === 0);
    }).join('')));
  }
  if (!sheets.length) sheets.push({ name: 'Calculations', rows: [] });

  const bold = formats.length, HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEADER}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEADER}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEADER}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEADER}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEADER}<styleSheet xmlns="${MAIN}"><numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join('')}</numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${formats.length + 1}">${formats.map((_, i) => `<xf numFmtId="${i ? 164 + i : 0}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheets.forEach(({ rows }, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${HEADER}<worksheet xmlns="${MAIN}"><cols><col min="1" max="26" width="18" customWidth="1"/></cols><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.replaceAll('s="BOLD"', `s="${bold}"`)}</row>`).join('')}</sheetData></worksheet>`;
  });
  return zip(files);
}
