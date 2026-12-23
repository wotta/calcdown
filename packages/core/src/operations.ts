import type { Amount, Arithmetic } from './arithmetic.ts';
import { fail } from './errors.ts';
import * as rational from './rational.ts';
import type { Rational } from './rational.ts';
import { CURRENCIES, UNIT_DEFINITIONS } from './units.ts';
import { boolean, list, text } from './values.ts';
import type { BooleanValue, DateValue, NumberValue, ResultValue, Value } from './values.ts';

const DAY = 86400;

export const date = (seconds: number): DateValue => (Math.abs(seconds) < 8.64e12 ? { t: 'date', v: seconds } : fail('invalid-date', 'Date is out of range'));

export function parseDate(source: string): DateValue {
  const ms = Date.parse(source);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(source) ? date(ms / 1000) : fail('invalid-date', `${source} is not a valid date`);
}

const isPlain = (q: NumberValue) => !Object.keys(q.dimensions).length;
const hasOnly = (q: NumberValue, dimension: string) => q.dimensions[dimension] === 1 && Object.keys(q.dimensions).length === 1;
function sameUnits(a: NumberValue, b: NumberValue): boolean {
  const x = Object.keys(a.dimensions);
  return x.length === Object.keys(b.dimensions).length && x.every(k => a.dimensions[k] === b.dimensions[k]);
}

const ONE = rational.integer(1);
const superscript = (n: number) => String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]!);

function group(number: string): string {
  const [whole = '', fraction] = number.split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, ',') + (fraction ? `.${fraction}` : '');
}
function plainNumber(x: Rational): string {
  const size = Math.abs(rational.toNumber(x));
  return size && (size < 1e-4 || size >= 1e21) ? String(+rational.toNumber(x).toPrecision(6)) : group(rational.toFixed(x, 6, 0));
}

export type Operations = ReturnType<typeof createOperations>;

