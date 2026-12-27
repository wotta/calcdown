import { functions } from '../../packages/editor/dist/catalog.js';
import { engineWith } from './engine.js';

export const table = `[costs]
| Item | Category | Price |
|---|---|---|
| Train | travel | €34.20 |
| Tram | travel | €8.50 |
| Museum | fun | €12 |`;
const examples = {
  SUM: 'SUM(costs.Price)', AVG: 'AVG(costs.Price)', MIN: 'MIN(costs.Price)', MAX: 'MAX(costs.Price)', MEDIAN: 'MEDIAN(costs.Price)', COUNT: 'COUNT(costs.Item)',
  SUMIF: 'SUMIF(costs.Category, "travel", costs.Price)', COUNTIF: 'COUNTIF(costs.Price, ">€10")',
  LOOKUP: 'LOOKUP("Tram", costs.Item, costs.Price)', IF: 'IF(costs.C2 > €30, "expensive", "fine")', ITEM: 'ITEM(costs.Item, 2)', SORT: 'SORT([7, 3, 5])', UNIQUE: 'UNIQUE(costs.Category)',
  ROUND: 'ROUND(20 / 3, 4)', FLOOR: 'FLOOR(6.7)', CEIL: 'CEIL(6.2)', ABS: 'ABS(-5)', CHANGE: 'CHANGE(€50, €60)', MOD: 'MOD(17, 5)', SQRT: 'SQRT(81)',
  TODAY: 'TODAY()', WORKDAYS: 'WORKDAYS(2027-04-01, 2027-04-30)', WEEKDAY: 'WEEKDAY(2027-04-16)', YEAR: 'YEAR(2027-04-16)', MONTH: 'MONTH(2027-04-16)', DAY: 'DAY(2027-04-16)',
  JOIN: 'JOIN(costs.Item, ", ")', LEN: 'LEN("Museum")', UPPER: 'UPPER("tram")', LOWER: 'LOWER("TRAM")',
};
const document = engineWith().run(table);
// A new group in the editor also needs a heading in functions.mdx.
export const groups = ['Totals', 'Find and choose', 'Numbers', 'Dates', 'Text'], missing = functions.find(f => !groups.includes(f.group));
if (missing) throw new Error(`Add the group ${missing.group} to functions.mdx`);

/** The example of a function with its result, or null for a result that changes every day. */
export function exampleOf(name) {
  const example = examples[name];
  if (!example) throw new Error(`Add an example for ${name} in functions.js`);
  if (name === 'TODAY') return { example, result: null };
  const result = document.evaluate(example);
  if (!result.ok) throw new Error(`The example for ${name} gives "${result.error.message}"`);
  return { example, result: result.text };
}
