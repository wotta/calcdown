import type { BlockData, CalcDocument, Formula, Token } from '../engine.ts';
import { OPERATOR_ALIASES } from '../scanner.ts';
import { CURRENCIES, CURRENCY_SYMBOLS, PERIODS, SECONDS_PER_MONTH, UNIT_DEFINITIONS } from '../units.ts';
import type { ResultValue } from '../values.ts';

export type TableBlock = BlockData & { type: 'table' };
export interface Position { sheet: string; cell: string }

/** The unit and power per dimension: km/h is `{ length: ['km', 1], time: ['h', -1] }`. */
type Units = Record<string, [unit: string, power: number]>;
/** A part of an Excel formula, with what it gives there. The value is NaN when that is not known. */
interface Part { type: 'number'; excel: string; rank: number; value: number; units: Units; percent: boolean; unitOnly?: boolean; empty?: boolean }
interface Range { type: 'range'; excel: string; cells: Part[] }
interface Text { type: 'text'; excel: string }
type Operand = Part | Range | Text;

const SUM = 1, PRODUCT = 2, SINGLE = 3;
const FUNCTIONS = new Map<string, [name: string, calculate: (v: number[]) => number]>([
  ['SUM', ['SUM', v => v.reduce((a, b) => a + b, 0)]],
  ['AVG', ['AVERAGE', v => v.reduce((a, b) => a + b, 0) / v.length]],
  ['MEDIAN', ['MEDIAN', v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; }]],
  ['MIN', ['MIN', v => Math.min(...v)]],
  ['MAX', ['MAX', v => Math.max(...v)]],
]);

class Unsupported extends Error {}
const unsupported = (): never => { throw new Unsupported(); };