export function createOperations(math: Arithmetic) {
  const units = new Map([...UNIT_DEFINITIONS].map(([alias, u]) => [alias, { dimension: u.dimension, name: u.name, factor: math.parse(u.factor) }]));
  const unit = (name: string) => units.get(name)!;

  const number = (v: Amount, dimensions: NumberValue['dimensions'] = {}, display: NumberValue['units'] = {}, percent = false): NumberValue =>
    typeof v === 'number' && !Number.isFinite(v) ? fail('not-finite', 'Result is not a finite number') : { t: 'number', v, dimensions, units: display, percent };
  const count = (n: number) => number(math.fromNumber(n));
  const percentage = (v: Amount) => number(v, {}, {}, true);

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
  const currencyOf = (q: NumberValue) => Object.keys(q.dimensions).find(k => q.dimensions[k] === 1 && CURRENCIES.has(k));

  function unitText(q: NumberValue, plural: boolean, skip?: string): string {
    const part = (sign: number) => Object.keys(q.dimensions).filter(k => k !== skip && q.dimensions[k]! * sign > 0).map(k => {
      const { name } = unit(q.units[k]!), power = Math.abs(q.dimensions[k]!);
      return name + (plural && sign > 0 && /^(day|week|month|year)$/.test(name) ? 's' : '') + (power > 1 ? superscript(power) : '');
    });
    const top = part(1).join('·'), bottom = part(-1).join('/');
    return (top && ' ' + top) + (bottom && '/' + bottom);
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
      case 'list': return `[${v.v.map(format).join(', ')}]`;
      case 'date': return `${new Date(v.v * 1000).toUTCString().slice(0, 3)} ${isoDate(v).replace('T', ' ')}`;
    }
    if (v.percent) return group(rational.toFixed(rational.multiply(math.toExact(v.v), rational.integer(100)), 2, 0)) + '%';
    const amount = amountOf(v), currency = currencyOf(v);
    const tail = unitText(v, rational.compare(amount.n < 0n ? { n: -amount.n, d: amount.d } : amount, ONE) !== 0, currency);
    if (!currency) return plainNumber(amount) + tail;
    const digits = group(rational.toFixed(amount, 2));
    return (digits.startsWith('-') ? '-' : '') + CURRENCIES.get(currency) + digits.replace('-', '') + tail;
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

  const negate = (q: NumberValue) => number(math.multiply(q.v, math.fromNumber(-1)), q.dimensions, q.units, q.percent);

  function add(a: Value, b: Value): Value {
    if (b.t === 'date') [a, b] = [b, a];
    if (a.t === 'date' && b.t === 'number') {
      if (hasOnly(b, 'month')) return addMonths(a, wholeNumber(b.v));
      return hasOnly(b, 'time') ? date(a.v + math.toNumber(b.v)) : fail('type', 'Add a duration to a date, such as 3 days or 2 months');
    }
    if (a.t !== 'number' || b.t !== 'number') return fail('type', `Can't combine ${describe(a)} and ${describe(b)}. Join text with &`);
    if (b.percent && !a.percent) return number(math.multiply(a.v, math.add(math.fromNumber(1), b.v)), a.dimensions, a.units);
    return sameUnits(a, b) ? number(math.add(a.v, b.v), a.dimensions, a.units, a.percent) : fail('unit-mismatch', `Can't combine ${describe(a)} and ${describe(b)}`);
  }
  function subtract(a: Value, b: Value): Value {
    if (a.t === 'date' && b.t === 'date') return number(math.fromNumber(a.v - b.v), { time: 1 }, { time: 'day' });
    return b.t === 'number' ? add(a, negate(b)) : fail('type', `Can't subtract ${describe(b)} from ${describe(a)}`);
  }
  function multiply(a: Value, b: Value): NumberValue {
    const x = asNumber(a), y = asNumber(b);
    return number(math.multiply(x.v, y.v), combine(x, y, 1), { ...y.units, ...x.units });
  }
  function divide(a: Value, b: Value): NumberValue {
    const x = asNumber(a), y = asNumber(b);
    if (math.isZero(y.v)) fail('division-by-zero', 'Division by zero');
    return number(math.divide(x.v, y.v), combine(x, y, -1), { ...y.units, ...x.units }, x.percent && !y.percent && isPlain(y));
  }
  const unitPower = (p: number) => (Number.isInteger(p) && Math.abs(p) <= 20 ? p : fail('unit-mismatch', 'That gives an impossible unit'));
  function combine(a: NumberValue, b: NumberValue, sign: number) {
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
    return number(math.power(x.v, y.v), dimensions, x.units);
  }

  function compare(a: Value, b: Value): number {
    if (a.t === 'number' && b.t === 'number' && sameUnits(a, b)) return math.compare(a.v, b.v);
    if (a.t === 'empty' && b.t === 'empty') return 0;
    if (a.t !== b.t || a.t === 'number' || a.t === 'list' || a.t === 'empty') return fail('type', `Can't compare ${describe(a)} with ${describe(b)}`);
    const x = a.v, y = (b as typeof a).v;
    return x === y ? 0 : x < y ? -1 : 1;
  }
  const isEqual = (a: Value, b: Value) => a.t === b.t && (a.t !== 'number' || sameUnits(a, b as NumberValue)) && !compare(a, b);

  const operators: Record<string, (a: Value, b: Value) => Value> = {
    '+': add, '-': subtract, '*': multiply, of: multiply, '/': divide, '^': power,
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
    const q = asNumber(v);
    return sameUnits(q, target) ? number(q.v, target.dimensions, target.units, target.percent) : fail('unit-mismatch', `Can't convert ${describe(q)} to ${describe(target)}`);
  }

  function round(q: NumberValue, places: number, mode: rational.RoundingMode): NumberValue {
    if (Math.abs(places) > 100) fail('argument', 'Can round to at most 100 decimals');
    const display = q.percent ? rational.multiply(math.toExact(q.v), rational.integer(100)) : amountOf(q);
    let v = math.fromExact(rational.round(rational.round(display, Math.max(28, places + 1)), places, mode));
    if (q.percent) v = math.divide(v, math.fromNumber(100));
    for (const k in q.dimensions) v = math.multiply(v, factorOf(q.units[k]!, q.dimensions[k]!));
    return number(v, q.dimensions, q.units, q.percent);
  }

  return {
    math, number, count, percentage, inUnit, isPlain, format, toData, describe, asNumber, asDate, asBoolean, asList, wholeNumber,
    add, subtract, multiply, divide, power, negate, compare, isEqual, apply, convert, round,
    unitInfo: (name: string) => units.get(name),
  };
}
