import * as rational from './rational.ts';
import type { Rational } from './rational.ts';

/** A calculated number: a fraction in exact mode, a JavaScript number in fast mode. */
export type Amount = Rational | number;

interface ArithmeticOf<N> {
  parse(source: string): N;
  fromNumber(x: number): N;
  fromExact(x: Rational): N;
  toExact(a: N): Rational;
  toNumber(a: N): number;
  add(a: N, b: N): N;
  multiply(a: N, b: N): N;
  divide(a: N, b: N): N;
  power(a: N, b: N): N;
  compare(a: N, b: N): number;
  isZero(a: N): boolean;
}
export type Arithmetic = ArithmeticOf<Amount>;

const exactMath: ArithmeticOf<Rational> = {
  parse: rational.parse,
  fromNumber: x => rational.parse(String(x)),
  fromExact: x => x,
  toExact: a => a,
  toNumber: rational.toNumber,
  add: rational.add,
  multiply: rational.multiply,
  divide: rational.divide,
  power(a, b) {
    if (rational.isInteger(b)) return rational.power(a, rational.toNumber(b));
    if (b.n * 2n === b.d && a.n >= 0n) return rational.squareRoot(a);
    return rational.parse(String(rational.toNumber(a) ** rational.toNumber(b)));
  },
  compare: rational.compare,
  isZero: a => a.n === 0n,
};

const tidy = (x: number) => (Number.isSafeInteger(x) ? x : +x.toPrecision(14));
const fastMath: ArithmeticOf<number> = {
  parse: Number,
  fromNumber: x => x,
  fromExact: rational.toNumber,
  toExact: x => rational.parse(String(tidy(x))),
  toNumber: x => x,
  // Doubles hold 15 reliable digits. Rounding sums to that removes binary noise, so 0.1 + 0.2 = 0.3.
  add(a, b) {
    const size = Math.max(Math.abs(a), Math.abs(b));
    return size ? +(a + b).toFixed(Math.min(100, Math.max(0, 14 - Math.floor(Math.log10(size))))) : 0;
  },
  multiply: (a, b) => a * b,
  divide: (a, b) => a / b,
  power: (a, b) => a ** b,
  compare: (a, b) => (Math.abs(a - b) <= 1e-13 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : a < b ? -1 : 1),
  isZero: x => x === 0,
};

// Safe because amounts never leave the engine that made them, so the two representations cannot mix.
export const arithmetics = { exact: exactMath as unknown as Arithmetic, fast: fastMath as unknown as Arithmetic };
export type NumberMode = keyof typeof arithmetics;
