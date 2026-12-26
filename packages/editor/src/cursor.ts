import type { BlockData, CalcDocument } from '@calcdown/core';
import { functions } from './catalog.ts';

type Table = BlockData & { type: 'table' };
export interface Suggestion {
  label: string;
  /** What is inserted. For a function this is only its name. */
  text: string;
  isFunction?: boolean;
}
/** Where the cursor is. `word` is the name before it that is being typed. */
export interface Place {
  kind: 'formula' | 'start' | 'cell' | 'text';
  word: string;
}
export type Step = { type: 'select'; start: number; end: number } | { type: 'row'; at: number; text: string; cursor: number };

const NAME = /^[\p{L}_][\p{L}\d_]*$/u, WORD = /[\p{L}_][\p{L}\d_]*(?:\.[\p{L}\d_]*)?$/u;
const MOST = 40;

export const isTable = (block: BlockData): block is Table => block.type === 'table';
export const isColumnName = (text: string): boolean => NAME.test(text);

export function lineAt(value: string, position: number): { line: number; start: number } {
  let line = 0, start = 0;
  for (let at = value.indexOf('\n'); at >= 0 && at < position; at = value.indexOf('\n', at + 1)) {
    line++;
    start = at + 1;
  }
  return { line, start };
}

/** The language of the ``` block that a line is in, or null. The line that opens it is not in it. */
export function fenceAt(lines: readonly string[], line: number): string | null {
  let open: string | null = null;
  for (let i = 0; i < line; i++) if (lines[i]!.startsWith('```')) open = open === null ? /^```\s*(\S*)/.exec(lines[i]!)![1]! : null;
  return open;
}

export function placeAt(document: CalcDocument, line: number, column: number): Place {
  const text = document.lines[line] ?? '', before = text.slice(0, column), word = WORD.exec(before)?.[0] ?? '', comment = document.commentStart(line);
  const as = (kind: Place['kind']): Place => ({ kind, word });
  if ((comment !== null && column > comment) || before.startsWith('```')) return as('text');
  if (before.lastIndexOf('{{') > before.lastIndexOf('}}')) return as('formula');
  const fence = fenceAt(document.lines, line);
  if (fence !== null) return as(fence === 'chart' && !/^\s*title:/.test(before) ? 'formula' : 'text');
  if (text.startsWith('|')) return as(/\|\s*=[^|]*$/.test(before) ? 'formula' : 'cell');
  if (/^#{1,6}\s/.test(text) || /^\[[^\]]*\]?$/.test(text)) return as('text');
  if (/(^|[^<>=!])=(?!=)/.test(before) || /[A-Z]{2,}\([^)]*$/.test(before) || /[+*/^(]\s*$/.test(before)) return as('formula');
  if (document.formulasOnLine(line).some(f => column >= f.start && column <= f.end + 1)) return as('formula');
  return as(/^\s*(?:[-*+]\s+)?$/.test(before.slice(0, before.length - word.length)) ? 'start' : 'text');
}

interface Names { variables: { name: string; line: number }[]; columns: string[] }
const known = new WeakMap<CalcDocument, Names>();
function namesIn(document: CalcDocument): Names {
  let names = known.get(document);
  if (names) return names;
  const variables: Names['variables'] = [], columns: string[] = [];
  for (const { kind, name, line } of document.formulas) if (name && kind !== 'cell') variables.push({ name, line });
  for (const block of document.blocks) if (isTable(block) && block.named) for (const { text } of block.rows[0] ?? []) if (NAME.test(text)) columns.push(`${block.name}.${text}`);
  known.set(document, names = { variables, columns });
  return names;
}

/** Names that can be used at the cursor: those that start with what is typed, or all of them, the nearest first. */
export function suggest(document: CalcDocument, line: number, { kind, word }: Place, wantsList = false): Suggestion[] {
  if (kind === 'text' || kind === 'cell' || (kind === 'start' && !word)) return [];
  const { variables, columns } = namesIn(document), toSuggestion = (name: string): Suggestion => ({ label: name, text: name });
  // Lines above come first, as they are usually what a formula is about.
  const distance = (at: number) => (at < line ? line - at : 1e6 + at - line);
  const near = variables.filter(v => v.line !== line).sort((a, b) => distance(a.line) - distance(b.line)).map(v => toSuggestion(v.name));
  const lists = columns.map(toSuggestion), all = [...cellsBeside(document, line), ...(wantsList ? [...lists, ...near] : [...near, ...lists])];
  const start = word.toLowerCase();
  const named = all.filter(({ label, text }) => !start || label.toLowerCase().startsWith(start) || text.toLowerCase().startsWith(start));
  const called = word.length > (kind === 'start' ? 1 : 0) ? functions.filter(f => f.name.toLowerCase().startsWith(start)).map(({ name }) => ({ label: `${name}( )`, text: name, isFunction: true })) : [];
  const found = [...named, ...called].slice(0, MOST);
  return found.length === 1 && found[0]!.text === word ? [] : found;
}

function tableAt(document: CalcDocument, line: number): Table | undefined {
  return document.blocks.filter(isTable).find(table => line >= table.start && line < table.end);
}

/** The other cells on the row of a table, by the name of their column. */
function cellsBeside(document: CalcDocument, line: number): Suggestion[] {
  if (!document.lines[line]?.startsWith('|')) return [];
  const table = tableAt(document, line), row = table?.rows.findIndex(cells => cells[0]?.line === line) ?? -1;
  if (!table || row < 1) return [];
  return table.rows[0]!.flatMap(({ text }, i) => {
    const cell = table.rows[row]![i];
    return !cell || cell.text.startsWith('=') ? [] : { label: text || cell.reference, text: cell.reference };
  });
}

/** Where to go after a cell: the next one to fill in, or a new row after the last one. */
export function nextCell(document: CalcDocument, line: number, column: number): Step | null {
  const table = tableAt(document, line);
  if (!table?.rows.length) return null;
  const { lines } = document, starts = [0];
  for (const text of lines) starts.push(starts.at(-1)! + text.length + 1);
  const index = lines[line]!.startsWith('|') ? lines[line]!.slice(0, column).split('|').length - 2 : -1;
  const next = table.rows.flatMap(cells => cells.map((cell, i) => ({ cell, i }))).find(({ cell, i }) => !cell.text.startsWith('=') && (cell.line > line || (cell.line === line && i > index)));
  if (next) {
    const { cell } = next, text = lines[cell.line]!, at = starts[cell.line]!;
    // An empty cell gets a space on both sides of what is typed.
    const isEmpty = cell.start === cell.end, inside = isEmpty && text.slice(cell.start - 2, cell.start) === '  ' ? cell.start - 1 : cell.start;
    return { type: 'select', start: at + inside, end: at + (isEmpty ? inside : cell.end) };
  }
  const last = table.rows.at(-1)!, count = table.rows.length;
  const cells = table.rows[0]!.map((_, i) => (count > 1 ? nextFormula(last[i]?.text ?? '', count) : '')), first = cells.findIndex(text => !text);
  const before = cells.slice(0, Math.max(0, first)).reduce((n, text) => n + text.length + 3, 0), at = starts[last[0]!.line + (count > 1 ? 1 : 2)]! - 1;
  return { type: 'row', at: Math.min(at, starts.at(-1)! - 1), text: `\n| ${cells.join(' | ')} |`, cursor: 3 + before };
}

/** The formula of a cell for the row below it: `=B2 * C2` becomes `=B3 * C3`. Empty for one that is not about its own row. */
function nextFormula(text: string, row: number): string {
  if (!text.startsWith('=')) return '';
  let isOwn = false;
  const moved = text.replace(/"[^"]*"|(?<![\p{L}\d_.])([A-Z]{1,2})(\d+)(?![\p{L}\d_.(:])/gu, (all: string, column?: string, n?: string) => {
    if (!column || Number(n) !== row) return all;
    isOwn = true;
    return `${column}${row + 1}`;
  });
  return isOwn ? moved : '';
}
