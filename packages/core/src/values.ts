import type { Amount } from './arithmetic.ts';

export type Dimensions = Readonly<Record<string, number>>;

/**
 * Stored in base units (meters, seconds). `units` holds the unit to display per dimension, and `decimals` the most
 * decimals that were written in what it comes from.
 */
export interface NumberValue { t: 'number'; v: Amount; dimensions: Dimensions; units: Readonly<Record<string, string>>; percent: boolean; decimals: number }
export interface TextValue { t: 'text'; v: string }
export interface BooleanValue { t: 'boolean'; v: boolean }
/** Seconds since 1970-01-01, without time zone. */
export interface DateValue { t: 'date'; v: number }
export interface ListValue { t: 'list'; v: Value[] }
export interface EmptyValue { t: 'empty' }
export type Value = NumberValue | TextValue | BooleanValue | DateValue | ListValue | EmptyValue;

export const EMPTY: EmptyValue = { t: 'empty' };
export const text = (v: string): TextValue => ({ t: 'text', v });
export const boolean = (v: boolean): BooleanValue => ({ t: 'boolean', v });
export const list = (v: Value[]): ListValue => ({ t: 'list', v });

/** A result as plain data. Numbers are decimal strings, so no digits get lost. */
export type ResultValue =
  | { type: 'number'; value: string }
  | { type: 'percent'; value: string }
  | { type: 'money'; value: string; currency: string }
  | { type: 'quantity'; value: string; unit: string }
  | { type: 'date'; value: string }
  | { type: 'text'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'list'; value: ResultValue[] }
  | { type: 'empty' };
