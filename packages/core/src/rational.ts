import { fail } from './errors.ts';

/** An exact fraction n / d with d > 0. It is not always reduced. */
export interface Rational { readonly n: bigint; readonly d: bigint }

const DIGITS = 40;
const MAX_DENOMINATOR = 1n << 256n;
const MAX_VALUE = 10n ** 308n;

const powers: bigint[] = [];
export const pow10 = (e: number): bigint => (powers[e] ??= 10n ** BigInt(e));
const abs = (x: bigint) => (x < 0n ? -x : x);
const bits = (x: bigint) => abs(x).toString(16).length * 4;

const divideRounded = (n: bigint, d: bigint) => (n < 0n ? -((-n * 2n + d) / (d * 2n)) : (n * 2n + d) / (d * 2n));

// Fractions stay exact until the denominator gets huge, then they are rounded to 40 digits.
// Reducing them first would keep a few more exact, but makes long chains of divisions about five times slower.
function make(n: bigint, d: bigint): Rational {
  if (d > MAX_DENOMINATOR) {
    const places = Math.max(0, DIGITS - Math.floor((bits(n) - bits(d)) * Math.LOG10E * Math.LN2));
    return { n: divideRounded(n * pow10(places), d), d: pow10(places) };
  }
  if (abs(n) > MAX_VALUE && abs(n) > MAX_VALUE * d) fail('not-finite', 'Result is not a finite number');
  return { n, d };
}

export const ZERO: Rational = { n: 0n, d: 1n };
export const integer = (n: bigint | number): Rational => ({ n: BigInt(n), d: 1n });

export function parse(source: string): Rational {
  // Nearly every number looks like this.
  if (/^\d{1,300}$/.test(source)) return { n: BigInt(source), d: 1n };
  const [, sign, whole = '', fraction = '', exponent = '0'] = /^(-?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(source) ?? fail('not-finite', 'Result is not a finite number');
  const digits = BigInt(sign + (whole + fraction || '0')), places = fraction.length - Number(exponent);
  if (!digits || places > 1000) return ZERO;
  if (places < -308) fail('not-finite', 'Result is not a finite number');
  return places > 0 ? make(digits, pow10(places)) : make(digits * pow10(-places), 1n);
}

export function add(a: Rational, b: Rational): Rational {
  if (a.d === b.d) return make(a.n + b.n, a.d);
  if (a.d % b.d === 0n) return make(a.n + b.n * (a.d / b.d), a.d);
  if (b.d % a.d === 0n) return make(a.n * (b.d / a.d) + b.n, b.d);
  return make(a.n * b.d + b.n * a.d, a.d * b.d);
}
export const multiply = (a: Rational, b: Rational): Rational => make(a.n * b.n, a.d * b.d);
export const divide = (a: Rational, b: Rational): Rational => (b.n < 0n ? make(-a.n * b.d, a.d * -b.n) : make(a.n * b.d, a.d * b.n));
export const isInteger = (a: Rational): boolean => a.n % a.d === 0n;

// Values that were rounded to 40 digits can miss their true value slightly, so differences beyond 30 digits are ignored.
export function compare(a: Rational, b: Rational): number {
  const x = a.n * b.d, y = b.n * a.d, difference = x - y;
  return !difference || abs(difference) * pow10(30) < abs(x) ? 0 : difference < 0n ? -1 : 1;
}

export function toNumber({ n, d }: Rational): number {
  const excess = Math.max(bits(n), bits(d)) - 1000;
  return excess > 0 ? Number(n >> BigInt(excess)) / Number(d >> BigInt(excess)) : Number(n) / Number(d);
}

export function power(a: Rational, exponent: number): Rational {
  if (Math.abs(exponent) * Math.abs(Math.log2(Math.abs(toNumber(a)) || 1)) > 1100) {
    return exponent > 0 === abs(a.n) > a.d ? fail('not-finite', 'Result is not a finite number') : ZERO;
  }
  let result = integer(1), base = exponent < 0 ? divide(result, a) : a;
  for (let e = Math.abs(exponent); e; e = Math.floor(e / 2)) {
    if (e % 2) result = multiply(result, base);
    if (e > 1) base = multiply(base, base);
  }
  return result;
}

function integerRoot(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(bits(n) / 2) + 1);
  for (;;) {
    const next = (x + n / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}
export function squareRoot({ n, d }: Rational): Rational {
  const root = integerRoot(n * d);
  return root * root === n * d ? make(root, d) : make(integerRoot(n * d * pow10(DIGITS * 2)), d * pow10(DIGITS));
}

export type RoundingMode = 'nearest' | 'down' | 'up';
/** Rounds to a number of decimals. Halves go away from zero. */
export function round(a: Rational, places: number, mode: RoundingMode = 'nearest'): Rational {
  const scale = pow10(Math.abs(places)), n = places < 0 ? a.n : a.n * scale, d = places < 0 ? a.d * scale : a.d;
  const floor = (x: bigint) => x / d - (x < 0n && x % d ? 1n : 0n);
  const rounded = mode === 'nearest' ? divideRounded(n, d) : mode === 'down' ? floor(n) : -floor(-n);
  return places < 0 ? { n: rounded * scale, d: 1n } : { n: rounded, d: scale };
}

/** Plain decimal notation, for example -1234.50. */
export function toFixed(a: Rational, places: number, minimum = places): string {
  const { n } = round(a, places), digits = abs(n).toString().padStart(places + 1, '0'), split = digits.length - places;
  let fraction = digits.slice(split);
  while (fraction.length > minimum && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  return (n < 0n ? '-' : '') + digits.slice(0, split) + (fraction && '.' + fraction);
}

/** Up to 34 significant digits, without trailing zeros. */
export function toDecimal(a: Rational, minimum = 0): string {
  const size = Math.ceil((bits(a.n) - bits(a.d)) * Math.LOG10E * Math.LN2);
  return toFixed(a, Math.max(minimum, Math.min(400, 34 - size)), minimum);
}
