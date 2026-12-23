import { CalcError, fail, toCalcError } from './errors.ts';
import type { Operations } from './operations.ts';
import type { Parser } from './parser.ts';
import { LINES_ABOVE, RESERVED } from './scanner.ts';
import { EMPTY, list, text } from './values.ts';
import type { Value } from './values.ts';

export type FormulaKind = 'definition' | 'line' | 'inline' | 'cell';

export interface Node {
  id: number;
  kind: FormulaKind;
  /** What is calculated. Differs from the document text when digits are grouped: €1,200 becomes €1200. */
  source: string;
  label: string;
  table: Table | null;
  line: number;
  start: number;
  end: number;
  state: 'new' | 'busy' | 'done';
  value: Value;
  error: CalcError | null;
  dependencies: Node[];
  next: number;
  circular: boolean;
}

export interface Cell { line: number; start: number; end: number; text: string; node: Node | null }
export type Alignment = 'left' | 'center' | 'right' | null;
export interface Table { name: string; named: boolean; start: number; end: number; alignments: Alignment[]; rows: Cell[][] }

export type Block =
  | { type: 'heading'; level: number; start: number; end: number }
  | { type: 'paragraph' | 'list' | 'quote' | 'code' | 'rule' | 'calculation'; start: number; end: number }
  | { type: 'table'; start: number; end: number; table: Table };

export interface ParsedDocument {
  lines: string[];
  nodes: Node[];
  variables: Map<string, Node>;
  tables: Map<string, Table>;
  /** The formula that makes up a whole line: a definition, or a line such as `20% of 50`. */
  wholeLine: (Node | undefined)[];
  /** Ranges to highlight per line. */
  marks: { start: number; end: number }[][];
  blocks: Block[];
}

export interface Context {
  ops: Operations;
  parse: Parser;
  sum(values: Value[]): Value;
  average(values: Value[]): Value;
  today(): Value;
}

