import { CalcError, fail, toCalcError } from './errors.ts';
import type { BlockExtension, Settings } from './extensions.ts';
import type { Operations } from './operations.ts';
import type { ParsedFormula, Parser } from './parser.ts';
import { LINES_ABOVE, OPERATOR_ALIASES, RESERVED, SCALES, SOFT_PRECEDENCE } from './scanner.ts';
import { CURRENCY_SYMBOLS } from './units.ts';
import { EMPTY, list, text } from './values.ts';
import type { DateValue, Value } from './values.ts';

export type FormulaKind = 'definition' | 'line' | 'inline' | 'cell' | 'block';

/** One calculation. Never changes after it is calculated, because documents share unchanged nodes. */
export interface Node {
  kind: FormulaKind;
  /** The variable it defines, or its cell such as `costs.B2`. */
  name: string | null;
  source: string;
  formula: ParsedFormula;
  table: string | null;
  /** Where it was read. Lines can have moved since, so use its place in `entries` for the current line. */
  line: number;
  start: number;
  end: number;
  /** The formula including its markup: `{{ }}` or `=`. */
  outerStart: number;
  outerEnd: number;
  state: 'new' | 'busy' | 'done';
  value: Value;
  error: CalcError | null;
  references: (Reference | CalcError)[];
  dependencies: Node[];
  next: number;
  circular: boolean;
  /** Uses sum, avg or prev, so it depends on the lines above. */
  positional: boolean;
  /** The + or - at the end, that joins it to the next line of a total. */
  joined: '+' | '-' | null;
}

export interface Cell { line: number; start: number; end: number; text: string; node: Node | null }
export type Alignment = 'left' | 'center' | 'right' | null;
export interface Table { name: string; named: boolean; start: number; end: number; alignments: Alignment[]; rows: Cell[][] }

interface Line {
  context: 'text' | 'code' | 'table' | 'block';
  nodes: Node[];
  /** Ranges to highlight. */
  marks: { start: number; end: number }[];
  /** The formula that makes up the whole line: a definition, or a line such as `20% of 50`. */
  whole: Node | null;
  /** Starts with //, so it is left out of everything. */
  isComment?: boolean;
}

export type Block =
  | { type: 'heading'; level: number; start: number; end: number }
  | { type: 'paragraph' | 'list' | 'quote' | 'code' | 'rule' | 'calculation' | 'comment'; start: number; end: number }
  | { type: 'table'; start: number; end: number; table: Table }
  | { type: 'extension'; name: string; info: string; start: number; end: number };

export interface ParsedDocument {
  lines: string[];
  entries: Line[];
  variables: Map<string, Node>;
  tables: Map<string, Table>;
  /** Calculated nodes, each one after the nodes it depends on. */
  order: Node[];
  /** Nodes that may still have to be calculated, from `calculated` on. */
  pending: Node[];
  calculated: number;
  today: number;
}

export interface Context extends Settings {
  ops: Operations;
  parse: Parser;
  sum(values: Value[]): Value;
  average(values: Value[]): Value;
  today(): DateValue;
}

declare const performance: { now(): number };

