import { fail, toCalcError } from './errors.ts';
import type { CalcError } from './errors.ts';
import type { CalcFunction } from './functions.ts';
import type { Locale } from './locale.ts';
import { parseDate } from './operations.ts';
import type { Operations } from './operations.ts';
import { LINES_ABOVE, OPERATOR_ALIASES, PRECEDENCE, RESERVED, SCALES, SOFT_PRECEDENCE } from './scanner.ts';
import { CURRENCY_SYMBOLS, PERIODS } from './units.ts';
import { EMPTY, boolean, list, text } from './values.ts';
import type { NumberValue, Value } from './values.ts';

/** Gives the value of the reference at this position in `refs`. */
type Lookup = (index: number) => Value;
type Expression = (get: Lookup) => Value;

export interface ParsedFormula {
  run: Expression;
  /** Names used in the formula, such as `price`, `B2` or `costs.Total`. */
  refs: string[];
  /** Words that only say what is counted, such as `nights` in `€90 * 2 nights`. */
  counted: string[];
  /** A plain value such as 4, €12.50 or 24 h. */
  literal: boolean;
  error?: CalcError;
}

export type Parser = (source: string) => ParsedFormula;

export function createParser(ops: Operations, functions: Map<string, CalcFunction | string>, locale = ops.locale): Parser {
  const cache = new Map<string, ParsedFormula>();
  return source => {
    let result = cache.get(source);
    if (!result) {
      try {
        result = parse(source, ops, functions, locale);
      } catch (e) {
        const error = toCalcError(e);
        result = { refs: [], counted: [], literal: false, error, run: () => { throw error; } };
      }
      if (cache.size > 1e5) cache.clear();
      cache.set(source, result);
    }
    return result;
  };
}

