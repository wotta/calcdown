import type { Amount, Arithmetic } from './arithmetic.ts';
import { fail } from './errors.ts';
import type { Locale } from './locale.ts';
import * as rational from './rational.ts';
import type { Rational } from './rational.ts';
import { CURRENCIES, PERIODS, SECONDS_PER_MONTH, UNIT_DEFINITIONS } from './units.ts';
import { boolean, list, text } from './values.ts';
import type { BooleanValue, DateValue, NumberValue, ResultValue, Value } from './values.ts';

const DAY = 86400;

export const date = (seconds: number): DateValue => (Math.abs(seconds) < 8.64e12 ? { t: 'date', v: seconds } : fail('invalid-date', 'Date is out of range'));

export function parseDate(iso: string, source = iso): DateValue {
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(iso) ? date(ms / 1000) : fail('invalid-date', `${source} is not a valid date`);
}

/** Shared by all numbers without a unit, so those can be recognized without looking inside. */
const NONE = {};
function isPlain(q: NumberValue): boolean {
  if (q.dimensions !== NONE) for (const _ in q.dimensions) return false;
  return true;
}
const hasOnly = (q: NumberValue, dimension: string) => q.dimensions[dimension] === 1 && Object.keys(q.dimensions).length === 1;
function sameUnits(a: NumberValue, b: NumberValue): boolean {
  if (a.dimensions === b.dimensions) return true;
  const x = Object.keys(a.dimensions);
  return x.length === Object.keys(b.dimensions).length && x.every(k => a.dimensions[k] === b.dimensions[k]);
}

const ONE = rational.integer(1);
const superscript = (n: number) => String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]!);

export interface Unit { dimension: string; name: string; plural?: string; factor: Amount }

export type Operations = ReturnType<typeof createOperations>;

