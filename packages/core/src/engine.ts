import { arithmetics } from './arithmetic.ts';
import type { NumberMode } from './arithmetic.ts';
import { calculate, columnName, readDocument } from './document.ts';
import type { Alignment, Block as InternalBlock, Context, FormulaKind, Node, ParsedDocument } from './document.ts';
import { toCalcError } from './errors.ts';
import type { CalcError, ErrorCode } from './errors.ts';
import { createFunctions } from './functions.ts';
import { createOperations } from './operations.ts';
import { createParser } from './parser.ts';
import { classify, scan } from './scanner.ts';
import type { TokenKind } from './scanner.ts';
import { EMPTY } from './values.ts';
import type { ResultValue } from './values.ts';

export interface EngineOptions {
  /** `exact` (default) calculates with fractions. `fast` uses JavaScript numbers, with about 15 digits. */
  numbers?: NumberMode;
  /** The current time, used for `today`. */
  now?: () => Date;
}

export type Result =
  | { ok: true; value: ResultValue; text: string }
  | { ok: false; error: { code: ErrorCode; message: string } };

/** Lines and positions count from 0. `end` is not included. */
export interface FormulaData {
  id: number;
  kind: FormulaKind;
  /** The variable name for definitions, or a reference such as `costs.B2` for table cells. */
  name: string | null;
  line: number;
  start: number;
  end: number;
  source: string;
  /** True for plain values such as `4` or `€12.50`, which have nothing to calculate. */
  literal: boolean;
  /** Ids of the formulas this one uses directly. */
  dependsOn: number[];
  result: Result;
}

export interface CellData { line: number; start: number; end: number; reference: string; text: string; formula: number | null }
export type BlockData =
  | { type: 'heading'; level: number; start: number; end: number }
  | { type: 'paragraph' | 'list' | 'quote' | 'code' | 'rule' | 'calculation'; start: number; end: number }
  | { type: 'table'; start: number; end: number; name: string; named: boolean; alignments: Alignment[]; rows: CellData[][] };

export interface DocumentData { lines: string[]; blocks: BlockData[]; formulas: FormulaData[] }

export interface Token { start: number; end: number; kind: TokenKind }

export type Renderer<Output, Options = undefined> = (document: CalcDocument, options?: Options) => Output;

/** One calculation in a document. Results are formatted when they are first read. */
export class Formula implements FormulaData {
  readonly #node: Node;
  readonly #context: Context;
  #result: Result | undefined;

  constructor(node: Node, context: Context) {
    this.#node = node;
    this.#context = context;
  }
  get id() { return this.#node.id; }
  get kind() { return this.#node.kind; }
  get name() { return this.#node.kind === 'definition' || this.#node.kind === 'cell' ? this.#node.label : null; }
  get line() { return this.#node.line; }
  get start() { return this.#node.start; }
  get end() { return this.#node.end; }
  get source() { return this.#node.source.trim(); }
  get literal() { return this.#context.parse(this.#node.source).literal; }
  get dependsOn() { return this.#node.dependencies.map(n => n.id); }
  get result(): Result {
    return (this.#result ??= toResult(this.#node, this.#context));
  }
  toJSON(): FormulaData {
    const { id, kind, name, line, start, end, source, literal, dependsOn, result } = this;
    return { id, kind, name, line, start, end, source, literal, dependsOn, result };
  }
}

function toResult({ error, value }: Node, { ops }: Context): Result {
  const failed = ({ code, message }: CalcError): Result => ({ ok: false, error: { code, message } });
  if (error) return failed(error);
  try {
    return { ok: true, value: ops.toData(value), text: ops.format(value) };
  } catch (e) {
    return failed(toCalcError(e)); // Values near the largest possible number can overflow in their display unit.
  }
}

export class CalcDocument {
  readonly lines: readonly string[];
  readonly formulas: readonly Formula[];
  readonly errorCount: number;
  readonly #doc: ParsedDocument;
  readonly #context: Context;
  #byLine: Formula[][] | undefined;

  constructor(source: string, context: Context) {
    const doc = readDocument(source, context);
    for (const node of doc.nodes) calculate(doc, context, node);
    this.#doc = doc;
    this.#context = context;
    this.lines = doc.lines;
    this.formulas = doc.nodes.map(node => new Formula(node, context));
    this.errorCount = doc.nodes.filter(node => node.error).length;
  }

  get blocks(): BlockData[] {
    return this.#doc.blocks.map(toBlockData);
  }
  /** The result of a variable (`total`) or table cell (`costs.B2`). */
  get(name: string): Result | undefined {
    const node = this.#doc.variables.get(name) ?? this.#doc.nodes.find(n => n.kind === 'cell' && n.label.toLowerCase() === name.toLowerCase());
    return node && this.formulas[node.id]!.result;
  }
  /** Calculates a formula with the variables and tables of this document, without changing it. */
  evaluate(formula: string): Result {
    const node: Node = {
      id: -1, kind: 'inline', source: formula, label: 'this formula', table: null, line: this.lines.length, start: 0, end: formula.length,
      state: 'new', value: EMPTY, error: null, dependencies: [], next: 0, circular: false,
    };
    calculate(this.#doc, this.#context, node);
    return toResult(node, this.#context);
  }
  formulasOnLine(line: number): readonly Formula[] {
    if (!this.#byLine) {
      this.#byLine = this.lines.map(() => []);
      for (const formula of this.formulas) this.#byLine[formula.line]!.push(formula);
      for (const formulas of this.#byLine) formulas.sort((a, b) => a.start - b.start);
    }
    return this.#byLine[line] ?? [];
  }
  /** The parts of formulas on a line, for highlighting. */
  tokens(line: number): Token[] {
    const marks = [...this.#doc.marks[line] ?? []].sort((a, b) => a.start - b.start);
    return marks.flatMap(({ start, end }) => scan(this.lines[line]!.slice(start, end)).flatMap((token, i, all) => {
      const kind = classify(all, i, name => this.#doc.variables.has(name)), at = start + token.start;
      return kind ? { start: at, end: at + token.text.length, kind } : [];
    }));
  }
  render<Output, Options>(renderer: Renderer<Output, Options>, options?: Options): Output {
    return renderer(this, options);
  }
  toJSON(): DocumentData {
    return { lines: [...this.lines], blocks: this.blocks, formulas: this.formulas.map(f => f.toJSON()) };
  }
}

function toBlockData(block: InternalBlock): BlockData {
  if (block.type !== 'table') return { ...block };
  const { table, ...rest } = block;
  return {
    ...rest, name: table.name, named: table.named, alignments: table.alignments,
    rows: table.rows.map((row, r) => row.map(({ node, ...cell }, c) => ({ ...cell, reference: `${columnName(c)}${r + 1}`, formula: node?.id ?? null }))),
  };
}

export interface Engine {
  run(source: string): CalcDocument;
  /** Calculates a single formula: `evaluate('20% of 50')`. */
  evaluate(formula: string): Result;
}

export function createEngine({ numbers = 'exact', now = () => new Date() }: EngineOptions = {}): Engine {
  const ops = createOperations(arithmetics[numbers]);
  const { table, sum, average, today } = createFunctions(ops, now);
  const context: Context = { ops, parse: createParser(ops, table), sum, average, today };
  return {
    run: source => new CalcDocument(source, context),
    evaluate: formula => new CalcDocument('', context).evaluate(formula),
  };
}