function parse(source: string, ops: Operations, functions: Map<string, CalcFunction | string>, locale: Locale): ParsedFormula {
  const { math, asBoolean, asNumber, inUnit } = ops;
  const tokens = locale.scan(locale.ungroup(source)).filter(t => t.kind !== 'space').map(t => (t.kind === 'operator' ? { ...t, text: OPERATOR_ALIASES.get(t.text) ?? t.text } : t)), refs: string[] = [], counted: string[] = [];
  /** Numbers with a word that is not a unit. Only multiplying and dividing accept them. */
  const words = new Map<Expression, string>();
  let p = 0;

  const is = (s: string, i = p) => tokens[i]?.text === s;
  const isKind = (kind: string, i = p) => tokens[i]?.kind === kind;
  const accept = (s: string) => is(s) && !!++p;
  const unexpected = (): never => fail('syntax', !tokens[p] ? 'Formula is not finished' : is(locale.wrongDecimal) ? `Unexpected "${locale.wrongDecimal}". Decimals use a ${locale.decimalName}` : `Unexpected "${tokens[p]!.text}"`);
  const need = (s: string) => accept(s) || unexpected();
  const unitAt = (i: number) => {
    const s = tokens[i]?.text ?? '', name = CURRENCY_SYMBOLS.get(s) ?? s;
    return ops.unitInfo(name) ? name : undefined;
  };
  const exponent = () => (is('^') && /^\d+$/.test(tokens[p + 1]?.text ?? '') ? +tokens[(p += 2) - 1]!.text : 1);
  function amount(digits: string) {
    const scale = isKind('name') && SCALES.get(tokens[p]!.text), v = math.parse(locale.toDecimal(digits));
    return scale ? (p++, math.multiply(v, math.fromNumber(scale))) : v;
  }
  function items(close: string): Expression[] {
    const out: Expression[] = [];
    if (accept(close)) return out;
    do out.push(expression(0)); while (accept(',') || accept(';'));
    need(close);
    return out;
  }

  function conversionTarget(): NumberValue {
    if (accept('%')) return ops.percentage(math.fromNumber(1));
    let unit = ops.count(1), divide = false;
    do {
      const name = unitAt(p) ?? fail('unknown-unit', `Unknown unit "${tokens[p]?.text ?? ''}"`);
      p++;
      const next = inUnit(math.fromNumber(1), name, exponent());
      unit = divide ? ops.divide(unit, next) : ops.multiply(unit, next);
      divide = is('/');
    } while ((is('/') || is('*')) && unitAt(p + 1) && ++p);
    return unit;
  }

  function quantity(digits: string): Value {
    const v = amount(digits);
    // Also 5 €, but not when the sign belongs to a next amount.
    let unit = isKind('name') || (CURRENCY_SYMBOLS.has(tokens[p]?.text ?? '') && !isKind('number', p + 1)) ? unitAt(p) : undefined;
    if (!unit) return ops.number(v);
    p++;
    let total: Value = inUnit(v, unit, exponent());
    // Combined values such as 2 h 30 min: each next unit must be a smaller one of the same kind.
    while (isKind('number')) {
      const next = unitAt(p + 1), current = ops.unitInfo(unit)!, smaller = next && ops.unitInfo(next)!;
      if (!next || !smaller || smaller.dimension !== current.dimension || math.compare(smaller.factor, current.factor) >= 0) break;
      total = ops.add(total, inUnit(math.parse(locale.toDecimal(tokens[p]!.text)), next));
      unit = next;
      p += 2;
    }
    return total;
  }

  function primary(): Expression {
    const token = tokens[p] ?? unexpected(), s = token.text;
    const constant = (value: Value): Expression => () => value;
    p++;
    if (token.kind === 'number') {
      const value = quantity(s), amount = constant(value), word = tokens[p]?.text ?? '';
      if (isKind('name') && value.t === 'number' && ops.isPlain(value) && !is('(', p + 1) && ![PRECEDENCE, SOFT_PRECEDENCE, RESERVED, LINES_ABOVE].some(known => known.has(word))) {
        p++;
        counted.push(word);
        words.set(amount, word);
      }
      return amount;
    }
    if (token.kind === 'date') return constant(parseDate(locale.toIsoDate(s), s));
    if (token.kind === 'text') return constant(text(s.slice(1, -1)));
    const currency = CURRENCY_SYMBOLS.get(s);
    if (currency) {
      const negative = is('-') && isKind('number', p + 1) && !!++p; // €-12, as Dutch notation has it.
      const value = inUnit(isKind('number') ? amount(tokens[p++]!.text) : fail('syntax', `Expected an amount after ${s}`), currency);
      return constant(negative ? ops.negate(value) : value);
    }
    if (s === 'true' || s === 'false') return constant(boolean(s === 'true'));
    if (s === '(') {
      const inner = expression(0);
      need(')');
      return inner;
    }
    if (s === '[') {
      const all = items(']');
      return get => list(all.map(e => e(get)));
    }
    if (token.kind !== 'name' || PRECEDENCE.has(s)) {
      p--;
      unexpected();
    }
    if (accept('(')) return call(s, items(')'));
    const index = refs.push(s) - 1;
    return get => get(index);
  }

  function call(source: string, args: Expression[]): Expression {
    let name = source.toUpperCase(), fn = functions.get(name);
    // Another name for a function, such as SOM for SUM. An alias can point to an alias, but not in circles.
    for (let i = 0; typeof fn === 'string' && i < 5; i++) fn = functions.get(name = fn);
    if (name === 'IF') {
      const [condition, yes, no] = args;
      if (!condition || !yes) return fail('argument', 'IF needs a condition and a value');
      return get => (asBoolean(condition(get)).v ? yes(get) : no ? no(get) : EMPTY);
    }
    if (typeof fn !== 'function') return fail('unknown-function', `Unknown function ${source}`);
    const known = fn;
    return get => known(...args.map(e => e(get)));
  }

  function unary(): Expression {
    if (accept('-')) {
      const e = expression(8), minusOne = ops.count(-1);
      return get => ops.apply('*', e(get), minusOne);
    }
    if (accept('not')) {
      const e = expression(3);
      return get => boolean(!asBoolean(e(get)).v);
    }
    let e = primary();
    while (accept('%')) {
      const inner = withoutWord(e), hundred = math.fromNumber(100);
      e = get => {
        const q = asNumber(inner(get));
        return ops.isPlain(q) ? ops.percentage(math.divide(q.v, hundred)) : fail('type', 'A percentage needs a plain number');
      };
    }
    return e;
  }

  function conversion(value: Expression): Expression {
    if (is('a') && is('%', p + 1)) p++;
    const target = conversionTarget(), whole = target.percent && accept('of') ? expression(5) : null;
    return get => ops.convert(whole ? ops.apply('/', value(get), whole(get)) : value(get), target);
  }

  const unknownUnit = (word: string) => fail('unknown-unit', `Unknown unit "${word}"`);
  function withoutWord(e: Expression): Expression {
    const word = words.get(e);
    return word === undefined ? e : unknownUnit(word);
  }
  const expression = (minimum: number): Expression => withoutWord(operand(minimum));

  /** Like an expression, but it can be a number with a word that is not a unit. */
  function operand(minimum: number): Expression {
    let left = unary();
    for (;;) {
      const word = isKind('text') ? '' : tokens[p]?.text ?? '', rank = PRECEDENCE.get(word) ?? SOFT_PRECEDENCE.get(word) ?? 0, op = OPERATOR_ALIASES.get(word) ?? word, a = left;
      if (rank <= minimum) return left;
      p++;
      const isProduct = op === '*' || op === '/' || op === 'of';
      if (!isProduct) withoutWord(a);
      if (rank === 5) {
        left = conversion(a);
        continue;
      }
      let b = (isProduct ? operand : expression)(op === '^' ? rank - 1 : rank);
      // In 2 nights * €90/night the price is per night, not the total.
      while (op === '*' && (is('/') || is('per')) && !words.has(b) && PERIODS.has(ops.unitInfo(tokens[p + 1]?.text ?? '')?.name ?? '')) {
        p++;
        const price = b, period = primary();
        b = get => ops.apply('/', price(get), period(get));
      }
      const right = b, wordA = words.get(a), wordB = words.get(right);
      if (wordA ?? wordB) {
        // €90 * 2 nights is clear, but in 90 km * 2 hrs the word is probably a mistyped unit.
        const accepts = (value: Value, word: string | undefined) => word === undefined || ops.isCountable(value) || unknownUnit(word);
        left = get => {
          const x = a(get), y = right(get);
          accepts(x, wordB);
          accepts(y, wordA);
          return ops.apply(op, x, y);
        };
        continue;
      }
      if (op === 'and') left = get => boolean(asBoolean(a(get)).v && asBoolean(right(get)).v);
      else if (op === 'or') left = get => boolean(asBoolean(a(get)).v || asBoolean(right(get)).v);
      else if (op === 'on' || op === 'off') {
        left = get => {
          const part = asNumber(a(get));
          return part.percent ? ops.apply(op === 'on' ? '+' : '-', right(get), part) : fail('type', `Put a percentage before "${op}", such as 20% ${op} €50`);
        };
      } else left = get => ops.apply(op, a(get), right(get));
    }
  }

  const run = expression(0);
  if (tokens[p]) unexpected();
  const literal = !refs.length && tokens.every((t, i) =>
    t.kind === 'name' ? !!ops.unitInfo(t.text) || SCALES.has(t.text) || t.text === 'true' || t.text === 'false'
    : t.kind !== 'operator' || t.text === '%' || CURRENCY_SYMBOLS.has(t.text) || (t.text === '-' && (!i || (i === 1 && CURRENCY_SYMBOLS.has(tokens[0]!.text)))));
  return { run, refs, counted, literal };
}
