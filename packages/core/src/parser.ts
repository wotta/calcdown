import { fail, toCalcError } from './errors.ts';
import type { CalcError } from './errors.ts';
import type { CalcFunction } from './functions.ts';
import type { Locale, RawToken } from './locale.ts';
import { parseDate } from './operations.ts';
import type { Operations } from './operations.ts';
import { LINES_ABOVE, OPERATOR_ALIASES, PRECEDENCE, RESERVED, SCALES, SOFT_PRECEDENCE } from './scanner.ts';
import { CURRENCY_SYMBOLS, PERIODS, UNIT_DEFINITIONS } from './units.ts';
import { EMPTY, boolean, list, text } from './values.ts';
import type { NumberValue, Value } from './values.ts';

const hasMeaning = (word: string) => PRECEDENCE.has(word) || SOFT_PRECEDENCE.has(word) || RESERVED.has(word) || LINES_ABOVE.has(word) || SCALES.has(word);

/** Gives the value of the reference at this position in `refs`. */
type Lookup = (index: number) => Value;
type Expression = (get: Lookup) => Value;

export interface ParsedFormula {
  run: Expression;
  /** Names used in the formula, such as `price`, `B2` or `costs.Total`. */
  refs: string[];
  /** Words that only say what is counted, such as `nights` in `€90 * 2 nights`. */
  counted: string[];
  /** Has words that describe an amount or percentage, such as `vat` in `+ 21% vat`. */
  described: boolean;
  /** A plain value such as 4, €12.50 or 24 h. */
  literal: boolean;
  error?: CalcError;
}

export type Parser = (source: string) => ParsedFormula;

const PER_LETTER = new Map([['d', 'day'], ['w', 'week'], ['m', 'month'], ['q', 'quarter'], ['y', 'year'], ['j', 'year']]);
const isTight = (a: RawToken | undefined, b: RawToken | undefined) => !!a && !!b && a.start + a.text.length === b.start;

/** Rewrites other ways to write something: `p/m` is per month, and `m2` and `m²` are `m^2`. */
function normalize(all: RawToken[], source: string): RawToken[] {
  for (const token of all) if (token.kind === 'operator') token.text = OPERATOR_ALIASES.get(token.text) ?? token.text;
  if (!/[²³]|p\/[a-z]|m[23]|ft[23]/.test(source)) return all;
  const out: RawToken[] = [], at = (i: number) => all[i]?.text ?? '';
  for (let i = 0; i < all.length; i++) {
    const token = all[i]!, { kind, text, start } = token, period = PER_LETTER.get(at(i + 2));
    const power = (n: string) => out.push({ kind: 'operator', text: '^', start }, { kind: 'number', text: n, start });
    const [, length, exponent] = /^([a-z]+)([23])$/.exec(text) ?? [];
    if (i && text === 'p' && at(i + 1) === '/' && period && isTight(token, all[i + 1]) && isTight(all[i + 1], all[i + 2])) {
      out.push({ kind: 'operator', text: '/', start }, { kind: 'name', text: period, start: start + 1 });
      i += 2;
    } else if (/^[²³]$/.test(text) && isTight(all[i - 1], token)) power(text === '²' ? '2' : '3');
    // m2 can also be a variable or a cell, but not in these places.
    else if (length && exponent && UNIT_DEFINITIONS.get(length)?.dimension === 'length' && (all[i - 1]?.kind === 'number' || /^(to|in)$/.test(at(i - 1)) || (/^(\/|per)$/.test(at(i - 1)) && all[i - 2]?.kind === 'number'))) {
      out.push({ kind, text: length, start });
      power(exponent);
    } else out.push(token);
  }
  return out;
}