export function createOperations(math: Arithmetic, locale: Locale) {
  const units = new Map<string, Unit>([...UNIT_DEFINITIONS].map(([alias, u]) => [alias, { dimension: u.dimension, name: u.name, factor: math.parse(u.factor) }]));
  const currencies = new Set(CURRENCIES), rates = new Map<string, Amount>();
  const unit = (name: string) => units.get(name)!;

  const number = (v: Amount, dimensions: NumberValue['dimensions'] = NONE, display: NumberValue['units'] = NONE, percent = false, decimals = 0): NumberValue =>
    typeof v === 'number' && !Number.isFinite(v) ? fail('not-finite', 'Result is not a finite number') : { t: 'number', v, dimensions, units: display, percent, decimals };
  const count = (n: number) => number(math.fromNumber(n));
  const percentage = (v: Amount) => number(v, NONE, NONE, true);

  function factorOf(name: string, power: number): Amount {
    const { factor } = unit(name);
    return power === 1 ? factor : math.power(factor, math.fromNumber(power));
  }
  function inUnit(v: Amount, name: string, power = 1): NumberValue {
    const { dimension } = unit(name);
    return number(math.multiply(v, factorOf(name, power)), { [dimension]: power }, { [dimension]: name });
  }
  /** The amount in its display unit. */
  function amountOf(q: NumberValue): Rational {
    let v = q.v;
    for (const k in q.dimensions) v = math.divide(v, factorOf(q.units[k]!, q.dimensions[k]!));
    return math.toExact(v);
  }
  const currencyOf = (q: NumberValue) => Object.keys(q.dimensions).find(k => q.dimensions[k] === 1 && currencies.has(k));
  /** Money or a number without a unit, so it can be multiplied by a number of anything. */
  const isCountable = (v: Value) => v.t === 'empty' || (v.t === 'number' && Object.keys(v.dimensions).every(k => currencies.has(k) && hasOnly(v, k)));

  /** What a number of things can be multiplied by: also hours, or money per day. In 90 km * 2 hrs the word is probably a mistyped unit. */
  const acceptsCount = (v: Value) => v.t === 'empty' || (v.t === 'number' && Object.keys(v.dimensions).every(k => currencies.has(k) || PERIODS.has(unit(v.units[k]!).name) || (k === 'time' && v.dimensions[k]! > 0)));

  function unitText(q: NumberValue, plural: boolean, skip?: string): string {
    const part = (sign: number) => Object.keys(q.dimensions).filter(k => k !== skip && q.dimensions[k]! * sign > 0).map(k => {
      const { name, plural: many } = unit(q.units[k]!), power = Math.abs(q.dimensions[k]!);
      return (plural && sign > 0 ? many ?? (PERIODS.has(name) ? `${name}s` : name) : name) + (power > 1 ? superscript(power) : '');
    });
    const top = part(1).join('·'), bottom = part(-1).join('/');
    return (top && ' ' + top) + (bottom && '/' + bottom);
  }

  /** Shows two decimals, or as many as were written. Small numbers such as 0.0033 keep two digits that are not zero. */
  function plainNumber(x: Rational, written: number): string {
    const size = Math.abs(rational.toNumber(x)), digits = Math.min(6, Math.max(2, written, size && size < 1 ? Math.ceil(-Math.log10(size)) + 1 : 0));
    return size && (size < 1e-4 || size >= 1e21) ? locale.scientific(rational.toNumber(x)) : locale.number(rational.toFixed(x, digits, 0));
  }
  const isoDate = (d: DateValue) => {
    const iso = new Date(Math.round(d.v) * 1000).toISOString();
    return iso.slice(0, iso.indexOf('T') + (d.v % DAY ? 6 : 0));
  };

  function format(v: Value): string {
    switch (v.t) {
      case 'empty': return '';
      case 'text': return v.v;
      case 'boolean': return String(v.v);
      case 'list': return `[${v.v.map(format).join(locale.listSeparator)}]`;
      case 'date': return locale.date(Math.round(v.v));
    }
    if (v.percent) return locale.percent(rational.toFixed(math.toExact(v.v), 4));
    const amount = amountOf(v), currency = currencyOf(v);
    const tail = unitText(v, rational.compare(amount.n < 0n ? { n: -amount.n, d: amount.d } : amount, ONE) !== 0, currency);
    return (currency ? locale.money(rational.toFixed(amount, locale.moneyDigits(currency)), currency) : plainNumber(amount, v.decimals)) + tail;
  }

  function toData(v: Value): ResultValue {
    switch (v.t) {
      case 'empty': return { type: 'empty' };
      case 'text': return { type: 'text', value: v.v };
      case 'boolean': return { type: 'boolean', value: v.v };
      case 'list': return { type: 'list', value: v.v.map(toData) };
      case 'date': return { type: 'date', value: isoDate(v) };
    }
    if (v.percent) return { type: 'percent', value: rational.toDecimal(rational.multiply(math.toExact(v.v), rational.integer(100))) };
    const amount = amountOf(v), currency = currencyOf(v);
    if (isPlain(v)) return { type: 'number', value: rational.toDecimal(amount) };
    if (currency && hasOnly(v, currency)) return { type: 'money', value: rational.toDecimal(amount, 2), currency };
    const part = (sign: number) => Object.keys(v.dimensions).filter(k => v.dimensions[k]! * sign > 0).map(k => unit(v.units[k]!).name + (Math.abs(v.dimensions[k]!) > 1 ? `^${Math.abs(v.dimensions[k]!)}` : ''));
    return { type: 'quantity', value: rational.toDecimal(amount), unit: [part(1).join('*') || '1', ...part(-1)].join('/') };
  }

  const decimalsOf = (digits: string) => /\.(\d+)$/.exec(digits)?.[1]!.length ?? 0;

  /** The reverse of toData. `readUnit` turns a unit such as `km/h` into a quantity of 1. */
  function fromData(data: ResultValue, readUnit: (unit: string) => Value): Value {
    switch (data.type) {
      case 'empty': return { t: 'empty' };
      case 'text': return text(String(data.value));
      case 'boolean': return boolean(data.value);
      case 'list': return list(data.value.map(item => fromData(item, readUnit)));
      case 'date': {
        const [day = '', time = '00:00'] = data.value.split('T'), [hours = 0, minutes = 0] = time.split(':').map(Number);
        return date(parseDate(day).v + hours * 3600 + minutes * 60);
      }
      case 'number': return number(math.parse(data.value), NONE, NONE, false, decimalsOf(data.value));
      case 'percent': return percentage(math.divide(math.parse(data.value), math.fromNumber(100)));
      case 'money': return units.has(data.currency) ? inUnit(math.parse(data.value), data.currency) : fail('unknown-unit', `Unknown currency "${data.currency}"`);
      case 'quantity': return multiply(number(math.parse(data.value)), readUnit(data.unit));
      default: return fail('argument', 'Unknown type of result');
    }
  }

  function defineUnit(names: string[], base: Value | null): void {
    const [name = '', plural] = names;
    const dimension = base?.t === 'number' && Object.keys(base.dimensions).length === 1 && Object.values(base.dimensions)[0] === 1 ? Object.keys(base.dimensions)[0]! : base ? null : name;
    if (dimension === null) throw new TypeError(`Unit "${name}" needs one other unit, such as "24 piece"`);
    for (const alias of names) units.set(alias, { dimension, name, factor: base?.t === 'number' ? base.v : math.fromNumber(1), ...(plural && { plural }) });
  }
  function setRates(table: Record<string, string | number>): void {
    for (const [code, rate] of Object.entries(table)) {
      if (!/^[A-Z]{3}$/.test(code) || !(Number(rate) > 0)) throw new TypeError(`"${code}: ${rate}" is not a valid exchange rate`);
      if (!currencies.has(code)) {
        currencies.add(code);
        for (const alias of [code, code.toLowerCase()]) units.set(alias, { dimension: code, name: code, factor: math.fromNumber(1) });
      }
      rates.set(code, math.parse(String(rate)));
    }
  }
  /** Exchanges the currency in q for the one in target, when that is all that differs and both have a rate. */
  function exchange(q: NumberValue, target: NumberValue): NumberValue {
    if (!rates.size || sameUnits(q, target)) return q;
    const only = (a: NumberValue, b: NumberValue) => Object.keys(a.dimensions).filter(k => a.dimensions[k] !== b.dimensions[k]);
    const [from, ...more] = only(q, target), [to, ...others] = only(target, q);
    const fromRate = rates.get(from ?? ''), toRate = rates.get(to ?? ''), power = q.dimensions[from ?? ''];
    if (more.length || others.length || !from || !to || !fromRate || !toRate || power !== target.dimensions[to] || to in q.dimensions) return q;
    const rate = math.power(math.divide(toRate, fromRate), math.fromNumber(power!)), { [from]: _, ...rest } = q.dimensions;
    return number(math.multiply(q.v, rate), { ...rest, [to]: power! }, { ...q.units, [to]: to }, false, q.decimals);
  }

  const NAMES = { text: 'text', boolean: 'true/false', date: 'a date', list: 'a list', empty: 'an empty cell' };
  const describe = (v: Value) => (v.t !== 'number' ? NAMES[v.t] : v.percent ? '%' : unitText(v, false).trim() || 'a plain number');

  const expected = (name: string, v: Value | undefined): never => fail('argument', `Expected ${name}${v ? `, got ${describe(v)}` : ''}`);
  const asNumber = (v: Value | undefined): NumberValue => (v?.t === 'number' ? v : expected('a number', v));
  const asDate = (v: Value | undefined): DateValue => (v?.t === 'date' ? v : expected('a date', v));
  const asBoolean = (v: Value | undefined): BooleanValue => (v?.t === 'boolean' ? v : expected('true or false', v));
  const asList = (v: Value | undefined): Value[] => (v?.t === 'list' ? v.v : expected('a list', v));
  function wholeNumber(v: Amount): number {
    const rounded = rational.round(math.toExact(v), 28);
    return rational.isInteger(rounded) ? rational.toNumber(rounded) : fail('argument', 'Expected a whole number');
  }

  function addMonths(from: DateValue, months: number): DateValue {
    const d = new Date(from.v * 1000), day = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + months);
    // 31 January + 1 month becomes the last day of February.
    if (d.getUTCDate() !== day) d.setUTCDate(0);
    return date(d.getTime() / 1000);
  }

  const negate = (q: NumberValue) => number(math.multiply(q.v, math.fromNumber(-1)), q.dimensions, q.units, q.percent, q.decimals);

  function add(a: Value, b: Value): Value {
    if (b.t === 'date') [a, b] = [b, a];
    if (a.t === 'date' && b.t === 'number') {
      if (hasOnly(b, 'month')) return addMonths(a, wholeNumber(b.v));
      return hasOnly(b, 'time') ? date(a.v + math.toNumber(b.v)) : fail('type', 'Add a duration to a date, such as 3 days or 2 months');
    }
    if (a.t !== 'number' || b.t !== 'number') return fail('type', `Can't combine ${describe(a)} and ${describe(b)}. Join text with &`);
    if (b.percent && !a.percent) return number(math.multiply(a.v, math.add(math.fromNumber(1), b.v)), a.dimensions, a.units, false, Math.max(a.decimals, b.decimals));
    b = exchange(b, a);
    return sameUnits(a, b) ? number(math.add(a.v, b.v), a.dimensions, a.units, a.percent, Math.max(a.decimals, b.decimals)) : fail('unit-mismatch', `Can't combine ${describe(a)} and ${describe(b)}`);
  }
  function subtract(a: Value, b: Value): Value {
    if (a.t === 'date' && b.t === 'date') return number(math.fromNumber(a.v - b.v), { time: 1 }, { time: 'day' });
    return b.t === 'number' ? add(a, negate(b)) : fail('type', `Can't subtract ${describe(b)} from ${describe(a)}`);
  }
  /** Expresses months in days, or days in months, with the average length of a month. */
  function exchangePeriod(q: NumberValue, from: 'month' | 'time', to: 'month' | 'time'): NumberValue {
    const { [from]: power = 0, ...others } = q.dimensions, rest: Record<string, number> = others, total = (rest[to] ?? 0) + power;
    if (total) rest[to] = total;
    else delete rest[to];
    const length = math.power(math.fromNumber(SECONDS_PER_MONTH), math.fromNumber(from === 'month' ? power : -power));
    return number(math.multiply(q.v, length), rest, { [to]: to === 'time' ? 'day' : 'month', ...q.units }, q.percent, q.decimals);
  }
  /** €50/week * 2 months has a week and a month that cancel each other out. */
  const cancelPeriods = (q: NumberValue) => ((q.dimensions.month ?? 0) * (q.dimensions.time ?? 0) < 0 ? exchangePeriod(q, 'month', 'time') : q);

  function multiply(a: Value, b: Value): NumberValue {
    const x = asNumber(a), y = asNumber(b);
    return cancelPeriods(number(math.multiply(x.v, y.v), combine(x, y, 1), unitsOf(x, y), false, Math.max(x.decimals, y.decimals)));
  }
  /** Money times a period, such as €90 * 2 nights, counts the nights. Money per night has a unit, so that is not affected. */
  function times(a: Value, b: Value): NumberValue {
    const isMoney = (v: Value) => v.t === 'number' && !isPlain(v) && isCountable(v);
    const counted = (v: Value) => {
      const [unitName, ...more] = v.t === 'number' ? Object.keys(v.dimensions).map(k => units.get(v.units[k]!)?.name) : [];
      return v.t === 'number' && !more.length && PERIODS.has(unitName ?? '') && Object.values(v.dimensions)[0] === 1 ? number(math.fromExact(amountOf(v)), NONE, NONE, false, v.decimals) : v;
    };
    return multiply(isMoney(b) ? counted(a) : a, isMoney(a) ? counted(b) : b);
  }
  function divide(a: Value, b: Value): NumberValue {
    const x = asNumber(a), y = asNumber(b);
    if (math.isZero(y.v)) fail('division-by-zero', 'Division by zero');
    return cancelPeriods(number(math.divide(x.v, y.v), combine(x, y, -1), unitsOf(x, y), x.percent && !y.percent && isPlain(y), Math.max(x.decimals, y.decimals)));
  }
  const unitPower = (p: number) => (Number.isInteger(p) && Math.abs(p) <= 20 ? p : fail('unit-mismatch', 'That gives an impossible unit'));
  const unitsOf = (x: NumberValue, y: NumberValue) => (y.units === NONE ? x.units : x.units === NONE ? y.units : { ...y.units, ...x.units });
  function combine(a: NumberValue, b: NumberValue, sign: number): NumberValue['dimensions'] {
    if (b.dimensions === NONE) return a.dimensions;
    if (a.dimensions === NONE && sign === 1) return b.dimensions;
    const result: Record<string, number> = { ...a.dimensions };
    for (const k in b.dimensions) {
      result[k] = unitPower((result[k] ?? 0) + sign * b.dimensions[k]!);
      if (!result[k]) delete result[k];
    }
    return result;
  }
  function power(a: Value, b: Value): NumberValue {
    const x = asNumber(a), y = asNumber(b), exponent = math.toNumber(y.v), dimensions: Record<string, number> = {};
    if (!isPlain(y)) fail('type', 'Powers need plain numbers');
    if (math.isZero(x.v) && exponent < 0) fail('division-by-zero', 'Division by zero');
    if (exponent) for (const k in x.dimensions) dimensions[k] = unitPower(x.dimensions[k]! * exponent);
    return number(math.power(x.v, y.v), dimensions, x.units, false, x.decimals);
  }

  function compare(a: Value, b: Value): number {
    if (a.t === 'number' && b.t === 'number') b = exchange(b, a);
    if (a.t === 'number' && b.t === 'number' && sameUnits(a, b)) return math.compare(a.v, b.v);
    if (a.t === 'empty' && b.t === 'empty') return 0;
    if (a.t !== b.t || a.t === 'number' || a.t === 'list' || a.t === 'empty') return fail('type', `Can't compare ${describe(a)} with ${describe(b)}`);
    const x = a.v, y = (b as typeof a).v;
    return x === y ? 0 : x < y ? -1 : 1;
  }
  const isComparable = (a: Value, b: Value) => a.t === b.t && (a.t !== 'number' || sameUnits(a, exchange(b as NumberValue, a)));
  const isEqual = (a: Value, b: Value) => isComparable(a, b) && !compare(a, b);

  const operators: Record<string, (a: Value, b: Value) => Value> = {
    '+': add, '-': subtract, '*': times, of: multiply, '/': divide, '^': power,
    '=': (a, b) => boolean(isEqual(a, b)), '==': (a, b) => boolean(isEqual(a, b)),
    '!=': (a, b) => boolean(!isEqual(a, b)), '<>': (a, b) => boolean(!isEqual(a, b)),
    '<': (a, b) => boolean(compare(a, b) < 0), '<=': (a, b) => boolean(compare(a, b) <= 0),
    '>': (a, b) => boolean(compare(a, b) > 0), '>=': (a, b) => boolean(compare(a, b) >= 0),
    '&': (a, b) => text(format(a) + format(b)),
  };
  function fillEmpty(v: Value, other: Value, op: string): Value {
    if (v.t !== 'empty' || op === '&') return v;
    if (other.t === 'text') return text('');
    return other.t !== 'number' || ['*', '/', '^', 'of'].includes(op) ? count(0) : { ...other, v: math.fromNumber(0) };
  }
  function apply(op: string, a: Value, b: Value): Value {
    if (a.t !== 'list' && b.t !== 'list') return operators[op]!(fillEmpty(a, b, op), fillEmpty(b, a, op));
    const size = a.t === 'list' ? a.v.length : (b as { v: Value[] }).v.length;
    if (a.t === 'list' && b.t === 'list' && b.v.length !== size) fail('argument', 'Lists have different lengths');
    return list(Array.from({ length: size }, (_, i) => apply(op, a.t === 'list' ? a.v[i]! : a, b.t === 'list' ? b.v[i]! : b)));
  }

  function convert(v: Value, target: NumberValue): Value {
    if (v.t === 'list') return list(v.v.map(x => convert(x, target)));
    let q = exchange(asNumber(v), target);
    const has = (x: NumberValue, dimension: string) => dimension in x.dimensions;
    if (has(q, 'month') && has(target, 'time') && !has(target, 'month')) q = exchangePeriod(q, 'month', 'time');
    else if (has(q, 'time') && has(target, 'month') && !has(target, 'time')) q = exchangePeriod(q, 'time', 'month');
    // A plain number has no unit yet, so it gets this one: 500 in euro.
    if (isPlain(q) && !q.percent && !isPlain(target)) return number(math.multiply(q.v, target.v), target.dimensions, target.units, false, q.decimals);
    return sameUnits(q, target) ? number(q.v, target.dimensions, target.units, target.percent, q.decimals) : fail('unit-mismatch', `Can't convert ${describe(q)} to ${describe(target)}`);
  }

  /** Whether this is an amount per night, day, week, month, quarter or year. */
  const isPerPeriod = (v: Value): v is NumberValue => v.t === 'number' && ['time', 'month'].some(k => v.dimensions[k] === -1 && PERIODS.has(unit(v.units[k]!).name));
  /** Makes amounts per different periods, or some with and some without a period, fit in one total for the given period. */
  function alignPeriods(values: Value[], period: string | null): Value[] {
    const rates = values.filter(isPerPeriod), [first] = rates, others = values.filter(v => v.t === 'number' && !v.percent && !isPerPeriod(v));
    if (!first) return values;
    const unitOfRate = (v: NumberValue) => unit(v.units[v.dimensions.month === -1 ? 'month' : 'time']!).name;
    const isSame = !others.length && rates.every(v => sameUnits(v, first));
    if (isSame && (!period || rates.every(v => unitOfRate(v) === unitOfRate(first)))) return values;
    if (!period) return fail('unit-mismatch', 'Some amounts are per week, month or year. Put the period of the total in its name or the heading, such as "costs per month"');
    const one = inUnit(math.fromNumber(1), period);
    return values.map(v => {
      if (!isPerPeriod(v)) return v;
      const amount = multiply(v, one);
      return others.length ? amount : { ...divide(amount, one), units: { ...amount.units, ...one.units } };
    });
  }

  function round(q: NumberValue, places: number, mode: rational.RoundingMode): NumberValue {
    if (Math.abs(places) > 100) fail('argument', 'Can round to at most 100 decimals');
    const display = q.percent ? rational.multiply(math.toExact(q.v), rational.integer(100)) : amountOf(q);
    let v = math.fromExact(rational.round(rational.round(display, Math.max(28, places + 1)), places, mode));
    if (q.percent) v = math.divide(v, math.fromNumber(100));
    for (const k in q.dimensions) v = math.multiply(v, factorOf(q.units[k]!, q.dimensions[k]!));
    return number(v, q.dimensions, q.units, q.percent, Math.max(0, places));
  }

  return {
    math, locale, number, count, percentage, inUnit, isPlain, isCountable, acceptsCount, format, toData, describe, asNumber, asDate, asBoolean, asList, wholeNumber,
    add, subtract, multiply, divide, power, negate, compare, isComparable, isEqual, apply, convert, round, alignPeriods, isPerPeriod, decimalsOf,
    fromData, defineUnit, setRates,
    isCurrency: (dimension: string) => currencies.has(dimension),
    unitInfo: (name: string) => units.get(name),
    unitValue: (name: string) => (units.has(name) ? inUnit(math.fromNumber(1), name) : undefined),
  };
}