const column = (letters: string) => [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export const columnLetters = (index: number): string => (index > 25 ? columnLetters(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));

const single = (excel: string, value: number, units: Units = {}, percent = false): Part => ({ type: 'number', excel, rank: SINGLE, value, units, percent });
const wrap = (part: Part, rank: number) => (part.rank < rank ? `(${part.excel})` : part.excel);
const unitOf = (name: string, power = 1): Units => ({ [(UNIT_DEFINITIONS.get(name) ?? unsupported()).dimension]: [name, power] });
const factor = (name: string) => Number(UNIT_DEFINITIONS.get(name)!.factor);

function scale(part: Part, by: number): Part {
  const close = (x: number) => Math.abs(x - Math.round(x)) < 1e-9 * x;
  if (Math.abs(by - 1) < 1e-12) return part;
  const change = by < 1 && close(1 / by) ? `/${Math.round(1 / by)}` : `*${close(by) ? Math.round(by) : String(by).toUpperCase()}`;
  return { ...part, excel: wrap(part, PRODUCT) + change, rank: PRODUCT, value: part.value * by, unitOnly: false };
}
/** Months as days or days as months, with the average length of a month. */
function exchangePeriod(part: Part, from: 'month' | 'time', to: 'month' | 'time'): Part {
  const { [from]: [name, power] = unsupported(), ...units } = part.units, [other, otherPower] = units[to] ?? [to === 'time' ? 'day' : 'month', 0];
  if (power + otherPower) units[to] = [other, power + otherPower];
  else delete units[to];
  return { ...scale(part, ((factor(name) / factor(other)) * SECONDS_PER_MONTH ** (from === 'month' ? 1 : -1)) ** power), units };
}
/** The same amount in other units: minutes to hours is `/60`. */
function convert(part: Part, units: Units): Part {
  if (part.units.month && units.time && !units.month) part = exchangePeriod(part, 'month', 'time');
  else if (part.units.time && units.month && !units.time) part = exchangePeriod(part, 'time', 'month');
  const dimensions = Object.keys(units);
  if (dimensions.length !== Object.keys(part.units).length || dimensions.some(d => part.units[d]?.[1] !== units[d]![1])) return unsupported();
  return { ...scale(part, dimensions.reduce((n, d) => n * (factor(part.units[d]![0]) / factor(units[d]![0])) ** units[d]![1], 1)), units };
}

/** What a cell holds, or null for a type that Excel calculates with differently. */
function contentOf(value: ResultValue): Omit<Part, 'excel' | 'rank' | 'type'> | null {
  switch (value.type) {
    case 'number': return { value: Number(value.value), units: {}, percent: false };
    case 'percent': return { value: Number(value.value) / 100, units: {}, percent: true };
    case 'money': return UNIT_DEFINITIONS.has(value.currency) ? { value: Number(value.value), units: unitOf(value.currency), percent: false } : null;
    case 'quantity': {
      const units: Units = {};
      for (const [i, side] of value.unit.split('/').entries()) {
        for (const item of side.split('*')) {
          const [name = '', power = '1'] = item.split('^');
          if (name === '1') continue;
          if (!UNIT_DEFINITIONS.has(name)) return null;
          Object.assign(units, unitOf(name, i ? -power : +power));
        }
      }
      return { value: Number(value.value), units, percent: false };
    }
    default: return null;
  }
}

function add(a: Part, b: Part, sign: '+' | '-'): Part {
  const direction = sign === '+' ? 1 : -1;
  // €50 - 20% takes 20% of the €50.
  if (b.percent && !a.percent) return { ...a, excel: `${wrap(a, PRODUCT)}*(1${sign}${wrap(b, PRODUCT)})`, rank: PRODUCT, value: a.value * (1 + direction * b.value), unitOnly: false };
  if (a.empty) a = { ...a, units: b.units, empty: false };
  if (b.empty) b = { ...b, units: a.units };
  b = convert(b, a.units);
  return { ...a, excel: `${a.excel}${sign}${wrap(b, sign === '-' ? PRODUCT : SUM)}`, rank: SUM, value: a.value + direction * b.value, unitOnly: false };
}

/** The unit of a part that has just one, such as `EUR` or `night`. */
function onlyUnit({ units }: Part): string {
  const [first, ...more] = Object.values(units);
  return first?.[1] === 1 && !more.length ? UNIT_DEFINITIONS.get(first[0])!.name : '';
}
function multiply(a: Part, b: Part, sign: '*' | '/'): Part {
  // €90 * 2 nights counts the nights.
  if (sign === '*' && CURRENCIES.has(onlyUnit(a)) && PERIODS.has(onlyUnit(b))) b = { ...b, units: {}, unitOnly: false };
  if (sign === '*' && CURRENCIES.has(onlyUnit(b)) && PERIODS.has(onlyUnit(a))) a = { ...a, units: {}, unitOnly: false };
  const direction = sign === '*' ? 1 : -1, units: Units = { ...a.units };
  let by = 1;
  for (const [dimension, [unit, power]] of Object.entries(b.units)) {
    const [own, ownPower] = units[dimension] ?? [unit, 0], total = ownPower + direction * power;
    by *= (factor(unit) / factor(own)) ** (direction * power);
    if (total) units[dimension] = [own, total];
    else delete units[dimension];
  }
  // In 85 EUR/h the h is a unit, not a number to divide by.
  const excel = b.unitOnly ? a.excel : a.unitOnly && sign === '*' ? b.excel : `${wrap(a, PRODUCT)}${sign}${wrap(b, sign === '/' ? SINGLE : PRODUCT)}`;
  const rank = b.unitOnly ? a.rank : a.unitOnly && sign === '*' ? b.rank : PRODUCT;
  const percent = sign === '/' && a.percent && !b.percent && !Object.keys(b.units).length;
  const result = scale({ type: 'number', excel, rank, value: a.value * b.value ** direction, units, percent, unitOnly: !!a.unitOnly && !!b.unitOnly }, by);
  return (units.month?.[1] ?? 0) * (units.time?.[1] ?? 0) < 0 ? exchangePeriod(result, 'month', 'time') : result;
}

export interface Sheets {
  /** Where the result of each formula is. */
  positions: Map<Formula, Position>;
  variables: Map<string, Formula>;
  tables: readonly TableBlock[];
  /** Sheet names by lowercase table name. */
  tableSheets: Map<string, string>;
}

/**
 * Translates formulas to Excel. Gives null for what Excel can't do or would calculate differently: every translation
 * is also calculated here, and must give the result that the document has.
 */
export function createTranslator(document: CalcDocument, { positions, variables, tables, tableSheets }: Sheets) {
  const { formulas, lines } = document;
  const wholeLines = new Map(formulas.filter(f => f.kind === 'definition' || f.kind === 'line').map(f => [f.line, f]));
  const tokensOf = (formula: Formula) => document.tokens(formula.line).filter(t => t.start >= formula.start && t.end <= formula.end);
  /** `income =` has no formula of its own, as it is the total of the lines below. */
  const isTotalBelow = (formula: Formula) => formula.kind === 'definition' && !formula.source;
  const isTotal = (formula: Formula) => isTotalBelow(formula) || tokensOf(formula).some(t => t.kind === 'function' && /^(sum|avg)$/.test(lines[formula.line]!.slice(t.start, t.end)) && !/^\s*\(/.test(lines[formula.line]!.slice(t.end)));

  function linesAbove(name: string, line: number): Formula[] {
    let i = line - 1;
    if (name === 'prev') {
      while (i >= 0 && !wholeLines.has(i)) i--;
      return i < 0 ? [] : [wholeLines.get(i)!];
    }
    const found: Formula[] = [];
    while (i >= 0 && !lines[i]!.trim()) i--;
    for (; i >= 0 && lines[i]!.trim() && !/^#{1,6}\s/.test(lines[i]!); i--) {
      const formula = wholeLines.get(i);
      if (formula && !isTotal(formula)) found.push(formula);
    }
    return found.reverse();
  }

  function parse(formula: Formula, scope: TableBlock | null, sheet: string, period: string | null = null): Part {
    const line = lines[formula.line]!, tokens: (Token & { text: string })[] = [], dependsOn = new Set(formula.dependsOn);
    let at = formula.start, p = 0;
    for (const token of tokensOf(formula)) {
      if (line.slice(at, token.start).trim()) unsupported();
      const text = line.slice(token.start, token.end);
      tokens.push({ ...token, text: token.kind === 'operator' ? OPERATOR_ALIASES.get(text) ?? text : text });
      at = token.end;
    }
    if (line.slice(at, formula.end).trim()) unsupported();

    const isOperator = (text: string) => tokens[p]?.kind === 'operator' && tokens[p]!.text === text;
    const accept = (text: string) => isOperator(text) && !!++p;
    const need = (text: string) => accept(text) || unsupported();
    const on = (name: string) => (name === sheet ? '' : `'${name}'!`);

    function cellOf(used: Formula): Part {
      const position = positions.get(used), content = used.result.ok ? contentOf(used.result.value) : null;
      return position && content && dependsOn.has(used.id) ? { type: 'number', excel: on(position.sheet) + position.cell, rank: SINGLE, ...content } : unsupported();
    }

    function reference(name: string): Operand {
      const dot = name.indexOf('.'), table = dot > 0 ? tables.find(t => t.name.toLowerCase() === name.slice(0, dot).toLowerCase()) : scope;
      const [key = '', to] = name.slice(dot + 1).split(':');
      if (table) {
        const prefix = on(tableSheets.get(table.name.toLowerCase())!);
        const position = (text: string) => {
          const [, letters = '', row = ''] = /^([A-Za-z]{1,2})(\d+)$/.exec(text) ?? [], r = +row - 1, c = column(letters);
          return letters && table.rows[r] && c < table.rows[0]!.length ? { r, c } : null;
        };
        const range = (r1: number, c1: number, r2: number, c2: number): Range => {
          const cells = table.rows.slice(r1, r2 + 1).flatMap(row => row.slice(c1, c2 + 1)).flatMap(cell => {
            const used = cell.formula === null ? null : formulas[cell.formula]!, content = used?.result.ok && contentOf(used.result.value);
            // Text and empty cells are skipped by Excel too. Dates and such are not.
            if (used && !content && !(used.result.ok && used.result.value.type === 'text')) return unsupported();
            return content ? [{ ...single('', 0), ...content }] : [];
          });
          return { type: 'range', excel: `${prefix}${columnLetters(c1)}${r1 + 1}:${columnLetters(c2)}${r2 + 1}`, cells };
        };
        const from = position(key), end = to === undefined ? null : position(to);
        if (to !== undefined) return from && end ? range(Math.min(from.r, end.r), Math.min(from.c, end.c), Math.max(from.r, end.r), Math.max(from.c, end.c)) : unsupported();
        if (from) {
          const cell = table.rows[from.r]![from.c];
          if (cell && cell.formula !== null) return cellOf(formulas[cell.formula]!);
          return cell?.text ? unsupported() : { ...single(prefix + columnLetters(from.c) + (from.r + 1), 0), empty: true };
        }
        if (dot > 0) {
          const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, '_').replace(/^_|_$/g, ''), index = table.rows[0]!.findIndex(cell => slug(cell.text) === slug(key));
          return index < 0 || table.rows.length < 2 ? unsupported() : range(1, index, table.rows.length - 1, index);
        }
      }
      const variable = dot < 0 && to === undefined ? variables.get(name) : undefined;
      return variable ? cellOf(variable) : unsupported();
    }

    /** `sum`, `avg` or `prev`. */
    function above(name: string, used = linesAbove(name, formula.line)): Part {
      const cells = used.map(cellOf);
      if (!cells.length) return unsupported();
      if (name === 'prev') return cells[0]!;
      const converted = sameKind(cells), parts: string[] = [];
      let first = '', last = -1;
      converted.forEach((part, i) => {
        const row = Number(positions.get(used[i]!)!.cell.slice(1));
        if (part.rank === SINGLE && row === last + 1) parts[parts.length - 1] = `${first}:${part.excel}`;
        else parts.push(first = part.excel);
        last = part.rank === SINGLE ? row : -1;
      });
      // Excel allows 255 arguments.
      return parts.length > 255 ? unsupported() : total(name.toUpperCase(), parts, converted);
    }
    /** The parts in the units of the first one. */
    function sameKind(parts: Part[]): Part[] {
      return parts.map(part => (part.percent === parts[0]!.percent ? convert(part, parts[0]!.units) : unsupported()));
    }
    function total(name: string, excel: string[], parts: Part[]): Part {
      const [excelName, calculate] = FUNCTIONS.get(name) ?? unsupported();
      return parts.length ? single(`${excelName}(${excel.join()})`, calculate(parts.map(x => x.value)), parts[0]!.units, parts[0]!.percent) : unsupported();
    }

    function call(source: string): Part {
      const name = source.toUpperCase(), args: Operand[] = [];
      need('(');
      do args.push(tokens[p]?.kind === 'text' ? { type: 'text', excel: tokens[p++]!.text } : expression(0)); while (accept(',') || accept(';'));
      need(')');
      const [first, criterion, values] = args;
      if (name === 'SUMIF' || name === 'COUNTIF') {
        if (first?.type !== 'range' || !criterion || criterion.type === 'range' || args.length > (name === 'SUMIF' ? 3 : 2) || (values && values.type !== 'range')) return unsupported();
        // Excel reads these characters as patterns and comparisons.
        if (criterion.type === 'text' ? /[*?~<>=]/.test(criterion.excel) : first.cells.some(c => convert(c, criterion.units).rank !== SINGLE)) return unsupported();
        const counted = name === 'SUMIF' ? (values ?? first).cells : [];
        if (sameKind(counted).some(c => c.rank !== SINGLE)) return unsupported();
        return single(`${name}(${args.map(a => a.excel).join()})`, NaN, counted[0]?.units, counted[0]?.percent);
      }
      if (args.some(a => a.type === 'text')) return unsupported();
      if (name === 'ABS' || name === 'SQRT') {
        if (args.length !== 1 || first?.type !== 'number' || (name === 'SQRT' && (Object.keys(first.units).length || first.percent))) return unsupported();
        return { ...first, excel: `${name}(${first.excel})`, rank: SINGLE, value: Math[name === 'ABS' ? 'abs' : 'sqrt'](first.value), unitOnly: false };
      }
      const parts = args.flatMap(a => (a.type === 'range' ? a.cells : [a as Part])), converted = sameKind(parts);
      let next = 0;
      const excel = args.map(a => {
        if (a.type !== 'range') return converted[next++]!.excel;
        // A range can't be converted cell by cell.
        if (converted.slice(next, next += a.cells.length).some(c => c.rank !== SINGLE)) return unsupported();
        return a.excel;
      });
      return total(name, excel, converted);
    }

    const unitAt = (i: number) => {
      const token = tokens[i], name = token && (CURRENCY_SYMBOLS.get(token.text) ?? token.text);
      return token?.kind === 'number' && name && UNIT_DEFINITIONS.has(name) ? name : null;
    };
    function numberAt(i: number): Part {
      const token = tokens[i], result = token?.kind === 'number' && /^\d/.test(token.text) ? document.evaluate(token.text) : null;
      return result?.ok && result.value.type === 'number' ? single(result.value.value, Number(result.value.value)) : unsupported();
    }

    /** What is counted, such as `nights` in `2 nights`, has no meaning in Excel. */
    function skipWord(): void {
      const word = tokens[p]?.kind === 'number' && /^\p{L}/u.test(tokens[p]!.text) ? tokens[p]!.text : null;
      if (word) document.evaluate(`1 ${word}`).ok ? unsupported() : p++;
    }

    function primary(): Operand {
      const token = tokens[p] ?? unsupported();
      if (accept('(')) {
        const inner = expression(0);
        need(')');
        return inner;
      }
      if (token.kind === 'name') return p++, reference(token.text);
      if (token.kind === 'function') {
        p++;
        return isOperator('(') ? call(token.text) : /^(sum|avg|prev)$/.test(token.text) ? above(token.text) : unsupported();
      }
      if (token.kind !== 'number') return unsupported();
      const unit = unitAt(p);
      if (unit && CURRENCY_SYMBOLS.has(token.text)) {
        p += 2;
        const amount = { ...numberAt(p - 1), units: unitOf(unit) };
        skipWord();
        return amount;
      }
      if (unit) return p++, { ...single('1', 1, unitOf(unit)), unitOnly: true };
      const number = numberAt(p++), after = unitAt(p);
      if (after) return p++, { ...number, units: unitOf(after) };
      const amount = accept('%') ? single(`${number.excel}%`, number.value / 100, {}, true) : number;
      skipWord();
      return amount;
    }

    /** What comes after `to`: a unit such as km/h, or %. */
    function conversion(a: Part): Part {
      accept('a');
      if (accept('%')) {
        const share = accept('of') ? multiply(a, numeric(expression(5)), '/') : a;
        return Object.keys(share.units).length ? unsupported() : { ...share, percent: true };
      }
      const units: Units = {};
      for (let sign = 1; ;) {
        const name = unitAt(p++) ?? unsupported(), [[dimension, [, power]] = unsupported()] = Object.entries(unitOf(name, sign));
        if (units[dimension] || isOperator('^')) return unsupported();
        units[dimension] = [name, power];
        if (!(isOperator('/') || isOperator('*')) || !unitAt(p + 1)) return convert(a, units);
        sign = isOperator('/') ? -1 : 1;
        p++;
      }
    }

    const numeric = (operand: Operand): Part => (operand.type === 'number' ? operand : unsupported());
    /** The precedence is that of the parser. What is not here, such as ^ and comparisons, is not translated. */
    function expression(minimum: number): Operand {
      let left: Operand;
      if (accept('-')) {
        const value = numeric(primary());
        left = { ...value, excel: `-${wrap(value, SINGLE)}`, rank: PRODUCT, value: -value.value, unitOnly: false };
      } else left = primary();
      for (;;) {
        const operator = tokens[p]?.kind === 'operator' ? tokens[p]!.text : '';
        const rank = /^(to|in|as)$/.test(operator) ? 5 : /^[-+]$/.test(operator) ? 6 : /^([*/]|of|on|off)$/.test(operator) ? 7 : 0;
        if (rank <= minimum) return left;
        p++;
        const a = numeric(left);
        if (rank === 5) {
          left = conversion(a);
          continue;
        }
        let b = numeric(expression(rank));
        const isRate = () => {
          const unit = isOperator('/') ? unitAt(p + 1) : null, before = tokens[p - 1], sign = tokens[p], after = tokens[p + 1];
          if (!unit) return false;
          return operator === '*' ? PERIODS.has(UNIT_DEFINITIONS.get(unit)!.name) : operator === '/' && before!.kind === 'number' && Object.keys(b.units).length > 0 && ((before!.end === sign!.start && sign!.end === after!.start) || sign!.end - sign!.start > 1);
        };
        while (isRate()) b = multiply(b, numeric((p++, primary())), '/');
        if (operator === '+' || operator === '-') left = add(a, b, operator);
        else if (operator === 'on' || operator === 'off') left = a.percent ? add(b.percent ? unsupported() : b, a, operator === 'on' ? '+' : '-') : unsupported();
        else left = multiply(a, b, operator === '/' ? '/' : '*');
      }
    }

    /** The total of the lines below, for a period when some of them are per month and such. */
    function below(period: string | null): Part {
      const parts = formula.dependsOn.map(id => formulas[id]!), added = parts.filter(part => !part.subtracted);
      const inPeriod = (part: Part) => (period && ['time', 'month'].some(k => part.units[k]?.[1] === -1) ? multiply(part, { ...single('1', 1, unitOf(period)), unitOnly: true }, '*') : part);
      if (!period && added.length) return parts.filter(part => part.subtracted).reduce((sum, part) => add(sum, cellOf(part), '-'), above('sum', added));
      const [first, ...rest] = parts;
      return rest.reduce((sum, part) => add(sum, inPeriod(cellOf(part)), part.subtracted ? '-' : '+'), inPeriod(cellOf(first!)));
    }
    if (isTotalBelow(formula)) return below(period);
    const result = numeric(expression(0));
    return p === tokens.length ? result : unsupported();
  }

  return (formula: Formula, scope: TableBlock | null, sheet: string): string | null => {
    const expected = !formula.literal && formula.result.ok && contentOf(formula.result.value);
    if (!expected) return null;
    // Which period the total is for is not in the document data, so the one that gives the same result is used.
    if (isTotalBelow(formula)) {
      for (const period of [null, ...PERIODS]) {
        const excel = translate(formula, scope, sheet, expected, period);
        if (excel) return excel;
      }
      return null;
    }
    return translate(formula, scope, sheet, expected);
  };

  function translate(formula: Formula, scope: TableBlock | null, sheet: string, expected: NonNullable<ReturnType<typeof contentOf>>, period: string | null = null): string | null {
    try {
      const { excel, value, percent } = convert(parse(formula, scope, sheet, period), expected.units);
      const same = Number.isNaN(value) || Math.abs(value - expected.value) <= 1e-9 * Math.max(1e-6, Math.abs(expected.value));
      // Excel allows 8192 characters.
      // A rate such as 85 EUR/h is a number to fill in, not a formula.
      return !/^[\d.]+$/.test(excel) && same && percent === expected.percent && excel.length <= 8000 ? excel : null;
    } catch (e) {
      if (e instanceof Unsupported) return null;
      throw e;
    }
  }
}