/** Everything is made once per engine. `tokens`, `p` and the other variables below belong to the formula that is being read. */
export function createParser(ops: Operations, functions: Map<string, CalcFunction | string>, locale = ops.locale): Parser {
  const { math, asBoolean, asNumber, inUnit } = ops;
  let tokens: RawToken[] = [], refs: string[] = [], counted: string[] = [], described = false, p = 0;
  /** Numbers with a word that is not a unit. Only multiplying and dividing accept them, unless they are money or a percentage: + 21% vat. */
  const words = new Map<Expression, { word: string; anywhere: boolean }>();
  /** Amounts with a unit, such as 95 km. */
  const amounts = new Set<Expression>();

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
    const value = readQuantity(digits);
    return value.t === 'number' ? { ...value, decimals: ops.decimalsOf(locale.toDecimal(digits)) } : value;
  }
  function readQuantity(digits: string): Value {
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

  const isPlainNumber = (value: Value) => value.t === 'number' && ops.isPlain(value);
  function amountOf(value: Value): Expression {
    const amount: Expression = () => value;
    if (!isPlainNumber(value)) amounts.add(amount);
    return amount;
  }
  /** Reads the word after a number, if there is one that has no other meaning. */
  function withWord(e: Expression, anywhere: boolean): Expression {
    const word = tokens[p]?.text ?? '';
    if (!isKind('name') || is('(', p + 1) || unitAt(p) || hasMeaning(word) || (word === 'a' && is('%', p + 1))) return e;
    p++;
    if (anywhere) described = true;
    else counted.push(word);
    words.set(e, { word, anywhere });
    return e;
  }

  function primary(): Expression {
    const token = tokens[p] ?? unexpected(), s = token.text;
    const constant = (value: Value): Expression => () => value;
    p++;
    if (token.kind === 'number') {
      const value = quantity(s), isMoney = ops.isCountable(value) && !isPlainNumber(value);
      return isPlainNumber(value) || isMoney ? withWord(amountOf(value), isMoney) : amountOf(value);
    }
    if (token.kind === 'date') return constant(parseDate(locale.toIsoDate(s), s));
    if (token.kind === 'text') return constant(text(s.slice(1, -1)));
    const currency = CURRENCY_SYMBOLS.get(s);
    if (currency) {
      const negative = is('-') && isKind('number', p + 1) && !!++p; // €-12, as Dutch notation has it.
      const value = inUnit(isKind('number') ? amount(tokens[p++]!.text) : fail('syntax', `Expected an amount after ${s}`), currency);
      return withWord(amountOf(negative ? ops.negate(value) : value), true);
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
    let e = primary(), isPercentage = false;
    while (accept('%')) {
      isPercentage = true;
      const inner = withoutWord(e), hundred = math.fromNumber(100);
      e = get => {
        const q = asNumber(inner(get));
        return ops.isPlain(q) ? { ...ops.percentage(math.divide(q.v, hundred)), decimals: q.decimals } : fail('type', 'A percentage needs a plain number');
      };
    }
    return isPercentage ? withWord(e, true) : e;
  }

  function conversion(value: Expression): Expression {
    if (is('a') && is('%', p + 1)) p++;
    const target = conversionTarget(), whole = target.percent && accept('of') ? expression(5) : null;
    return get => ops.convert(whole ? ops.apply('/', value(get), whole(get)) : value(get), target);
  }

  const unknownUnit = (word: string) => fail('unknown-unit', `Unknown unit "${word}"`);
  function withoutWord(e: Expression): Expression {
    const { word, anywhere } = words.get(e) ?? {};
    return word === undefined ? e : anywhere ? fail('syntax', `Unexpected "${word}"`) : unknownUnit(word);
  }
  const expression = (minimum: number): Expression => withoutWord(operand(minimum));

  const checkWord = (e: Expression, isProduct: boolean, isSum: boolean) => isProduct || (isSum && words.get(e)?.anywhere) || withoutWord(e);
  function countOf(e: Expression): string | undefined {
    const known = words.get(e);
    return known?.anywhere ? undefined : known?.word;
  }
  // In 2 nights * €90/night the price is per night, not the total.
  // And in 850 km / 95 km/h the last part is a speed.
  function isRate(op: string, e: Expression): boolean {
    if (!is('/') && !is('per')) return false;
    const unit = ops.unitInfo(tokens[p + 1]?.text ?? '');
    if (!unit || words.has(e)) return false;
    return op === '*' ? PERIODS.has(unit.name) : op === '/' && amounts.has(e) && (is('per') || (isTight(tokens[p - 1], tokens[p]) && isTight(tokens[p], tokens[p + 1])));
  }

  /** Like an expression, but it can be a number with a word that is not a unit. */
  function operand(minimum: number): Expression {
    let left = unary();
    for (;;) {
      const word = isKind('text') ? '' : tokens[p]?.text ?? '', rank = PRECEDENCE.get(word) ?? SOFT_PRECEDENCE.get(word) ?? 0, op = OPERATOR_ALIASES.get(word) ?? word, a = left;
      if (rank <= minimum) return left;
      p++;
      const isProduct = op === '*' || op === '/' || op === 'of', isSum = op === '+' || op === '-';
      checkWord(a, isProduct, isSum);
      const isPrice = word === 'at' || word === 'à';
      if (isPrice && !isKind('number') && !CURRENCY_SYMBOLS.has(tokens[p]?.text ?? '')) unexpected();
      if (rank === 5) {
        left = conversion(a);
        continue;
      }
      let b = (isProduct || isSum ? operand : expression)(op === '^' ? rank - 1 : rank);
      checkWord(b, isProduct, isSum);
      while (isRate(op, b)) {
        p++;
        const price = b, unit = expression(8);
        b = get => ops.apply('/', price(get), unit(get));
        amounts.add(b);
      }
      const right = b, wordA = countOf(a), wordB = countOf(right);
      if (isPrice) {
        left = get => {
          const price = right(get), plain = asNumber(price);
          if (!Object.keys(plain.dimensions).some(k => ops.isCurrency(k))) fail('type', `Put a price after "${word}", such as 3 ${word} €5`);
          return ops.apply(op, a(get), price);
        };
        continue;
      }
      if (wordA ?? wordB) {
        const accepts = (value: Value, word: string | undefined) => word === undefined || ops.acceptsCount(value) || unknownUnit(word);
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

  function parse(source: string): ParsedFormula {
    tokens = normalize(locale.scan(locale.ungroup(source), false), source);
    refs = [];
    counted = [];
    described = false;
    p = 0;
    words.clear();
    amounts.clear();
    const run = expression(0);
    if (tokens[p]) unexpected();
    const literal = !refs.length && tokens.every((t, i) =>
      t.kind === 'name' ? !!ops.unitInfo(t.text) || SCALES.has(t.text) || t.text === 'true' || t.text === 'false'
      : t.kind !== 'operator' || t.text === '%' || CURRENCY_SYMBOLS.has(t.text) || (t.text === '-' && (!i || (i === 1 && CURRENCY_SYMBOLS.has(tokens[0]!.text)))));
    return { run, refs, counted, described, literal };
  }

  const cache = new Map<string, ParsedFormula>();
  return source => {
    let result = cache.get(source);
    if (!result) {
      try {
        result = parse(source);
      } catch (e) {
        const error = toCalcError(e);
        result = { refs: [], counted: [], described: false, literal: false, error, run: () => { throw error; } };
      }
      if (cache.size > 1e5) cache.clear();
      cache.set(source, result);
    }
    return result;
  };
}
