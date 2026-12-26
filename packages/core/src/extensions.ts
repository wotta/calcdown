import type { Result } from './engine.ts';
import type { CalcFunction } from './functions.ts';
import { CalcError, toCalcError } from './errors.ts';
import { createLocale } from './locale.ts';
import type { Operations } from './operations.ts';
import { createParser } from './parser.ts';
import type { Parser } from './parser.ts';
import type { ResultValue, Value } from './values.ts';

/** What an own function may return. `{ type: 'money', value: 4.95, currency: 'EUR' }`, or simply a number, text or boolean. */
export type FunctionResult = number | string | boolean | ResultValue | { type: 'number' | 'percent' | 'money' | 'quantity'; value: number; currency?: string; unit?: string };
/** Must give the same result for the same arguments, because results are reused. */
export type CustomFunction = (...args: ResultValue[]) => FunctionResult;

export interface BlockEntry {
  /** The word before the colon, in `Total: costs.Total`. */
  key: string | null;
  text: string;
  /** Null for keys that are plain text. */
  result: Result | null;
}
/** A line of a block, with the formulas between `{{ }}` in it. `end` is not included. */
export interface BlockLine {
  text: string;
  formulas: { start: number; end: number; result: Result }[];
}
export interface BlockInput {
  /** What follows the block name, such as `bar` in ```` ```chart bar ````. */
  info: string;
  entries: BlockEntry[];
  /** For blocks with `inline`. */
  lines: BlockLine[];
  /** The available width in pixels. */
  width: number;
  locale: string;
  format(value: ResultValue): string;
}
export interface BlockOutput {
  /** Is used as it is, so escape text from the document. */
  html: string;
  /** Used in Markdown output. The block is left out without it. */
  markdown?: string;
  /** For a drawing that takes time to make. When this is done, `render` gives the result. Until then the editor keeps the drawing it had. */
  pending?: Promise<void>;
}
export interface BlockExtension {
  /** Keys with plain text instead of a formula, such as `title`. */
  textKeys?: string[];
  /**
   * The lines are text in another language, with formulas only between `{{ }}`. They come in `lines` instead of `entries`.
   * Directly after a letter, digit or `{` it is no formula, so the other language can use `name{{text}}` itself.
   */
  inline?: boolean;
  /** Throw an Error to show its message to the user. */
  render(block: BlockInput): BlockOutput;
}

/** Formulas in settings always use a decimal point, whatever the locale of the document is. */
export interface Extension {
  /** Own functions, or another name for an existing one: `{ SOM: 'SUM' }`. */
  functions?: Record<string, CustomFunction | string>;
  /** `{ 'box, boxes': '24 piece' }`. Use null for a unit that is not based on another: `{ 'piece, pieces': null }`. */
  units?: Record<string, string | null>;
  /** `{ vat: '21%', price: '€12.50' }`. A document can define the same name itself, which then counts. */
  variables?: Record<string, string | number | ResultValue>;
  /** How much of each currency has the same value: `{ EUR: 1, USD: '1.08' }`. Without rates, currencies cannot be combined. */
  rates?: Record<string, string | number>;
  /** Fenced blocks to draw, by name: ```` ```chart ````. */
  blocks?: Record<string, BlockExtension>;
}

export interface Settings {
  variables: Map<string, Value>;
  blocks: Map<string, BlockExtension>;
  toValue(input: FunctionResult): Value;
}

const NAME = /^[\p{L}_][\p{L}\d_]*$/u;
function checkName(name: string, kind: string): string {
  if (!NAME.test(name)) throw new TypeError(`"${name}" is not a valid name for a ${kind}`);
  return name;
}

export function applyExtensions(extensions: Extension[], ops: Operations, functions: Map<string, CalcFunction | string>): Settings {
  const settings: Settings = { variables: new Map(), blocks: new Map(), toValue };
  let parser: Parser | undefined;

  function evaluate(formula: string, where: string): Value {
    parser ??= createParser(ops, functions, createLocale('en-US'));
    const { run, refs } = parser(formula);
    try {
      return run(index => {
        const name = refs[index]!, value = settings.variables.get(name) ?? ops.unitValue(name);
        if (!value) throw new CalcError('unknown-name', `Unknown name "${name}"`);
        return value;
      });
    } catch (e) {
      throw new TypeError(`${where}: ${toCalcError(e).message}`);
    }
  }
  function toValue(input: FunctionResult): Value {
    if (typeof input === 'number') return ops.count(input);
    if (typeof input === 'string') return { t: 'text', v: input };
    if (typeof input === 'boolean') return { t: 'boolean', v: input };
    const data = 'value' in input && typeof input.value === 'number' ? { ...input, value: String(input.value) } : input;
    return ops.fromData(data as ResultValue, unit => evaluate(unit.startsWith('1/') ? unit : `1 ${unit}`, `Unit "${unit}"`));
  }

  for (const { units = {}, rates, functions: own = {}, blocks = {} } of extensions) {
    for (const [key, definition] of Object.entries(units)) {
      const names = key.split(',').map(name => checkName(name.trim(), 'unit'));
      ops.defineUnit(names, definition === null ? null : evaluate(definition, `Unit "${key}"`));
    }
    if (rates) ops.setRates(rates);
    for (const [key, fn] of Object.entries(own)) {
      const name = checkName(key, 'function').toUpperCase();
      functions.set(name, typeof fn === 'string' ? fn.toUpperCase() : (...args) => {
        try {
          return toValue(fn(...args.map(ops.toData)));
        } catch (e) {
          throw e instanceof CalcError ? e : new CalcError('function', `${name}: ${e instanceof Error ? e.message : String(e)}`);
        }
      });
    }
    for (const [name, block] of Object.entries(blocks)) settings.blocks.set(name.toLowerCase(), block);
  }
  for (const { variables = {} } of extensions) {
    for (const [name, value] of Object.entries(variables)) {
      settings.variables.set(checkName(name, 'variable'), typeof value === 'string' ? evaluate(value, `Variable "${name}"`) : toValue(value));
    }
  }
  return settings;
}
