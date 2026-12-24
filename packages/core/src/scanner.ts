import type { RawToken } from './locale.ts';
import { CURRENCY_SYMBOLS } from './units.ts';

export const PRECEDENCE = new Map(Object.entries({
  or: 1, and: 2, '=': 3, '==': 3, '!=': 3, '<>': 3, '<': 3, '<=': 3, '>': 3, '>=': 3, '&': 4, to: 5, in: 5, '+': 6, '-': 6, '*': 7, '/': 7, of: 7, '^': 9,
}));
// Operators only after a value, so they stay available as variable names.
export const SOFT_PRECEDENCE = new Map([['as', 5], ['plus', 6], ['minus', 6], ['on', 7], ['off', 7], ['van', 7], ['per', 7], ['times', 7], ['x', 7], ['at', 7], ['à', 7], ['@', 7]]);
export const OPERATOR_ALIASES = new Map([['plus', '+'], ['minus', '-'], ['van', 'of'], ['per', '/'], ['times', '*'], ['x', '*'], ['at', '*'], ['à', '*'], ['@', '*'], ['×', '*'], ['÷', '/'], ['−', '-']]);
export const SCALES = new Map([['k', 1e3], ['M', 1e6], ['million', 1e6], ['billion', 1e9]]);
export const RESERVED = new Set(['or', 'and', 'to', 'in', 'of', 'not', 'true', 'false', 'today']);
/** Names that refer to the lines above. */
export const LINES_ABOVE = new Set(['sum', 'avg', 'prev']);

export type TokenKind = 'number' | 'text' | 'function' | 'name' | 'operator';

export function classify(tokens: RawToken[], index: number, isVariable: (name: string) => boolean, isUnit: (name: string) => boolean): TokenKind | null {
  const { kind, text } = tokens[index]!;
  if (kind === 'space' || kind === 'unknown') return null;
  if (kind === 'date' || CURRENCY_SYMBOLS.has(text)) return 'number';
  if (kind !== 'name') return kind;
  if (tokens[index + 1]?.text === '(') return 'function';
  if (RESERVED.has(text)) return 'operator';
  const previous = tokens[index - 1]?.kind === 'space' ? index - 2 : index - 1, before = tokens[previous];
  const followsValue = before && (/^[)\]%€$£]$/.test(before.text) || (before.kind !== 'operator' && (before.kind !== 'name' || classify(tokens, previous, isVariable, isUnit) !== 'operator')));
  // After a value these are operators for the parser, also when a variable has the same name.
  if (isVariable(text) && !(SOFT_PRECEDENCE.has(text) && followsValue)) return 'name';
  if (LINES_ABOVE.has(text)) return 'function';
  if ((SOFT_PRECEDENCE.has(text) && followsValue) || (text === 'a' && tokens[index + 2]?.text === '%')) return 'operator';
  // A word after a number is a unit, or what is counted: 2 nights.
  return isUnit(text) || SCALES.has(text) || before?.kind === 'number' || before?.text === '%' ? 'number' : 'name';
}
