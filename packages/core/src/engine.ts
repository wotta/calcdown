import { arithmetics } from './arithmetic.ts';
import type { NumberMode } from './arithmetic.ts';
import { blockOn, calculate, calculatePending, columnName, createNode, isSubtracted, readBlockEntry, readBlocks, readDocument, skippedBy, updateDocument, withoutComment } from './document.ts';
import type { Alignment, Block as InternalBlock, Context, FormulaKind, Node, ParsedDocument } from './document.ts';
import { toCalcError } from './errors.ts';
import type { CalcError, ErrorCode } from './errors.ts';
import { applyExtensions } from './extensions.ts';
import type { BlockOutput, Extension } from './extensions.ts';
import { createFunctions } from './functions.ts';
import type { CalcFunction } from './functions.ts';
import { createLocale } from './locale.ts';
import { createOperations } from './operations.ts';
import { createParser } from './parser.ts';
import { classify } from './scanner.ts';
import type { TokenKind } from './scanner.ts';
import type { ResultValue } from './values.ts';

export interface EngineOptions extends Extension {
  /** Nothing is enabled by default: `extensions: [chart()]`. */
  extensions?: Extension[];
  /** `exact` (default) calculates with fractions. `fast` uses JavaScript numbers, with about 15 digits. */
  numbers?: NumberMode;
  /**
   * How numbers and dates are written, for example `nl-NL`. Defaults to the language of the browser or system.
   * Pass it when others read the document too: `1.200` is a different number in Dutch than in English.
   */
  locale?: string;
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
  /** The variable it defines, or a reference such as `costs.B2` for table cells. */
  name: string | null;
  line: number;
  start: number;
  end: number;
  /** The range including markup: `{{ }}`, or the `=` in a table cell. */
  outerStart: number;
  outerEnd: number;
  source: string;
  /** True for plain values such as `4` or `€12.50`, which have nothing to calculate. */
  literal: boolean;
  /** Ids of the formulas this one uses directly. */
  dependsOn: number[];
  result: Result;
  /** For a total: lines with an amount that are not counted, because they could not be read. Left out when there are none. */
  skipped?: number[];
  /** True when the total above takes this line off, because the line before it ends with a `-`. */
  subtracted?: boolean;
}

export interface CellData { line: number; start: number; end: number; reference: string; text: string; formula: number | null }
export type BlockData =
  | { type: 'heading'; level: number; start: number; end: number }
  | { type: 'paragraph' | 'list' | 'quote' | 'code' | 'rule' | 'calculation' | 'comment'; start: number; end: number }
  | { type: 'table'; start: number; end: number; name: string; named: boolean; alignments: Alignment[]; rows: CellData[][] }
  | { type: 'extension'; name: string; info: string; start: number; end: number };

export type ExtensionResult = ({ ok: true } & BlockOutput) | { ok: false; error: { code: ErrorCode; message: string } };

export interface DocumentData { locale: string; lines: string[]; blocks: BlockData[]; formulas: FormulaData[] }

export interface Token { start: number; end: number; kind: TokenKind }

export type Renderer<Output, Options = undefined> = (document: CalcDocument, options?: Options) => Output;

const results = new WeakMap<Node, Result>();

/** One calculation in a document. */
export class Formula implements FormulaData {
  readonly #node: Node;
  readonly #document: CalcDocument;
  readonly line: number;

