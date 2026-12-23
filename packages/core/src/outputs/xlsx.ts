import type { BlockData, CalcDocument, Formula } from '../engine.ts';
import type { ResultValue } from '../values.ts';
import { zip } from './zip.ts';

type TableBlock = BlockData & { type: 'table' };
interface Position { sheet: string; cell: string }

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const xml = (s: string) => s.replace(CONTROL, '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const column = (index: number): string => (index > 25 ? column(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));

// Functions that give the same answer in Excel for plain numbers.
const FUNCTIONS = new Map([['SUM', 'SUM'], ['AVG', 'AVERAGE'], ['MEDIAN', 'MEDIAN'], ['MIN', 'MIN'], ['MAX', 'MAX'], ['ABS', 'ABS'], ['SQRT', 'SQRT'], ['SUMIF', 'SUMIF'], ['COUNTIF', 'COUNTIF']]);

function numberFormat(value: ResultValue): string {
  switch (value.type) {
    case 'money': return `[$${{ EUR: '€', USD: '$', GBP: '£' }[value.currency] ?? value.currency}] #,##0.00`;
    case 'percent': return '0.##%';
    case 'quantity': return `#,##0.###### "${value.unit.replaceAll('"', '')}"`;
    case 'date': return value.value.includes('T') ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
    default: return 'General';
  }
}

/** An Excel file with one sheet for the calculations and one per table. Simple formulas keep working in Excel. */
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
  const variables = new Map<string, Position>(), tableSheets = new Map<string, string>();
  const positions = new Map<Formula, Position>();

  if (calculations.length) sheets.push({ name: 'Calculations', rows: [] });
  calculations.forEach((formula, i) => {
    const position = { sheet: 'Calculations', cell: `B${i + 2}` };
    positions.set(formula, position);
    if (formula.name && !variables.has(formula.name)) variables.set(formula.name, position);
  });
  for (const table of tables) {
    const name = sheetName(table.name);
    sheets.push({ name, rows: [] });
    tableSheets.set(table.name.toLowerCase(), name);
  }

  const formulasById = document.formulas;
  /**
   * The same formula for Excel, or null when Excel would calculate something else. Excel knows no units, and adds
   * percentages differently: 200 + 10% is 200.1 there.
   */
  function translate(formula: Formula, scope: TableBlock | null, sheet: string): string | null {
    if (formula.literal || !formula.result.ok) return null;
    const values = [formula.result.value, ...formula.dependsOn.flatMap(id => (formulasById[id]!.result.ok ? [formulasById[id]!.result.value] : []))];
    const kinds = new Set(values.map(v => (v.type === 'money' ? v.currency : v.type)).filter(t => t !== 'number' && t !== 'text' && t !== 'empty'));
    if (kinds.size > 1 || [...kinds].some(kind => !/^[A-Z]{3}$/.test(kind))) return null;

    const quote = (name: string) => `'${name}'!`;
    const cellIn = (table: TableBlock, reference: string) => {
      const [, letters = '', row = ''] = /^([A-Za-z]{1,2})(\d+)$/.exec(reference) ?? [];
      return +row >= 1 && +row <= table.rows.length && [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) <= table.rows[0]!.length ? `${letters.toUpperCase()}${row}` : null;
    };
    const reference = (name: string): string | null => {
      const dot = name.indexOf('.'), table = dot > 0 ? tables.find(t => t.name.toLowerCase() === name.slice(0, dot).toLowerCase()) : scope;
      const [key = '', to] = name.slice(dot + 1).split(':'), prefix = table && (tableSheets.get(table.name.toLowerCase()) === sheet ? '' : quote(tableSheets.get(table.name.toLowerCase())!));
      const first = table && cellIn(table, key);
      if (to !== undefined) return first && cellIn(table, to) ? `${prefix}${first}:${cellIn(table, to)}` : null;
      if (first) return prefix + first;
      if (dot > 0 && table) {
        const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, '_').replace(/^_|_$/g, '');
        const index = table.rows[0]!.findIndex(cell => slug(cell.text) === slug(key));
        return index < 0 || table.rows.length < 2 ? null : `${prefix}${column(index)}2:${column(index)}${table.rows.length}`;
      }
      const variable = dot < 0 ? variables.get(name) : undefined;
      return variable ? (variable.sheet === sheet ? '' : quote(variable.sheet)) + variable.cell : null;
    };

    let out = '', inConditional = false;
    const line = document.lines[formula.line]!, tokens = document.tokens(formula.line).filter(t => t.start >= formula.start && t.end <= formula.end);
    let at = formula.start;
    for (const token of tokens) {
      if (line.slice(at, token.start).trim()) return null;
      at = token.end;
      const text = line.slice(token.start, token.end);
      if (token.kind === 'name') {
        const target = reference(text);
        if (!target) return null;
        out += target;
      } else if (token.kind === 'function') {
        const name = FUNCTIONS.get(text.toUpperCase());
        // Without a bracket it is sum or avg of the lines above.
        if (!name || !/^\s*\(/.test(line.slice(at))) return null;
        inConditional ||= name.endsWith('IF');
        out += name;
      } else if (token.kind === 'number') {
        if (/^[€$£]$/.test(text)) continue;
        const value = document.evaluate(text);
        if (!/^[\d.,]+$/.test(text) || !value.ok || value.value.type !== 'number') return null;
        out += value.value.value;
      } else if (token.kind === 'text') {
        if (!inConditional || /[*?~<>=]/.test(text)) return null;
        out += text;
      } else if (/^[-+*/(),;]$/.test(text)) out += text === ';' ? ',' : text;
      else return null;
    }
    return line.slice(at, formula.end).trim() ? null : out;
  }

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
    calculations.forEach((formula, i) => {
      const label = formula.name ?? document.lines[formula.line]!.slice(0, formula.start).trim().replace(/:$/, '').replace(/^(?:[-*+>]|\d+[.)])(?:\s+|$)/, '');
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
