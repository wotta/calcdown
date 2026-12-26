import type { CalcDocument } from '@calcdown/core';

export interface FunctionInfo { group: string; name: string; description: string; args: string[] }

const list = (group: string, ...items: [name: string, description: string, ...args: string[]][]): FunctionInfo[] =>
  items.map(([name, description, ...args]) => ({ group, name, description, args }));

export const functions: readonly FunctionInfo[] = [
  ...list('Totals',
    ['SUM', 'Adds everything up', 'values'],
    ['AVG', 'The average', 'values'],
    ['MIN', 'The lowest', 'values'],
    ['MAX', 'The highest', 'values'],
    ['MEDIAN', 'The middle one', 'values'],
    ['COUNT', 'How many are filled in', 'values'],
    ['SUMIF', 'Adds up the rows that match', 'range', '"text"', 'amounts'],
    ['COUNTIF', 'How many rows match', 'range', '"text"']),
  ...list('Find and choose',
    ['LOOKUP', 'Finds a value in a table', '"text"', 'range', 'results'],
    ['IF', 'One value or another', 'condition', 'yes', 'no'],
    ['ITEM', 'One item of a list', 'values', '1'],
    ['SORT', 'From low to high', 'values'],
    ['UNIQUE', 'Every item once', 'values']),
  ...list('Numbers',
    ['ROUND', 'Rounds to a number of decimals', 'number', '2'],
    ['FLOOR', 'Rounds down', 'number'],
    ['CEIL', 'Rounds up', 'number'],
    ['ABS', 'Without the minus sign', 'number'],
    ['CHANGE', 'The change in percent', 'old', 'new'],
    ['MOD', 'What is left after dividing', 'number', 'divisor'],
    ['SQRT', 'The square root', 'number']),
  ...list('Dates',
    ['TODAY', 'The date of today'],
    ['WORKDAYS', 'Monday to Friday between two dates', 'start', 'end'],
    ['WEEKDAY', 'The name of the day', 'date'],
    ['YEAR', 'The year of a date', 'date'],
    ['MONTH', 'The month of a date', 'date'],
    ['DAY', 'The day of the month', 'date']),
  ...list('Text',
    ['JOIN', 'Puts a list in one text', 'values', '", "'],
    ['LEN', 'How many characters or items', 'text'],
    ['UPPER', 'In capitals', 'text'],
    ['LOWER', 'In small letters', 'text']),
];
/** Arguments that are usually the column of a table. */
export const LISTS = new Set(['values', 'range', 'amounts', 'results']);

/** Text to insert. What is between `«»` is a field: it is selected, so it can be typed over. */
export interface Template { label: string; description: string; text: string }

export function callOf({ name, args }: FunctionInfo, separator: string): string {
  return `${name}(${args.map(arg => (arg.startsWith('"') ? `"«${arg.slice(1, -1)}»"` : `«${arg}»`)).join(`${separator} `)})`;
}

function unusedName(document: CalcDocument, name: string): string {
  const used = new Set(document.lines.map(line => /^\[([^\]]+)\]\s*$/.exec(line)?.[1]?.toLowerCase()));
  for (let i = 1; ; i++) if (!used.has(i > 1 ? `${name}${i}` : name)) return i > 1 ? `${name}${i}` : name;
}

export function tables(document: CalcDocument): Template[] {
  const table = (columns: string[], row: string[]) => `[«${unusedName(document, 'table')}»]\n| ${columns.join(' | ')} |\n|${columns.map(() => '---').join('|')}|\n| ${row.join(' | ')} |`;
  return [
    { label: 'Two columns', description: 'Item and amount', text: table(['Item', 'Amount'], ['', '']) },
    { label: 'Three columns', description: 'Item, category and amount', text: table(['Item', 'Category', 'Amount'], ['', '', '']) },
    { label: 'Price list', description: 'Price times count, with a total per row', text: table(['Item', 'Price', 'Count', 'Total'], ['', '', '', '=B2 * C2']) },
  ];
}

export function diagrams(today: string): Template[] {
  const block = (...lines: string[]) => ['```mermaid', ...lines, '```'].join('\n');
  return [
    { label: 'Steps', description: 'Boxes with arrows between them', text: block('flowchart LR', '  A["«Start»"] --> B["«Middle»"]', '  B --> C["«End»"]') },
    { label: 'Choice', description: 'A question with two answers', text: block('flowchart TD', '  A{"«Question?»"}', '  A -->|«Yes»| B["«Do this»"]', '  A -->|«No»| C["«Do that»"]') },
    { label: 'Planning', description: 'Tasks on a calendar', text: block('gantt', '  title «Planning»', '  dateFormat YYYY-MM-DD', `  «First task» :a, «${today}», «5»d`, '  «Second task» :after a, «3»d') },
    { label: 'Mind map', description: 'Ideas around a subject', text: block('mindmap', '  root(("«Subject»"))', '    «Idea»', '    «Another idea»') },
  ];
}

export interface ChartChoice { type: string; table: string; labels: string; values: string[] }
export function chartText({ type, table, labels, values }: ChartChoice): string {
  return ['```chart ' + type, `title: «${table[0]!.toUpperCase()}${table.slice(1)}»`, ...(labels ? [`labels: ${table}.${labels}`] : []), ...values.map(name => `${name}: ${table}.${name}`), '```'].join('\n');
}