const NAME = '[\\p{L}_][\\p{L}\\d_]*';
const DEFINITION = new RegExp(`^\\s*(${NAME})\\s*=(?!=)(.*)$`, 'u');
const TABLE_NAME = new RegExp(`^\\[(${NAME})\\]\\s*$`, 'u');
const TABLE_SEPARATOR = /^[\s|:-]*-[\s|:-]*$/;
const CELL_NAME = /^([A-Za-z]{1,2})(\d+)$/;
const HEADING = /^(#{1,6})\s/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const WHOLE_LINE = /^(\s*(?:(?:[-*+>]|\d+[.)])\s+)?(?:[^:]*:\s+)?)(.*?)\s*=?\s*$/;
const DECIMAL_COMMA = /^\D?\d+,\d\d?(?!\d)/;

const ungroupDigits = (s: string) => s.replace(/(?<=\d),(?=\d{3}(?!\d))/g, '');
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, '_').replace(/^_|_$/g, '');
export function columnName(index: number): string {
  return (index > 25 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));
}
const columnIndex = (name: string) => [...name.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export function readDocument(source: string, context: Context): ParsedDocument {
  const lines = source.split(/\r?\n/);
  const doc: ParsedDocument = { lines, nodes: [], variables: new Map(), tables: new Map(), wholeLine: [], marks: lines.map(() => []), blocks: [] };
  const { parse } = context;

  function addNode(kind: FormulaKind, line: number, start: number, end: number, label: string, table: Table | null = null): Node {
    const node: Node = {
      id: doc.nodes.length, kind, source: lines[line]!.slice(start, end), label, table, line, start, end,
      state: 'new', value: EMPTY, error: null, dependencies: [], next: 0, circular: false,
    };
    doc.nodes.push(node);
    return node;
  }
  function addFormula(...args: Parameters<typeof addNode>): Node {
    const node = addNode(...args);
    doc.marks[node.line]!.push({ start: node.start, end: node.end });
    return node;
  }

  function readRow(line: number, table: Table): Cell[] {
    const parts = lines[line]!.split('|'), row: Cell[] = [];
    let at = 0;
    parts.forEach((part, i) => {
      const start = at + part.length - part.trimStart().length, raw = part.trim(), end = start + raw.length;
      at += part.length + 1;
      if ((!i || i === parts.length - 1) && !raw) return;
      const label = `${table.name}.${columnName(row.length)}${table.rows.length + 1}`;
      let node: Node | null = null;
      if (raw[0] === '=' && raw[1]) node = addFormula('cell', line, start + 1, end, label, table);
      else if (parse(ungroupDigits(raw)).literal || /^\D?\d+,\d\d?$|^\d{4}-\d\d-\d\d$/.test(raw)) {
        node = addNode('cell', line, start, end, label, table);
        node.source = ungroupDigits(raw);
      }
      row.push({ line, start, end, text: raw, node });
    });
    return row;
  }

  function define(line: number, name: string, formula: string): void {
    const start = lines[line]!.indexOf(name), first = doc.variables.get(name);
    doc.marks[line]!.push({ start, end: start + name.length });
    const node = addFormula('definition', line, lines[line]!.length - formula.length, lines[line]!.length, name);
    if (parse(ungroupDigits(formula)).literal) node.source = ungroupDigits(formula);
    doc.wholeLine[line] = node;
    if (first || RESERVED.has(name)) {
      node.state = 'done';
      node.error = first ? new CalcError('duplicate', `"${name}" is already defined on line ${first.line + 1}`) : new CalcError('reserved', `"${name}" is a reserved word`);
    } else doc.variables.set(name, node);
  }

  const unclaimed: number[] = [];
  const append = (type: 'paragraph' | 'list' | 'quote' | 'calculation', line: number) => {
    const last = doc.blocks.at(-1);
    if (last?.type === type && last.end === line) last.end++;
    else doc.blocks.push({ type, start: line, end: line + 1 });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith('```')) {
      let end = i + 1;
      while (end < lines.length && !lines[end]!.startsWith('```')) end++;
      doc.blocks.push({ type: 'code', start: i, end: Math.min(end + 1, lines.length) });
      i = end;
      continue;
    }
    const given = TABLE_NAME.exec(line)?.[1], first = given ? i + 1 : i;
    if (lines[first]?.includes('|') && lines[first + 1]?.includes('|') && TABLE_SEPARATOR.test(lines[first + 1]!)) {
      if (given) doc.marks[i]!.push({ start: 1, end: 1 + given.length });
      const named = !!given && !doc.tables.has(given.toLowerCase());
      const alignments = lines[first + 1]!.trim().replace(/^\||\|$/g, '').split('|').map((s): Alignment => {
        const left = s.trim().startsWith(':'), right = s.trim().endsWith(':');
        return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
      });
      const table: Table = { name: named ? given : `T${doc.tables.size + 1}`, named, start: first, end: first + 2, alignments, rows: [] };
      doc.tables.set(table.name.toLowerCase(), table);
      table.rows.push(readRow(first, table));
      while (lines[table.end]?.includes('|')) table.rows.push(readRow(table.end++, table));
      for (const { line: at } of table.rows.map(r => r[0]!).filter(Boolean)) readInline(at, table);
      doc.blocks.push({ type: 'table', start: i, end: table.end, table });
      i = table.end - 1;
      continue;
    }
    const definition = DEFINITION.exec(line), heading = HEADING.exec(line);
    if (definition) define(i, definition[1]!, definition[2]!);
    else if (line.includes('{{')) readInline(i);
    else if (line.trim()) unclaimed.push(i);

    if (heading) doc.blocks.push({ type: 'heading', level: heading[1]!.length, start: i, end: i + 1 });
    else if (RULE.test(line)) doc.blocks.push({ type: 'rule', start: i, end: i + 1 });
    else if (line.trim()) append(definition ? 'calculation' : LIST_ITEM.test(line) ? 'list' : line.startsWith('>') ? 'quote' : 'paragraph', i);
  }

  function readInline(line: number, table: Table | null = null): void {
    for (const m of lines[line]!.matchAll(/`[^`]*`|\{\{(.+?)\}\}/g)) if (m[1]) addFormula('inline', line, m.index + 2, m.index + 2 + m[1].length, `line ${line + 1}`, table);
  }

  // Lines without markup are calculated when they are valid formulas with only known names. Anything else is normal text.
  for (const i of unclaimed) {
    const [, marker = '', formula = ''] = WHOLE_LINE.exec(lines[i]!) ?? [];
    const plain = ungroupDigits(formula), isAmount = parse(plain).literal, { error, literal, refs } = parse(isAmount ? plain : formula);
    const isKnown = (name: string) => {
      try {
        return LINES_ABOVE.has(name) || !!resolve(doc, context, name, null, i);
      } catch {
        return false;
      }
    };
    const isSingleName = refs.includes(formula) && !doc.variables.has(formula) && !LINES_ABOVE.has(formula);
    const isFormula = !error && (literal ? /\d/.test(formula) : !isSingleName && refs.every(isKnown));
    if (!isFormula && (isAmount || !DECIMAL_COMMA.test(formula) || /\s\S+\s/.test(formula))) continue;
    const node = addFormula('line', i, marker.length, marker.length + formula.length, `line ${i + 1}`);
    if (isAmount) node.source = plain;
    doc.wholeLine[i] = node;
  }
  doc.blocks = splitCalculations(doc);
  return doc;
}

function splitCalculations(doc: ParsedDocument): Block[] {
  const blocks: Block[] = [];
  for (const block of doc.blocks) {
    if (block.type !== 'paragraph' && block.type !== 'calculation') {
      blocks.push(block);
      continue;
    }
    for (let i = block.start; i < block.end; i++) {
      const type = doc.wholeLine[i] ? 'calculation' : 'paragraph', last = blocks.at(-1);
      if (last?.type === type && last.end === i) last.end++;
      else blocks.push({ type, start: i, end: i + 1 });
    }
  }
  return blocks;
}

type Reference = { cells: (Node | Value)[]; combine: (values: Value[]) => Value };

const single = (values: Value[]) => values[0]!;

function linesAbove(doc: ParsedDocument, { parse, sum, average }: Context, name: string, line: number): Reference {
  let i = line - 1;
  if (name === 'prev') {
    while (i >= 0 && !doc.wholeLine[i]) i--;
    return i < 0 ? fail('nothing-above', 'No result above this line') : { cells: [doc.wholeLine[i]!], combine: single };
  }
  // Lines that use sum or avg themselves are skipped, so subtotals do not count twice.
  const isTotal = (node: Node) => parse(node.source).refs.some(ref => (ref === 'sum' || ref === 'avg') && !doc.variables.has(ref));
  const cells: Node[] = [];
  while (i >= 0 && !doc.lines[i]!.trim()) i--;
  for (; i >= 0 && doc.lines[i]!.trim() && !HEADING.test(doc.lines[i]!); i--) {
    const node = doc.wholeLine[i];
    if (node && !isTotal(node)) cells.unshift(node);
  }
  return cells.length ? { cells, combine: name === 'sum' ? sum : average } : fail('nothing-above', `No values above this line for ${name}`);
}

function resolve(doc: ParsedDocument, context: Context, name: string, scope: Table | null, line: number): Reference {
  const [path = '', end] = name.split(':'), dot = path.indexOf('.'), key = path.slice(dot + 1);
  const table = dot > 0 ? doc.tables.get(path.slice(0, dot).toLowerCase()) ?? fail('unknown-name', `Unknown table "${path.slice(0, dot)}"`) : scope;
  const cellAt = (row: number, column: number): Node | Value => {
    const cell = table!.rows[row]?.[column];
    return cell?.node ?? (cell?.text ? text(cell.text) : EMPTY);
  };
  const position = (ref: string) => {
    const [, column, row] = CELL_NAME.exec(ref) ?? [];
    if (!table || !column) return null;
    const r = +row! - 1, c = columnIndex(column);
    return table.rows[r] && c < table.rows[0]!.length ? { r, c } : null;
  };
  const from = position(key);
  if (end) {
    const to = position(end), cells: (Node | Value)[] = [];
    if (!from || !to) return fail('outside-table', table ? `${name} is outside the table` : `Put a table name before the range, such as T1.${name}`);
    for (let r = Math.min(from.r, to.r); r <= Math.max(from.r, to.r); r++) {
      for (let c = Math.min(from.c, to.c); c <= Math.max(from.c, to.c); c++) cells.push(cellAt(r, c));
    }
    return { cells, combine: list };
  }
  if (from) return { cells: [cellAt(from.r, from.c)], combine: single };
  if (dot > 0) {
    const c = table!.rows[0]!.findIndex(header => slug(header.text) === slug(key));
    return c < 0 ? fail('unknown-name', `Table "${table!.name}" has no cell or column "${key}"`) : { cells: table!.rows.slice(1).map((_, r) => cellAt(r + 1, c)), combine: list };
  }
  const variable = doc.variables.get(key), constant = (value: Value): Reference => ({ cells: [value], combine: single });
  if (variable) return { cells: [variable], combine: single };
  if (LINES_ABOVE.has(key) && !scope) return linesAbove(doc, context, key, line);
  if (key === 'today') return constant(context.today());
  if (key === 'pi') return constant(context.ops.number(context.ops.math.parse('3.1415926535897932384626433832795028841972')));
  if (context.ops.unitInfo(key)) return constant(context.ops.inUnit(context.ops.math.fromNumber(1), key));
  return fail('unknown-name', CELL_NAME.test(key) ? `${key} is not a cell here. From outside a table, use T1.${key}` : `Unknown name "${key}". Text needs "quotes"`);
}

const isNode = (x: Node | Value): x is Node => 'state' in x;
function valueOf(x: Node | Value): Value {
  if (!isNode(x)) return x;
  return x.error ? fail('dependency', `Depends on ${x.label}, which has an error`) : x.value;
}

// An explicit stack instead of recursion, so chains of any length work.
export function calculate(doc: ParsedDocument, context: Context, root: Node): void {
  const stack = root.state === 'new' ? [root] : [];
  while (stack.length) {
    const node = stack.at(-1)!, formula = context.parse(node.source);
    const find = (name: string) => resolve(doc, context, name, node.table, node.line);
    if (node.state === 'new') {
      node.state = 'busy';
      const found = formula.refs.flatMap(name => {
        try {
          return find(name).cells.filter(isNode);
        } catch {
          return [];
        }
      });
      node.dependencies = [...new Set(found)];
    }
    const dependency = node.dependencies[node.next];
    if (dependency) {
      node.next++;
      if (dependency.state === 'new') stack.push(dependency);
      else if (dependency.state === 'busy') for (let i = stack.indexOf(dependency); i < stack.length; i++) stack[i]!.circular = true;
      continue;
    }
    try {
      if (node.circular) fail('circular', 'Circular reference');
      node.value = formula.run(name => {
        const { cells, combine } = find(name);
        return combine(cells.map(valueOf));
      });
    } catch (e) {
      node.error = toCalcError(e);
    }
    node.state = 'done';
    stack.pop();
  }
}