  constructor(node: Node, line: number, document: CalcDocument) {
    this.#node = node;
    this.line = line;
    this.#document = document;
  }
  get id() { return this.#document.idOf(this.#node); }
  get kind() { return this.#node.kind; }
  get name() { return this.#node.name; }
  get start() { return this.#node.start; }
  get end() { return this.#node.end; }
  get outerStart() { return this.#node.outerStart; }
  get outerEnd() { return this.#node.outerEnd; }
  get source() { return this.#node.source.trim(); }
  get literal() { return this.#node.formula.literal; }
  get dependsOn() { this.result; return [...new Set(this.#node.dependencies)].map(n => this.#document.idOf(n)); }
  get result(): Result { return this.#document.resultOf(this.#node); }
  get skipped(): number[] { this.result; return this.#document.skippedBy(this.#node, this.line); }
  get subtracted(): boolean { return this.#document.isSubtracted(this.#node, this.line); }
  toJSON(): FormulaData {
    const { id, kind, name, line, start, end, outerStart, outerEnd, source, literal, dependsOn, result, skipped, subtracted } = this;
    return { id, kind, name, line, start, end, outerStart, outerEnd, source, literal, dependsOn, result, ...(skipped.length && { skipped }), ...(subtracted && { subtracted }) };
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

/** Formulas are calculated when their result is first read, so a large document does not have to wait for all of them. */
export class CalcDocument {
  readonly #doc: ParsedDocument;
  readonly #context: Context;
  #formulas: Formula[] | undefined;
  #ids: Map<Node, number> | undefined;

  constructor(source: string, context: Context, previous?: CalcDocument) {
    const reusable = previous && previous.#context === context ? updateDocument(previous.#doc, source, context) : null;
    this.#doc = reusable ?? readDocument(source, context);
    this.#context = context;
  }

  get formulaCount(): number {
    return this.#doc.entries.reduce((n, { nodes }) => n + nodes.length, 0);
  }
  /** Calculates everything first. */
  get errorCount(): number {
    this.calculate();
    return this.#doc.entries.reduce((n, { nodes }) => n + nodes.filter(node => node.error).length, 0);
  }
  /** Calculates what has not been read yet, for about the given number of milliseconds. Returns true when everything is done. */
  calculate(milliseconds?: number): boolean {
    return calculatePending(this.#doc, this.#context, milliseconds);
  }

  get locale(): string { return this.#context.ops.locale.name; }
  get lines(): readonly string[] { return this.#doc.lines; }
  get formulas(): readonly Formula[] {
    return (this.#formulas ??= this.#doc.entries.flatMap((_, line) => this.formulasOnLine(line)));
  }
  get blocks(): BlockData[] {
    return readBlocks(this.#doc, this.#context).map(block => toBlockData(block, node => this.idOf(node)));
  }
  /** The result of a variable (`total`) or table cell (`costs.B2`). */
  get(name: string): Result | undefined {
    const isCell = (node: Node) => node.kind === 'cell' && node.name!.toLowerCase() === name.toLowerCase();
    const node = this.#doc.variables.get(name) ?? this.#doc.entries.flatMap(entry => entry.nodes).find(isCell);
    return node && this.resultOf(node);
  }
  /** Calculates a formula with the variables and tables of this document, without changing it. */
  evaluate(formula: string): Result {
    const node = createNode(this.#context, 'inline', formula, this.lines.length, 0);
    calculate(this.#doc, this.#context, node);
    return toResult(node, this.#context);
  }
  formulasOnLine(line: number): readonly Formula[] {
    const nodes = this.#doc.entries[line]?.nodes ?? [];
    return (nodes.length > 1 ? [...nodes].sort((a, b) => a.start - b.start) : nodes).map(node => new Formula(node, line, this));
  }
  /** Where the comment on a line starts: 0 when all of it is one, or null without a comment. */
  commentStart(line: number): number | null {
    const entry = this.#doc.entries[line], source = this.lines[line] ?? '';
    if (entry?.isComment) return 0;
    const end = entry?.whole ? withoutComment(source).length : source.length;
    return end < source.length && source.slice(end).trim() ? source.indexOf('//', end) : null;
  }
  /** The first lines of blocks that an extension draws. */
  get extensionLines(): number[] {
    if (!this.#context.blocks.size) return [];
    const starts: number[] = [];
    let inside = false;
    this.#doc.entries.forEach((entry, i) => {
      if (entry.context !== 'block') inside = false;
      else if (this.lines[i]!.startsWith('```')) {
        if (!inside) starts.push(i);
        inside = !inside;
      }
    });
    return starts;
  }
  /** Draws the extension block that starts on this line. */
  drawExtension(line: number, width = 480): ExtensionResult {
    const block = blockOn(this.lines[line] ?? '', this.#context), { ops, toValue } = this.#context;
    if (!block) return { ok: false, error: { code: 'argument', message: 'No extension draws this block' } };
    const entries = [], lines = [];
    for (let i = line + 1; i < this.lines.length && !this.lines[i]!.startsWith('```'); i++) {
      if (this.commentStart(i) === 0) continue;
      const formulas = this.formulasOnLine(i), failed = formulas.find(f => !f.result.ok), [formula] = formulas;
      if (failed && !failed.result.ok) return { ok: false, error: failed.result.error };
      if (block.extension.inline) {
        lines.push({ text: this.lines[i]!, formulas: formulas.map(f => ({ start: f.outerStart, end: f.outerEnd, result: f.result })) });
        continue;
      }
      const { key, text } = readBlockEntry(this.lines[i]!, block.extension.textKeys);
      if (text) entries.push({ key, text, result: formula?.result ?? null });
    }
    try {
      return { ok: true, ...block.extension.render({ info: block.info, entries, lines, width, locale: this.locale, format: value => ops.format(toValue(value)) }) };
    } catch (e) {
      return { ok: false, error: { code: 'function', message: (e as Error)?.message ?? String(e) } };
    }
  }
  /** The parts of formulas on a line, for highlighting. */
  tokens(line: number): Token[] {
    const marks = [...this.#doc.entries[line]?.marks ?? []].sort((a, b) => a.start - b.start);
    return marks.flatMap(({ start, end }) => this.#context.ops.locale.scan(this.lines[line]!.slice(start, end)).flatMap((token, i, all) => {
      const kind = classify(all, i, name => this.#doc.variables.has(name) || this.#context.variables.has(name), name => !!this.#context.ops.unitInfo(name)), at = start + token.start;
      return kind ? { start: at, end: at + token.text.length, kind } : [];
    }));
  }
  render<Output, Options>(renderer: Renderer<Output, Options>, options?: Options): Output {
    return renderer(this, options);
  }
  toJSON(): DocumentData {
    return { locale: this.locale, lines: [...this.lines], blocks: this.blocks, formulas: this.formulas.map(f => f.toJSON()) };
  }

  /** @internal */
  idOf(node: Node): number {
    if (!this.#ids) {
      this.#ids = new Map();
      for (const { nodes } of this.#doc.entries) for (const n of [...nodes].sort((a, b) => a.start - b.start)) this.#ids.set(n, this.#ids.size);
    }
    return this.#ids.get(node)!;
  }
  /** @internal */
  skippedBy(node: Node, line: number): number[] {
    return skippedBy(this.#doc, this.#context, node, line);
  }
  /** @internal */
  isSubtracted(node: Node, line: number): boolean {
    return isSubtracted(this.#doc, node, line);
  }
  /** @internal */
  resultOf(node: Node): Result {
    calculate(this.#doc, this.#context, node, this.#doc.order);
    let result = results.get(node);
    if (!result) results.set(node, result = toResult(node, this.#context));
    return result;
  }
}

function toBlockData(block: InternalBlock, idOf: (node: Node) => number): BlockData {
  if (block.type !== 'table') return { ...block };
  const { table, ...rest } = block;
  return {
    ...rest, name: table.name, named: table.named, alignments: table.alignments,
    rows: table.rows.map((row, r) => row.map(({ node, ...cell }, c) => ({ ...cell, reference: `${columnName(c)}${r + 1}`, formula: node && idOf(node) }))),
  };
}

export interface Engine {
  readonly locale: string;
  /** Pass the previous version of the document while someone is typing. Only what changed is then calculated again. */
  run(source: string, previous?: CalcDocument): CalcDocument;
  /** Calculates a single formula: `evaluate('20% of 50')`. */
  evaluate(formula: string): Result;
}

export function createEngine({ numbers = 'exact', locale, now = () => new Date(), extensions = [], ...own }: EngineOptions = {}): Engine {
  const ops = createOperations(arithmetics[numbers], createLocale(locale));
  const { table, sum, average, today } = createFunctions(ops, now, source => parse(source)), functions = new Map<string, CalcFunction | string>(table);
  const parse = createParser(ops, functions);
  const settings = applyExtensions([...extensions, own], ops, functions);
  const context: Context = { ops, parse, sum, average, today, ...settings };
  return {
    locale: ops.locale.name,
    run: (source, previous) => new CalcDocument(source, context, previous),
    evaluate: formula => new CalcDocument('', context).evaluate(formula),
  };
}
