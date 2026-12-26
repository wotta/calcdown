import { fail } from './errors.ts';
import { date } from './operations.ts';
import type { Operations } from './operations.ts';
import { EMPTY, list, text } from './values.ts';
import type { Parser } from './parser.ts';
import type { DateValue, NumberValue, Value } from './values.ts';

const DAY = 86400;

export type CalcFunction = (...args: Value[]) => Value;

/** `parse` reads the value in a condition such as ">€10". */
export function createFunctions(ops: Operations, now: () => Date, parse: Parser) {
  const { asNumber, asDate, asList, compare, isComparable, isEqual, format, count } = ops;

  const flat = (values: Value[]): Value[] => values.flatMap(v => (v.t === 'list' ? flat(v.v) : v));
  const numbers = (values: Value[]) => flat(values).filter((v): v is NumberValue => v.t === 'number');
  const comparable = (values: Value[]) => flat(values).filter(v => v.t === 'number' || v.t === 'date');
  const some = <T>(values: T[]) => (values.length ? values : fail('argument', 'Needs at least one number'));
  const sorted = (values: Value[]) => [...values].sort(compare);

  const sum = (values: Value[]): Value => {
    const all = numbers(values);
    return all.length ? all.reduce<Value>((a, b) => ops.add(a, b), all.shift()!) : count(0);
  };
  const average = (values: Value[]): Value => ops.divide(sum(values), count(some(numbers(values)).length));
  /** Like isEqual, but capitals make no difference. */
  const isSame = (a: Value, b: Value) => (a.t === 'text' && b.t === 'text' ? a.v.toLowerCase() === b.v.toLowerCase() : isEqual(a, b));
  /** A mistake such as looking for 10 in a list of prices would otherwise just find nothing. */
  function checkComparable(values: Value[], wanted: Value): void {
    const filled = values.filter(v => v.t !== 'empty'), other = filled.find(v => v.t === wanted.t) ?? filled[0];
    if (!other || filled.some(v => isComparable(v, wanted))) return;
    fail('type', `Can't compare ${ops.describe(other)} with ${ops.describe(wanted)}${other.t === 'number' && wanted.t === 'number' ? '. Write the same unit, as in ">€10"' : ''}`);
  }
  const positions = (values: Value[], accepts: (v: Value) => boolean) => values.flatMap((v, i) => (accepts(v) ? i : []));

  /** The value of a text such as "€10", or the text itself when it is not a plain value. */
  function readValue(source: string): Value {
    const { literal, error, run } = parse(source);
    if (!source) return EMPTY;
    try {
      return literal && !error ? run(() => EMPTY) : text(source);
    } catch {
      return text(source);
    }
  }
  /** Where the values are that equal `wanted`, or that meet a condition such as ">€10" or "<>food". */
  function matches(range: Value | undefined, wanted: Value | undefined): number[] {
    const values = asList(range);
    if (!wanted) return fail('argument', 'Needs a range and what to look for');
    if (wanted.t !== 'text') {
      const found = positions(values, v => isSame(v, wanted));
      if (!found.length && wanted.t === 'number' && values.some(v => v.t === 'number')) checkComparable(values, wanted);
      return found;
    }
    const [, op = '', rest = ''] = /^(<=|>=|<>|!=|==?|<|>)?\s*(.*?)\s*$/s.exec(wanted.v)!, value = readValue(rest);
    if (op[0] === '<' && op !== '<>' || op[0] === '>') {
      checkComparable(values, value);
      const accepts = { '<': (n: number) => n < 0, '<=': (n: number) => n <= 0, '>': (n: number) => n > 0, '>=': (n: number) => n >= 0 }[op]!;
      // Other cells, such as "n/a" in a column of prices, do not count.
      return positions(values, v => v.t === value.t && v.t !== 'empty' && accepts(compare(v, value)));
    }
    const literally = text(op ? rest : wanted.v), equals = (v: Value) => isSame(v, value) || isSame(v, literally);
    const found = positions(values, equals);
    if (!found.length && value.t === 'number' && values.some(v => v.t === 'number')) checkComparable(values, value);
    return op === '<>' || op === '!=' ? positions(values, v => !equals(v)) : found;
  }
  const places = (v: Value | undefined) => (v ? ops.wholeNumber(asNumber(v).v) : 0);
  const today = (): DateValue => {
    const n = now();
    return date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 1000);
  };
  const ofDate = (read: (d: Date) => Value): CalcFunction => d => read(new Date(asDate(d).v * 1000));

  const table: Record<string, CalcFunction> = {
    SUM: (...values) => sum(values),
    AVG: (...values) => average(values),
    MEDIAN: (...values) => {
      const v = sorted(some(numbers(values)));
      return average(v.slice((v.length - 1) >> 1, (v.length >> 1) + 1));
    },
    MIN: (...values) => sorted(some(comparable(values)))[0]!,
    MAX: (...values) => sorted(some(comparable(values))).at(-1)!,
    COUNT: (...values) => count(flat(values).filter(v => v.t !== 'empty').length),
    COUNTIF: (range, wanted) => count(matches(range, wanted).length),
    SUMIF: (range, wanted, values) => sum(matches(range, wanted).map(i => asList(values)[i] ?? EMPTY)),
    LOOKUP: (wanted, range, results, fallback) => {
      const values = asList(range), found = asList(results);
      if (values.length !== found.length) fail('argument', 'Lists have different lengths');
      const i = values.findIndex(v => isSame(v, wanted!));
      if (i >= 0) return found[i]!;
      if (fallback) return fallback;
      if (wanted!.t === 'number') checkComparable(values, wanted!);
      return fail('argument', `Can't find ${wanted!.t === 'text' ? `"${wanted!.v}"` : format(wanted!) || 'an empty value'}`);
    },
    ROUND: (v, n) => ops.round(asNumber(v), places(n), 'nearest'),
    FLOOR: (v, n) => ops.round(asNumber(v), places(n), 'down'),
    CEIL: (v, n) => ops.round(asNumber(v), places(n), 'up'),
    CHANGE: (from, to) => ops.convert(ops.divide(ops.subtract(asNumber(to), asNumber(from)), from!), ops.percentage(ops.math.fromNumber(1))),
    ABS: v => (ops.math.toNumber(asNumber(v).v) < 0 ? ops.negate(asNumber(v)) : v!),
    SQRT: v => ops.power(asNumber(v), ops.number(ops.math.parse('0.5'))),
    MOD: (a, b) => {
      const ratio = ops.divide(asNumber(a), asNumber(b));
      return ops.isPlain(ratio) ? ops.subtract(a!, ops.multiply(b!, ops.round(ratio, 0, 'down'))) : fail('unit-mismatch', 'MOD needs matching units');
    },
    LEN: v => count(v?.t === 'list' ? v.v.length : format(v!).length),
    UPPER: v => text(format(v!).toUpperCase()),
    LOWER: v => text(format(v!).toLowerCase()),
    JOIN: (v, by) => text(asList(v).map(format).join(by ? format(by) : ops.locale.listSeparator)),
    SORT: v => list(sorted(asList(v))),
    UNIQUE: v => list(asList(v).filter((x, i, all) => all.findIndex(other => isEqual(other, x)) === i)),
    ITEM: (v, i) => asList(v)[ops.wholeNumber(asNumber(i).v) - 1] ?? fail('argument', 'No item at that position'),
    TODAY: today,
    YEAR: ofDate(d => count(d.getUTCFullYear())),
    MONTH: ofDate(d => count(d.getUTCMonth() + 1)),
    DAY: ofDate(d => count(d.getUTCDate())),
    WEEKDAY: ofDate(d => text(ops.locale.weekday(d.getTime() / 1000))),
    WORKDAYS: (from, to) => {
      const first = Math.floor(asDate(from).v / DAY), days = Math.floor(asDate(to).v / DAY) - first + 1;
      if (days < 0) fail('argument', 'WORKDAYS needs the earliest date first');
      let n = Math.floor(days / 7) * 5;
      for (let i = 0; i < days % 7; i++) if (new Date((first + i) * DAY * 1000).getUTCDay() % 6) n++;
      return count(n);
    },
  };
  return { table: new Map(Object.entries(table)), sum, average, today };
}
