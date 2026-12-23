import { CURRENCY_SYMBOLS, UNIT_DEFINITIONS } from './units.ts';

export interface RawToken { kind: 'space' | 'date' | 'number' | 'text' | 'name' | 'operator' | 'unknown'; text: string; start: number }

const KINDS = ['space', 'date', 'number', 'text', 'name', 'operator', 'unknown'] as const;
const TOKEN = /(\s+)|(\d{4}-\d\d-\d\d)|(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)|("[^"]*")|([\p{L}_][\p{L}\d_]*(?:\.[\p{L}_][\p{L}\d_]*)?(?::[A-Za-z]{1,2}\d+)?)|(==|!=|<>|<=|>=|[-+*/^%&=<>()[\],;€$£])|([^])/gu;

export const scan = (source: string): RawToken[] =>
  Array.from(source.matchAll(TOKEN), m => ({ kind: KINDS[m.slice(1).findIndex(g => g !== undefined)]!, text: m[0], start: m.index }));

export const PRECEDENCE = new Map(Object.entries({
  or: 1, and: 2, '=': 3, '==': 3, '!=': 3, '<>': 3, '<': 3, '<=': 3, '>': 3, '>=': 3, '&': 4, to: 5, in: 5, '+': 6, '-': 6, '*': 7, '/': 7, of: 7, '^': 9,
}));
// Operators only after a value, so they stay available as variable names.
export const SOFT_PRECEDENCE = new Map([['as', 5], ['on', 7], ['off', 7]]);
export const SCALES = new Map([['k', 1e3], ['M', 1e6], ['million', 1e6], ['billion', 1e9]]);
export const RESERVED = new Set(['or', 'and', 'to', 'in', 'of', 'not', 'true', 'false', 'today']);
/** Names that refer to the lines above. */
export const LINES_ABOVE = new Set(['sum', 'avg', 'prev']);

export type TokenKind = 'number' | 'text' | 'function' | 'name' | 'operator';

export function classify(tokens: RawToken[], index: number, isVariable: (name: string) => boolean): TokenKind | null {
  const { kind, text } = tokens[index]!;
  if (kind === 'space' || kind === 'unknown') return null;
  if (kind === 'date' || CURRENCY_SYMBOLS.has(text)) return 'number';
  if (kind !== 'name') return kind;
  if (tokens[index + 1]?.text === '(') return 'function';
  if (RESERVED.has(text)) return 'operator';
  if (isVariable(text)) return 'name';
  if (LINES_ABOVE.has(text)) return 'function';
  if (SOFT_PRECEDENCE.has(text) || (text === 'a' && tokens[index + 2]?.text === '%')) return 'operator';
  return UNIT_DEFINITIONS.has(text) || SCALES.has(text) ? 'number' : 'name';
}