const NAME = '[\\p{L}_][\\p{L}\\d_]*';
const DEFINITION = new RegExp(`^\\s*(${NAME})\\s*=(?!=)(.*)$`, 'u');
/** Like `side job = €300`. The name to use in formulas is side_job. */
const WORDS_DEFINITION = new RegExp(`^\\s*(${NAME}(?:[ \\t]+[\\p{L}\\d_]+)+)\\s*=(?!=)(.*)$`, 'u');
const NOT_IN_NAMES = new Set(['and', 'or', 'not', 'to', 'x', 'times', 'plus', 'minus', 'on', 'off']);
/** In €189,- the sign is part of the amount. */
const JOINED = /(?<=[^,.\s])\s*([-+−–])\s*$/;
/** A name with nothing after the = is the total of the lines below it. */
const BELOW = '↓', TOTAL_BELOW: ParsedFormula = { refs: [BELOW], counted: [], described: false, literal: false, run: get => get(0) };
const TABLE_NAME = new RegExp(`^\\[(${NAME})\\]\\s*$`, 'u');
const TABLE_SEPARATOR = /^[\s|:-]*-[\s|:-]*$/;
const CELL_NAME = /^([A-Za-z]{1,2})(\d+)$/;
const HEADING = /^(#{1,6})\s/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const WHOLE_LINE = /^(\s*(?:(?:[-*+>]|\d+[.)])\s+)?(?:[^:]*:\s+)?)(.*?)\s*=?\s*$/;
/** `// a whole line`, and `rent = 850 // after a calculation`. */
export const COMMENT = /^\s*\/\/ ?/;
export function withoutComment(source: string): string {
  return source.includes('//') ? /^((?:[^"]|"[^"]*")*?)\s+\/\/(?:\s.*)?$/.exec(source)?.[1] ?? source : source;
}
const FIRST_NAME = new RegExp(`^${NAME}`, 'u');
/** The signs and words that `isCalculation` looks for. */
const CALCULATION_SIGN = /[*×÷/+%]|(?<!\p{L})(?:x|times|per|plus|at|à|minus)(?!\p{L})|\s[-−]\s|@/u;
const FENCE = '```';
const BLOCK_ENTRY = /^(\s*([^:"([\]]+?)\s*:\s+)?(.*?)\s*$/;

const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, '_').replace(/^_|_$/g, '');
export function columnName(index: number): string {
  return (index > 25 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));
}
const columnIndex = (name: string) => [...name.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const labelOf = (node: Node) => node.name ?? `line ${node.line + 1}`;

export function createNode(context: Context, kind: FormulaKind, source: string, line: number, start: number, options: Partial<Node> = {}): Node {
  const end = start + source.length;
  return {
    kind, name: null, source, formula: context.parse(source), table: null, line, start, end, outerStart: start, outerEnd: end,
    state: 'new', value: EMPTY, error: null, references: [], dependencies: [], next: 0, circular: false, positional: false, joined: null, ...options,
  };
}

const emptyLine = (context: Line['context']): Line => ({ context, nodes: [], marks: [], whole: null });
function addNode(entry: Line, node: Node): Node {
  entry.nodes.push(node);
  entry.marks.push({ start: node.start, end: node.end });
  return node;
}

function define(doc: ParsedDocument, node: Node): void {
  const name = node.name!, first = doc.variables.get(name);
  if (first || RESERVED.has(name)) {
    node.state = 'done';
    node.error = first
      ? new CalcError('duplicate', `"${name}" is already defined on line ${first.line + 1}${node.kind === 'inline' ? '. Compare with ==' : ''}`)
      : new CalcError('reserved', `"${name}" is a reserved word`);
  } else doc.variables.set(name, node);
}

function readInline(doc: ParsedDocument, context: Context, line: number, entry: Line, table: string | null): void {
  if (!doc.lines[line]!.includes('{{')) return;
  for (const m of doc.lines[line]!.matchAll(/`[^`]*`|\{\{(.+?)\}\}/g)) {
    if (!m[1]) continue;
    const start = m.index + 2, definition = DEFINITION.exec(m[1]), formula = definition?.[2]!.trim() ? definition[2]! : m[1];
    const node = createNode(context, 'inline', formula, line, start + m[1].length - formula.length, { table, outerStart: m.index, outerEnd: m.index + m[0].length });
    entry.nodes.push(node);
    entry.marks.push({ start, end: start + m[1].length });
    if (formula === m[1]) continue;
    node.name = definition![1]!;
    define(doc, node);
  }
}

/** Takes off the + or - at the end of a line. */
function withoutSign(source: string): { formula: string; joined: Node['joined'] } {
  const match = JOINED.exec(source);
  return match ? { formula: source.slice(0, match.index), joined: match[1] === '+' ? '+' : '-' } : { formula: source, joined: null };
}
/** Only when what follows is a formula for certain, as "the answer = yes" is text. */
function readWordsDefinition(context: Context, source: string): RegExpExecArray | null {
  if (!source.includes('=')) return null;
  const match = WORDS_DEFINITION.exec(source), [, words = '', text = ''] = match ?? [];
  if (!match || words.split(/\s+/).some(word => NOT_IN_NAMES.has(word))) return null;
  const { formula } = withoutSign(text), { error, refs } = context.parse(formula);
  return !formula.trim() || (!error && (LINES_ABOVE.has(formula.trim()) || !refs.includes(formula.trim()))) ? match : null;
}

function readText(doc: ParsedDocument, context: Context, line: number): Line {
  if (COMMENT.test(doc.lines[line]!)) return { ...emptyLine('text'), isComment: true };
  const source = withoutComment(doc.lines[line]!), entry = emptyLine('text'), definition = DEFINITION.exec(source) ?? readWordsDefinition(context, source);
  if (definition) {
    const [, words = '', text = ''] = definition, start = source.indexOf(words), name = words.replace(/\s+/g, '_');
    const { formula, joined } = withoutSign(text), at = source.length - text.length;
    entry.marks.push({ start, end: start + words.length });
    entry.whole = addNode(entry, createNode(context, 'definition', formula, line, at, { name, joined, ...(!formula.trim() && { formula: TOTAL_BELOW }) }));
    define(doc, entry.whole);
  } else if (source.includes('{{')) readInline(doc, context, line, entry, null);
  return entry;
}

// Lines without markup are calculated when they are valid formulas with only known names. Anything else is normal text.
function readUnmarked(doc: ParsedDocument, context: Context, line: number): void {
  const entry = doc.entries[line]!, source = withoutComment(doc.lines[line]!);
  if (entry.isComment || entry.context !== 'text' || entry.nodes.length || !source.trim() || source.includes('{{')) return;
  const [, marker = '', text = ''] = WHOLE_LINE.exec(source) ?? [], { formula, joined } = /\s[-+−–]\s*$/.test(text) ? withoutSign(text) : { formula: text, joined: null };
  const { error, literal, refs, counted, described } = context.parse(formula);
  const isKnown = (name: string) => LINES_ABOVE.has(name) || !(resolve(doc, context, name, null, line) instanceof CalcError);
  const isSingleName = () => refs.includes(formula) && !doc.variables.has(formula) && !context.variables.has(formula) && !LINES_ABOVE.has(formula);
  const isFormula = !error && (literal ? /\d/.test(formula) : !isSingleName() && refs.every(isKnown) && ((!counted.length && !described) || isCalculation(doc, context, formula)));
  const isMistyped = () => {
    if (error?.code === 'syntax' && hasWrongDecimal(context, formula) && !/\s\S+\s/.test(formula)) return true;
    // Most lines are text that starts with a normal word. Finding that out first keeps long documents fast.
    const [first = ''] = FIRST_NAME.exec(formula) ?? [];
    if (first && !isKnown(first) && formula[first.length] !== '(') return false;
    return error?.code === 'syntax' || counted.length || (error?.code === 'unknown-unit' && hasUnknownUnit(context, formula)) ? isCalculation(doc, context, formula) : looksLikeFormula(doc, context, formula);
  };
  if (!isFormula && !isMistyped()) return;
  entry.whole = addNode(entry, createNode(context, 'line', formula, line, marker.length, { joined }));
}

// 20% of pric is clearly meant as a formula, so its error is shown. "Two of them" or "yes or no" is not.
function looksLikeFormula(doc: ParsedDocument, { ops, variables }: Context, source: string): boolean {
  const tokens = ops.locale.scan(source, false);
  const isKnown = (i: number) => tokens[i]?.kind === 'name' && (doc.variables.has(tokens[i]!.text) || variables.has(tokens[i]!.text) || LINES_ABOVE.has(tokens[i]!.text) || tokens[i + 1]?.text === '(');
  const startsLikeOne = tokens[0]?.kind === 'number' || /^[€$£(-]$/.test(tokens[0]?.text ?? '') || isKnown(0);
  return startsLikeOne && tokens.length > 1 && tokens.some((t, i) => /^[%*/+^×÷€$£]$/.test(t.text) || isKnown(i));
}

const wordsOf = (ops: Operations, source: string) => ops.locale.scan(source, false);
const isUnitWord = (ops: Operations, word: string) => !!ops.unitInfo(word) || SCALES.has(word);
const isOtherWord = (ops: Operations, word: string) => !isUnitWord(ops, word) && !RESERVED.has(word) && !SOFT_PRECEDENCE.has(word) && !LINES_ABOVE.has(word);

/** Has a number with a word that is not a unit, such as 2 nights. */
function hasUnknownUnit({ ops }: Context, source: string): boolean {
  return wordsOf(ops, source).some((t, i, all) => t.kind === 'name' && all[i - 1]?.kind === 'number' && isOtherWord(ops, t.text));
}

/**
 * Whether a line with words or mistakes in it is still meant as a calculation. If so it gets a result or an error,
 * because a line that is skipped in silence makes the sum below it wrong. "24/7 support" and "1 + 1 free" are text.
 */
function isCalculation(doc: ParsedDocument, { ops, variables }: Context, source: string): boolean {
  if (!CALCULATION_SIGN.test(source)) return false;
  const tokens = wordsOf(ops, source), at = (i: number) => tokens[i]?.text ?? '';
  const isName = (i: number) => tokens[i]?.kind === 'name', isNumber = (i: number) => tokens[i]?.kind === 'number';
  const isKnown = (i: number) => isName(i) && (doc.variables.has(at(i)) || variables.has(at(i)) || LINES_ABOVE.has(at(i)) || at(i + 1) === '(');
  const isUnit = (i: number) => isName(i) && isUnitWord(ops, at(i));
  const isMoney = (i: number) => CURRENCY_SYMBOLS.has(at(i)) || (isUnit(i) && ops.isCountable(ops.unitValue(at(i)) ?? EMPTY) && !SCALES.has(at(i)));
  const isWord = (i: number) => isName(i) && !isKnown(i) && isOtherWord(ops, at(i));
  const startsValue = (i: number) => isNumber(i) || isKnown(i) || CURRENCY_SYMBOLS.has(at(i)) || at(i) === '(';
  /** A word after a number, a percentage or money only says what it is. */
  const isLabel = (i: number) => isWord(i) && (isNumber(i - 1) || at(i - 1) === '%' || isMoney(i - 1));
  const endsValue = (i: number) => isNumber(i) || isKnown(i) || isUnit(i) || (isWord(i) && (isLabel(i) || /^(\/|per)$/.test(at(i - 1)))) || /^[%)€$£]$/.test(at(i));
  if (!startsValue(0) && at(0) !== '-') return false;

  const some = (test: (i: number) => boolean) => tokens.some((_, i) => test(i));
  const hasMoney = some(i => isMoney(i) || isKnown(i)), hasUnit = hasMoney || some(isUnit);
  // Other text has words in other places than after a number.
  const hasOnlyCounts = !some(i => isWord(i) && !isLabel(i));
  return some(i => {
    if (!i || !endsValue(i - 1) || !startsValue(at(i + 1) === '-' ? i + 2 : i + 1)) return false;
    switch (OPERATOR_ALIASES.get(at(i)) ?? at(i)) {
      case '*': return at(i) === '*' || at(i) === '×' ? hasUnit || hasOnlyCounts : hasUnit && hasOnlyCounts;
      case '/': return hasUnit && hasOnlyCounts;
      case '+': return hasMoney && hasOnlyCounts;
      // €5 - 2 cups is a price with a description.
      case '-': return hasMoney && hasOnlyCounts && (!isNumber(i + 1) || at(i + 2) === '%' || isMoney(i + 2));
      case 'of': return at(i - 1) === '%' && hasOnlyCounts;
      default: return false;
    }
  });
}

function hasWrongDecimal({ ops }: Context, source: string): boolean {
  return ops.locale.wrongDecimal === ',' ? /^\D?\d+,\d\d?(?!\d)/.test(source) : /^\D?\d+\.\d\d?(?!\d)/.test(source);
}

function readRow(doc: ParsedDocument, context: Context, line: number, table: Table, row: number): { entry: Line; cells: Cell[] } {
  const parts = doc.lines[line]!.split('|'), cells: Cell[] = [], entry = emptyLine('table'), scope = table.name.toLowerCase();
  let at = 0;
  parts.forEach((part, i) => {
    const start = at + part.length - part.trimStart().length, raw = part.trim(), end = start + raw.length;
    at += part.length + 1;
    if ((!i || i === parts.length - 1) && !raw) return;
    const name = `${table.name}.${columnName(cells.length)}${row + 1}`;
    let node: Node | null = null;
    if (raw[0] === '=' && raw[1]) node = addNode(entry, createNode(context, 'cell', raw.slice(1), line, start + 1, { name, table: scope, outerStart: start }));
    else if (context.parse(raw).literal || (hasWrongDecimal(context, raw) && /\d$/.test(raw)) || context.ops.locale.isDate(raw)) {
      node = createNode(context, 'cell', raw, line, start, { name, table: scope });
      entry.nodes.push(node);
    }
    cells.push({ line, start, end, text: raw, node });
  });
  readInline(doc, context, line, entry, scope);
  return { entry, cells };
}

function readTable(doc: ParsedDocument, context: Context, start: number, given: string | undefined): Table {
  const { lines, tables, entries } = doc, named = !!given && !tables.has(given.toLowerCase());
  const alignments = lines[start + 1]!.trim().replace(/^\||\|$/g, '').split('|').map((s): Alignment => {
    const left = s.trim().startsWith(':'), right = s.trim().endsWith(':');
    return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
  });
  const table: Table = { name: named ? given : `T${tables.size + 1}`, named, start, end: start, alignments, rows: [] };
  tables.set(table.name.toLowerCase(), table);
  for (; table.end < start + 2 || lines[table.end]?.includes('|'); table.end++) {
    const isComment = table.end > start && COMMENT.test(lines[table.end]!);
    if (table.end === start + 1 || isComment) {
      entries[table.end] = { ...emptyLine('table'), isComment };
      continue;
    }
    const { entry, cells } = readRow(doc, context, table.end, table, table.rows.length);
    entries[table.end] = entry;
    table.rows.push(cells);
  }
  return table;
}

const isTableStart = (lines: string[], i: number) => !!lines[i]?.includes('|') && !COMMENT.test(lines[i]!) && !!lines[i + 1]?.includes('|') && TABLE_SEPARATOR.test(lines[i + 1]!);

/** The extension that draws the fenced block starting on this line, if any. */
export function blockOn(source: string, context: Context) {
  const [, name = '', info = ''] = /^```\s*([\p{L}\d_-]+)\s*(.*?)\s*$/u.exec(source) ?? [], extension = context.blocks.get(name.toLowerCase());
  return extension && { name: name.toLowerCase(), info, extension };
}
export function readBlockEntry(source: string, textKeys: string[] = []) {
  const [, marker = '', key = null, text = ''] = BLOCK_ENTRY.exec(source) ?? [];
  return { start: marker.length, key, text, isText: key !== null && textKeys.includes(key.toLowerCase()) };
}
const BLOCK_INLINE = /(?<![\p{L}\d{])\{\{([^{}]+)\}\}/gu;
function readBlockLine(doc: ParsedDocument, context: Context, line: number, extension?: BlockExtension): Line {
  const entry = emptyLine('block');
  if (extension?.inline) {
    for (const m of doc.lines[line]!.matchAll(BLOCK_INLINE)) {
      const start = m.index + 2;
      if (!m[1]!.trim()) continue;
      entry.nodes.push(createNode(context, 'block', m[1]!, line, start, { outerStart: m.index, outerEnd: m.index + m[0].length }));
      entry.marks.push({ start, end: start + m[1]!.length });
    }
    return entry;
  }
  const { start, text, isText } = readBlockEntry(doc.lines[line]!, extension?.textKeys);
  if (COMMENT.test(doc.lines[line]!)) entry.isComment = true;
  else if (text && !isText) addNode(entry, createNode(context, 'block', text, line, start));
  return entry;
}

export function readDocument(source: string, context: Context): ParsedDocument {
  const lines = source.split(/\r?\n/), doc: ParsedDocument = { lines, entries: [], variables: new Map(), tables: new Map(), order: [], pending: [], calculated: 0, today: context.today().v };
  let fenced = false, block: ReturnType<typeof blockOn>;
  for (let i = 0; i < lines.length; i++) {
    const isFence = lines[i]!.startsWith(FENCE);
    if (fenced || isFence) {
      if (isFence && !fenced) block = blockOn(lines[i]!, context);
      doc.entries[i] = !block ? emptyLine('code') : isFence ? emptyLine('block') : readBlockLine(doc, context, i, block.extension);
      if (isFence) fenced = !fenced;
      continue;
    }
    const given = TABLE_NAME.exec(lines[i]!)?.[1], start = given ? i + 1 : i;
    if (!isTableStart(lines, start)) {
      doc.entries[i] = readText(doc, context, i);
      continue;
    }
    if (given) doc.entries[i] = { ...emptyLine('table'), marks: [{ start: 1, end: 1 + given.length }] };
    i = readTable(doc, context, start, given).end - 1;
  }
  for (let i = 0; i < lines.length; i++) readUnmarked(doc, context, i);
  doc.pending = doc.entries.flatMap(entry => entry.nodes);
  return doc;
}

const namesDefinedBy = (doc: ParsedDocument, entry: Line) => entry.nodes.filter(n => n.name && doc.variables.get(n.name) === n).map(n => n.name!);
const isDuplicate = (node: Node) => node.error?.code === 'duplicate';
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

interface Change { removed: number[]; added: number[]; head: number; shift: number }

function findChange(previous: string[], lines: string[]): Change {
  const shift = lines.length - previous.length;
  if (!shift) {
    const changed: number[] = [];
    for (let i = 0; i < lines.length; i++) if (lines[i] !== previous[i]) changed.push(i);
    return { removed: changed, added: changed, head: 0, shift };
  }
  const shortest = Math.min(lines.length, previous.length);
  let head = 0, tail = 0;
  while (head < shortest && lines[head] === previous[head]) head++;
  while (tail < shortest - head && lines[lines.length - 1 - tail] === previous[previous.length - 1 - tail]) tail++;
  return { removed: range(head, previous.length - tail), added: range(head, lines.length - tail), head, shift };
}

/**
 * Reads a changed document by reusing everything the change does not touch.
 * Returns null when the change affects the structure, then the document has to be read from scratch.
 */
export function updateDocument(previous: ParsedDocument, source: string, context: Context): ParsedDocument | null {
  const lines = source.split(/\r?\n/), { removed, added, head, shift } = findChange(previous.lines, lines);
  if (context.today().v !== previous.today || removed.length > 100 || added.length > 100) return null;
  if (!removed.length && !added.length) return previous;

  const contextOf = (line: number) => previous.entries[line]?.context;
  if (removed.some(i => previous.lines[i]!.startsWith(FENCE)) || added.some(i => lines[i]!.startsWith(FENCE))) return null;
  if (shift) {
    if ([head - 1, ...removed, head + removed.length].some(i => (contextOf(i) ?? 'text') !== 'text') || added.some(i => lines[i]!.includes('|'))) return null;
    if (lines[head - 1]?.includes('|')) return null; // Can become a table together with the line that is now below it.
  } else if (removed.some(i => contextOf(i) === 'text' && (lines[i]!.includes('|') || contextOf(i + 1) === 'table'))) return null;

  const doc: ParsedDocument = { ...previous, lines, entries: previous.entries.slice(), variables: new Map(previous.variables), tables: new Map(previous.tables) };
  const hasDuplicates = previous.entries.some(entry => entry.nodes.some(isDuplicate));
  const affected = new Set<Node>(), editedTables = new Set<string>(), before: string[] = [], after: string[] = [];
  for (const i of removed) {
    const entry = previous.entries[i]!;
    if (entry.nodes.some(isDuplicate)) return null;
    before.push(...namesDefinedBy(previous, entry));
    for (const node of entry.nodes) affected.add(node);
  }
  // Those errors mention the line of the first definition, which may move.
  if (hasDuplicates && (shift || before.length)) return null;
  for (const name of before) doc.variables.delete(name);
  if (shift) {
    doc.entries.splice(head, removed.length, ...added.map(() => emptyLine('text')));
    for (const [key, table] of doc.tables) {
      if (table.start < head) continue;
      const rows = table.rows.map(row => row.map(cell => ({ ...cell, line: cell.line + shift })));
      doc.tables.set(key, { ...table, start: table.start + shift, end: table.end + shift, rows });
    }
  }
  for (const i of added) {
    const { context: kind } = doc.entries[i]!;
    if (kind === 'text') doc.entries[i] = readText(doc, context, i);
    if (kind === 'block') {
      const start = lines.slice(0, i).findLast(line => line.startsWith(FENCE))!;
      doc.entries[i] = readBlockLine(doc, context, i, blockOn(start, context)?.extension);
    }
    if (kind === 'table') {
      const [key, table] = [...doc.tables].find(([, t]) => i >= t.start + 2 && i < t.end) ?? [];
      if (!key || !table || !lines[i]!.includes('|')) return null;
      // Rows with a comment do not count, so the ones below them move.
      if (lines.slice(table.start, table.end).some(line => COMMENT.test(line)) || previous.entries[i]!.isComment) return null;
      const row = i - table.start - 1, { entry, cells } = readRow(doc, context, i, table, row);
      doc.entries[i] = entry;
      doc.tables.set(key, { ...table, rows: table.rows.with(row, cells) });
      editedTables.add(key);
    }
    after.push(...namesDefinedBy(doc, doc.entries[i]!));
    if (doc.entries[i]!.nodes.some(isDuplicate)) return null;
  }
  // Other lines can start or stop being formulas when names appear or disappear.
  if (before.join() !== after.join()) return null;
  for (const i of added) readUnmarked(doc, context, i);

  // Cells that were text have no node, so formulas that use an edited table cannot be found through their dependencies.
  const usesEditedTable = (node: Node) => editedTables.size > 0 && node.formula.refs.some(ref =>
    (node.table !== null && editedTables.has(node.table)) || editedTables.has(ref.slice(0, Math.max(0, ref.indexOf('.'))).toLowerCase()));
  for (const node of previous.order) if (node.circular) affected.add(node);
  // Messages mention the line number of a broken line, so those move along.
  if (shift) for (const { whole } of previous.entries.slice(head)) if (whole?.kind === 'line' && whole.error) affected.add(whole);
  for (const node of previous.order) {
    if (!affected.has(node) && (node.positional || node.dependencies.some(d => affected.has(d)) || usesEditedTable(node))) affected.add(node);
  }

  // Nodes the previous document never got to are copied too, because only calculated nodes can be shared.
  const mustRead = (node: Node) => node.state !== 'done' || affected.has(node);
  const isAdded = new Set(added), fresh: Node[] = [], copies = new Map<Node, Node>(), copiedTables = new Set<string>();
  for (let i = 0; i < doc.entries.length; i++) {
    const entry = doc.entries[i]!;
    if (isAdded.has(i)) fresh.push(...entry.nodes);
    else if (entry.nodes.some(mustRead)) {
      const nodes = entry.nodes.map(node => {
        if (!mustRead(node)) return node;
        // Unchanged nodes keep the line they were read on. Copies get the current one, as sum and prev count from there.
        const copy: Node = { ...node, line: i, state: 'new', value: EMPTY, error: null, references: [], dependencies: [], next: 0, circular: false, positional: false };
        copies.set(node, copy);
        fresh.push(copy);
        if (copy.name && doc.variables.get(copy.name) === node) doc.variables.set(copy.name, copy);
        if (copy.table !== null) copiedTables.add(copy.table);
        return copy;
      });
      doc.entries[i] = { ...entry, nodes, whole: entry.whole && (copies.get(entry.whole) ?? entry.whole) };
    }
  }
  for (const key of copiedTables) {
    const table = doc.tables.get(key)!;
    doc.tables.set(key, { ...table, rows: table.rows.map(row => row.map(cell => (cell.node && copies.has(cell.node) ? { ...cell, node: copies.get(cell.node)! } : cell))) });
  }
  doc.order = previous.order.filter(node => !affected.has(node));
  doc.pending = fresh;
  doc.calculated = 0;
  return doc;
}

export function readBlocks(doc: ParsedDocument, settings: Context): Block[] {
  const blocks: Block[] = [], tables = [...doc.tables.values()];
  const append = (type: 'paragraph' | 'list' | 'quote' | 'calculation' | 'comment', line: number) => {
    const last = blocks.at(-1);
    if (last?.type === type && last.end === line) last.end++;
    else blocks.push({ type, start: line, end: line + 1 });
  };
  for (let i = 0; i < doc.lines.length; i++) {
    const line = doc.lines[i]!, { context, whole, isComment } = doc.entries[i]!, heading = HEADING.exec(line);
    // Comments belong to the block they are in, so they do not split a list or a set of calculations.
    if (isComment && context === 'text') {
      const last = blocks.at(-1);
      if (last?.end === i && ['paragraph', 'list', 'quote', 'calculation'].includes(last.type)) last.end++;
      else append('comment', i);
      continue;
    }
    if (context === 'code' || context === 'block') {
      let end = i + 1;
      while (end < doc.lines.length && !doc.lines[end]!.startsWith(FENCE)) end++;
      const position = { start: i, end: Math.min(end + 1, doc.lines.length) }, block = context === 'block' && blockOn(line, settings);
      blocks.push(block ? { type: 'extension', name: block.name, info: block.info, ...position } : { type: 'code', ...position });
      i = end;
    } else if (context === 'table') {
      const table = tables.find(t => t.end > i)!;
      blocks.push({ type: 'table', start: i, end: table.end, table });
      i = table.end - 1;
    } else if (heading) blocks.push({ type: 'heading', level: heading[1]!.length, start: i, end: i + 1 });
    else if (RULE.test(line)) blocks.push({ type: 'rule', start: i, end: i + 1 });
    else if (line.trim()) append(LIST_ITEM.test(line) ? 'list' : line.startsWith('>') ? 'quote' : whole ? 'calculation' : 'paragraph', i);
  }
  return blocks;
}

type Reference = { cells: (Node | Value)[]; combine: (values: Value[]) => Value };

const single = (values: Value[]) => values[0]!;
const constant = (value: Value): Reference => ({ cells: [value], combine: single });
const unknown = (message: string) => new CalcError('unknown-name', message);

const isTotalBelow = (node: Node | null | undefined) => node?.formula === TOTAL_BELOW;
/** Lines that add up others are skipped, so subtotals do not count twice. */
const isTotal = (doc: ParsedDocument, { variables }: Context, node: Node) =>
  isTotalBelow(node) || node.formula.refs.some(ref => (ref === 'sum' || ref === 'avg') && !doc.variables.has(ref) && !variables.has(ref));

interface Totals { lines: Map<number, number[]>; signs: Map<number, '+' | '-'> }
const totals = new WeakMap<ParsedDocument, Totals>();
/** The lines of every `income =`, with the sign that the line before gives them. */
function totalsBelow(doc: ParsedDocument): Totals {
  const known = totals.get(doc);
  if (known) return known;
  const found: Totals = { lines: new Map(), signs: new Map() };
  let current: number[] | null = null, sign: '+' | '-' = '+', hasJoined = false;
  doc.entries.forEach(({ whole, isComment }, i) => {
    const line = doc.lines[i]!;
    if (isTotalBelow(whole)) {
      found.lines.set(i, current = []);
      sign = '+';
      hasJoined = false;
      return;
    }
    if (!line.trim() || HEADING.test(line)) current = null;
    if (!current) return;
    if (!isComment) {
      current.push(i);
      found.signs.set(i, sign);
    }
    // Commenting out a line does not change the sign of the next one, or where the total ends.
    const joined = whole ? whole.joined : withoutSign(withoutComment(line.replace(COMMENT, ''))).joined;
    const isAmount = !!whole || (isComment && (/=\s*\S/.test(line) || AMOUNT.test(line)));
    if (joined || isAmount) sign = joined ?? '+';
    // With a + or - at the end of lines, the first line without one is the last.
    if (joined && isAmount) hasJoined = true;
    else if (isAmount && hasJoined) current = null;
  });
  totals.set(doc, found);
  return found;
}
/** Whether the total above takes this line off, because the line before it ends with a -. */
export const isSubtracted = (doc: ParsedDocument, node: Node, line: number): boolean =>
  doc.entries[line]?.whole === node && totalsBelow(doc).signs.get(line) === '-';

/** The lines that sum and avg use, or that the total of the lines below uses, from top to bottom. */
function linesOfTotal(doc: ParsedDocument, line: number, below: boolean): number[] {
  if (below) return totalsBelow(doc).lines.get(line) ?? [];
  const found: number[] = [];
  let i = line - 1;
  while (i >= 0 && !doc.lines[i]!.trim()) i--;
  for (; i >= 0 && doc.lines[i]!.trim() && !HEADING.test(doc.lines[i]!); i--) found.push(i);
  return found.reverse();
}
const PERIOD_WORDS: [string, RegExp][] = [
  ['month', /maand|month|\b(?:januar|februar|maart|march|april|mei\b|may\b|jun[ei]\b|jul[iy]\b|august|september|o[kc]tober|november|december)/i],
  ['quarter', /kwarta|quarter/i], ['week', /week(?!end)|wekelijks/i], ['year', /jaar|year|annual/i], ['day', /\bper da[gy]\b|dagelijks|daily/i],
];
/** The period a total is for, from its name or else the heading above it: "December" and "costs per month" are a month. */
function periodOfTotal(doc: ParsedDocument, line: number): string | null {
  const find = (text: string) => PERIOD_WORDS.find(([, words]) => words.test(text))?.[0];
  const own = find(doc.lines[line]!.replaceAll('_', ' '));
  if (own) return own;
  for (let i = line - 1; i >= 0; i--) {
    const found = HEADING.test(doc.lines[i]!) && doc.entries[i]!.context === 'text' && find(doc.lines[i]!);
    if (found) return found;
  }
  return null;
}
const AMOUNT = /[€$£]\s?-?\d|\d\s?(?:[€$£]|(?:euros?|eur|dollars?|usd|gbp)(?!\p{L}))|^[^:]*:\s+\d/iu;
/** Lines with an amount that a total does not count, because they could not be read as a calculation. */
export function skippedBy(doc: ParsedDocument, context: Context, node: Node, line: number): number[] {
  const below = isTotalBelow(node);
  if (!node.positional || !isTotal(doc, context, node)) return [];
  return linesOfTotal(doc, line, below).filter(i => doc.entries[i]!.context === 'text' && !doc.entries[i]!.isComment && !doc.entries[i]!.whole && !doc.lines[i]!.includes('{{') && AMOUNT.test(doc.lines[i]!));
}
function linesAbove(doc: ParsedDocument, context: Context, name: string, line: number): Reference | CalcError {
  if (name === 'prev') {
    let i = line - 1;
    while (i >= 0 && !doc.entries[i]!.whole) i--;
    return i < 0 ? new CalcError('nothing-above', 'No result above this line') : { cells: [doc.entries[i]!.whole!], combine: single };
  }
  const cells: Node[] = [], isTakenOff: boolean[] = [];
  for (const i of linesOfTotal(doc, line, name === BELOW)) {
    const { whole } = doc.entries[i]!;
    if (whole && !isTotal(doc, context, whole)) isTakenOff[cells.push(whole) - 1] = name === BELOW && totalsBelow(doc).signs.get(i) === '-';
  }
  if (cells.length) {
    return {
      cells,
      combine(values) {
        const all = context.ops.alignPeriods(values, values.some(context.ops.isPerPeriod) ? periodOfTotal(doc, line) : null);
        return (name === 'avg' ? context.average : context.sum)(all.map((v, i) => (isTakenOff[i] ? context.ops.negate(context.ops.asNumber(v)) : v)));
      },
    };
  }
  return name === BELOW ? new CalcError('syntax', 'Formula is not finished') : new CalcError('nothing-above', `No values above this line for ${name}`);
}

function resolve(doc: ParsedDocument, context: Context, name: string, scope: string | null, line: number): Reference | CalcError {
  if (name === BELOW) return linesAbove(doc, context, name, line);
  // Plain variables are by far the most common, and need none of the work below.
  if (scope === null) {
    const variable = doc.variables.get(name);
    if (variable) return { cells: [variable], combine: single };
  }
  const [path = '', end] = name.split(':'), dot = path.indexOf('.'), key = path.slice(dot + 1);
  const table = dot > 0 ? doc.tables.get(path.slice(0, dot).toLowerCase()) : scope !== null ? doc.tables.get(scope) : undefined;
  if (dot > 0 && !table) return unknown(`Unknown table "${path.slice(0, dot)}"`);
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
    if (!from || !to) return new CalcError('outside-table', table ? `${name} is outside the table` : `Put a table name before the range, such as T1.${name}`);
    for (let r = Math.min(from.r, to.r); r <= Math.max(from.r, to.r); r++) {
      for (let c = Math.min(from.c, to.c); c <= Math.max(from.c, to.c); c++) cells.push(cellAt(r, c));
    }
    return { cells, combine: list };
  }
  if (from) return { cells: [cellAt(from.r, from.c)], combine: single };
  if (dot > 0) {
    const c = table!.rows[0]!.findIndex(header => slug(header.text) === slug(key));
    return c < 0 ? unknown(`Table "${table!.name}" has no cell or column "${key}"`) : { cells: table!.rows.slice(1).map((_, r) => cellAt(r + 1, c)), combine: list };
  }
  const variable = doc.variables.get(key), setting = context.variables.get(key), { ops } = context;
  if (variable) return { cells: [variable], combine: single };
  if (setting) return constant(setting);
  if (LINES_ABOVE.has(key) && scope === null) return linesAbove(doc, context, key, line);
  if (key === 'today') return constant(context.today());
  if (key === 'pi') return constant(ops.number(ops.math.parse('3.1415926535897932384626433832795028841972')));
  if (ops.unitInfo(key)) return constant(ops.inUnit(ops.math.fromNumber(1), key));
  return unknown(CELL_NAME.test(key) ? `${key} is not a cell here. From outside a table, use T1.${key}` : `Unknown name "${key}". Text needs "quotes"`);
}

const isNode = (x: Node | Value): x is Node => 'state' in x;
function valueOf(x: Node | Value): Value {
  if (!isNode(x)) return x;
  return x.error ? fail('dependency', `Depends on ${labelOf(x)}, which has an error`) : x.value;
}

/** Calculates what is left, for at most about the given time. Returns whether everything is done. */
export function calculatePending(doc: ParsedDocument, context: Context, milliseconds = Infinity): boolean {
  const end = milliseconds === Infinity ? Infinity : performance.now() + milliseconds;
  while (doc.calculated < doc.pending.length) {
    calculate(doc, context, doc.pending[doc.calculated++]!, doc.order);
    if (doc.calculated % 50 === 0 && end !== Infinity && performance.now() >= end) break;
  }
  return doc.calculated === doc.pending.length;
}

// An explicit stack instead of recursion, so chains of any length work.
export function calculate(doc: ParsedDocument, context: Context, root: Node, order: Node[] = []): void {
  const stack = root.state === 'new' ? [root] : [];
  while (stack.length) {
    const node = stack[stack.length - 1]!;
    if (node.state === 'new') {
      node.state = 'busy';
      if (node.joined) node.positional = true;
      for (const name of node.formula.refs) {
        const reference = resolve(doc, context, name, node.table, node.line);
        node.references.push(reference);
        if (name === BELOW || (LINES_ABOVE.has(name) && !doc.variables.has(name))) node.positional = true;
        if (!(reference instanceof CalcError)) for (const cell of reference.cells) if (isNode(cell)) node.dependencies.push(cell);
      }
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
      if (node.joined && !totalsBelow(doc).signs.has(node.line)) fail('syntax', 'Formula is not finished');
      const word = node.formula.counted.find(name => doc.variables.has(name) || context.variables.has(name));
      if (word) fail('syntax', `"${word}" is a variable. Write ${word} or the number, not both`);
      node.value = node.formula.run(index => {
        const reference = node.references[index]!;
        if (reference instanceof CalcError) throw reference;
        return reference.combine === single ? valueOf(reference.cells[0]!) : reference.combine(reference.cells.map(valueOf));
      });
    } catch (e) {
      node.error = toCalcError(e);
    }
    node.state = 'done';
    order.push(node);
    stack.pop();
  }
}
