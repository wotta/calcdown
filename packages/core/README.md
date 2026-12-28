# @calcdown/core

Calculation engine for plain text: variables, money, percentages, units, dates and tables with formulas. No dependencies.

```sh
npm install @calcdown/core
```

```ts
import { createEngine } from '@calcdown/core';
import { markdown } from '@calcdown/core/markdown';

const engine = createEngine({ locale: 'en-US' });
const document = engine.run(`
price = €12.50
total = price * 3 + 21%

You pay {{ total }}.
`);

document.get('total');
// { ok: true, value: { type: 'money', value: '45.375', currency: 'EUR' }, text: '€45.38' }

document.render(markdown); // ... You pay €45.38.
```

## Writing documents

| Write | Result |
|---|---|
| `price = €12.50` | Defines a variable. The order of lines does not matter. |
| `price * 3` | A line that is a formula is calculated. |
| `Rent: €1,200`, `Total: price * 3` | A label before a value or formula. It counts in `sum` and `avg`, but `Rent` is not a name for formulas. Write `rent = €1,200` for that. |
| `We need {{ qty = 3 }} for {{ qty * price }}` | Formulas and variables inside a sentence. |
| `€90 * 2 tickets`, `sum / 4 people` | A word after a number can say what you count. |
| `€500 + 21% vat`, `3 nights at €95`, `€25 p/m` | A word after an amount, a price with `at`, and per month. |
| `sum`, `avg`, `prev` | The block of lines above, or the last result. |
| `income =` | The total of the lines below it. |
| `// rent = €900` | A comment. Also after a calculation: `rent = €900 // until June`. |
| `side job = €300` | A name can have spaces. In formulas it is `side_job`. |
| `20% of 50`, `20% off €80`, `€250 + 21%`, `12 as % of 48` | Percentages. |
| `90 km / 1 h 30 min`, `5 km to mi`, `85 EUR/h * 90 min` | Units and rates. |
| `€118.50/night * 2 nights`, `€40/month * 1 year` | Prices per night, day, week, month, quarter or year. `€118.50 * 2 nights` gives the same. |
| `€50/week * 2 months`, `1 year to weeks` | A year counts as 365 days and a month as a twelfth of that. Dates follow the calendar. |
| `2027-01-31 + 1 month`, `today + 2 weeks` | Dates. |
| `[7, 8.5] * 2` | Lists. |
| `"a" & 1` | Text needs quotes, and `&` joins. |

A Markdown table can have a name on the line above. Cells that start with `=` are formulas. Row 1 is the header.

```
[costs]
| Item  | Price  | Count | Total    |
|-------|--------|-------|----------|
| Train | €34.20 | 4     | =B2 * C2 |

total = SUM(costs.Total)
first = costs.D2
```

**Functions:** `SUM AVG MEDIAN MIN MAX COUNT COUNTIF SUMIF LOOKUP ROUND FLOOR CEIL ABS SQRT MOD CHANGE IF LEN UPPER LOWER JOIN SORT UNIQUE ITEM TODAY YEAR MONTH DAY WEEKDAY WORKDAYS`

| Write | Result |
|---|---|
| `SUMIF(costs.Item, "train", costs.Total)` | The total of the rows with this item. Capitals make no difference. |
| `COUNTIF(costs.Price, ">€10")` | Also with `<`, `>=`, `<=` and `<>`. The unit must match, so `">10"` is an error for prices. |
| `COUNTIF(costs.Price > limit, true)` | A condition with a variable. |
| `LOOKUP("Train", costs.Item, costs.Price)` | The price in the first row with this item. |
| `LOOKUP("Boat", costs.Item, costs.Price, €0)` | The last value is used when nothing is found. Without it, that is an error. |

Words for what you count work when you multiply or divide money or plain numbers. Next to a real unit they are an error, because `90 km * 2 hrs` is probably a mistake. A line that is clearly a calculation but can't be read shows an error too, instead of being left out of a total.

Lines of a total can end with a `+` or `-`, which goes for the next line. The first line without one is then the last:

```
# Budget for May

left =
job = €2,000 +
side job = €300 -
rent = €900 -
car tax = €43/quarter

left * 12
```

Amounts per week, month, quarter or year can be in one total with other amounts. The total is then for the period in its own name or the heading above it, here a month.

When a line has an amount that `sum`, `avg` or a total could not read, such as `Bread €2.49` without a colon, the editor shows that it is not counted. Use `skipped` of a formula to show this yourself.

Numbers show at most two decimals, or as many as you wrote: `20 / 3` shows 6.67, and `ROUND(20 / 3, 4)` shows 6.6667. Calculations always use the exact number, and so does `value`.

## Engine options

| Option | Meaning |
|---|---|
| `locale` | Notation of numbers and dates. Defaults to the browser or system language. |
| `numbers` | `'exact'` (default) uses fractions. `'fast'` uses JavaScript numbers, with about 15 digits. |
| `now` | Function that gives the current time, for `today`. |
| `functions`, `units`, `variables`, `rates`, `blocks` | Your own additions, see below. |
| `extensions` | A list of such additions, for example `[chart()]`. |

**Always pass `locale` for documents that are stored or shared.** `1.200` is 1200 in Dutch and 1.2 in English. In languages with a decimal comma, separate arguments with `;`, as in `SUM(1,5; 2)`.

## Adding your own functions, units, variables and rates

```ts
const engine = createEngine({
  locale: 'en-US',
  functions: {
    SHIPPING: weight => {
      if (weight?.type !== 'quantity' || weight.unit !== 'kg') throw new Error('give a weight in kg');
      return { type: 'money', value: Number(weight.value) > 2 ? 6.95 : 3.95, currency: 'EUR' };
    },
    SOM: 'SUM', // another name for an existing function
  },
  units: { 'piece, pieces': null, 'box, boxes': '24 piece' },
  variables: { vat: '21%', price: '€12.50' },
  rates: { EUR: 1, USD: '1.08' }, // the same value in each currency
});

engine.evaluate('SHIPPING(3 kg) + $10.80'); // €16.95
```

- Functions get and return plain data. Return a number, text, boolean, or an object with a `type`. An error you throw is shown to the user.
- Functions must always give the same result for the same arguments, because results are reused.
- Formulas in these settings always use a decimal point, whatever the `locale`.
- To change settings later, create a new engine.

## Charts

Charts are an extension and off by default.

```ts
import { chart } from '@calcdown/core/chart';

const engine = createEngine({ extensions: [chart()] });
```

````
```chart bar
title: Cost per item
labels: costs.Item
Total: costs.Total
```
````

Use `bar`, `line` or `pie`. Every line besides `title` and `labels` is a series, with the word before the colon as its name. `chart({ colors: ['#0055aa'] })` changes the colors. A chart becomes an SVG in HTML and a table in Markdown.

## Diagrams

[Mermaid](https://mermaid.js.org) diagrams can use the values of a document. This is an extension and off by default.

```ts
import { mermaid } from '@calcdown/core/mermaid';

const engine = createEngine({ extensions: [mermaid()] });
```

````
total = SUM(costs.Price)

```mermaid
flowchart LR
  B["Budget {{ budget }}"] --> T["Costs {{ total }}"]
  T --> P["{{ total / people }} each"]
```

```mermaid
pie title Costs of {{ total }}
  "{{ costs.Item }}" : {{ costs.Price }}
```
````

| Write | Result |
|---|---|
| `A["Costs {{ total }}"]` | The value as the document shows it: `A["Costs €986.80"]`. |
| `"{{ costs.Item }}" : {{ costs.Price }}` | A line with a list is written once for every item, here every row of the table. |
| `"Hotel" : {{ price }}` | In `pie`, `xychart`, `sankey`, `quadrantChart`, `radar` and `treemap`, a value outside quotes is a plain number: `"Hotel" : 474`. |
| `bar {{ costs.Price }}` | In `xychart`, a list outside quotes stays one list: `bar [474, 136.8]`. In `radar` it has no brackets: `curve a{ {{ costs.Price }} }`. |
| `Hotel :{{ start }}, {{ days }}d` | In `gantt`, values after the colon are plain: `Hotel :2027-01-08, 2d`. |
| `A{{Text}}` | Directly after a letter or digit, `{{ }}` stays the hexagon of Mermaid. Use `id_{{ n }}` to make a name with a value. |

Characters in a value that mean something in Mermaid, such as `"` or `;`, are written as `#34;`, which Mermaid shows as the character.

- **Markdown output** has a Mermaid block with the values filled in. GitHub, GitLab and Obsidian draw those.
- **HTML output** has the same text in `<pre class="mermaid">`. Load Mermaid on the page and call `mermaid.run()` to draw it.
- **The editor** needs Mermaid itself to draw. Install `mermaid` and pass a function that draws:

```ts
import mermaidLibrary from 'mermaid';

mermaidLibrary.initialize({ startOnLoad: false, suppressErrorRendering: true });
let count = 0;
const diagrams = mermaid({ render: source => mermaidLibrary.render(`diagram-${count++}`, source).then(drawing => drawing.svg) });
const engine = createEngine({ extensions: [diagrams] });
```

Diagrams that are ready are then also SVG in HTML output. Mermaid is not part of Calcdown and is about 1 MB to download. Tested with Mermaid 13.

## Your own blocks

To draw your own blocks, add them under `blocks`:

```ts
import type { Extension } from '@calcdown/core';

const progress: Extension = {
  blocks: {
    progress: {
      render({ entries }) {
        const [first] = entries, value = first?.result?.ok ? first.result.value : null;
        if (value?.type !== 'percent') throw new Error('Give a percentage');
        return { html: `<progress max="100" value="${Number(value.value)}"></progress>`, markdown: `${value.value}%` };
      },
    },
  },
};
```

The HTML is used as it is, so escape any text that comes from the document.

For a block with text in another language, set `inline: true`. Formulas are then only between `{{ }}`, and `render` gets `lines`, each with its `text` and the `formulas` in it with their `start`, `end` and `result`. Return a promise as `pending` when a drawing takes time: the editor draws again when it is done.

## Outputs

| Import | Gives | Options |
|---|---|---|
| `@calcdown/core/markdown` | Text with results instead of formulas | `errors` |
| `@calcdown/core/html` | HTML | `errors`, `page`, `title`, `width` |
| `@calcdown/core/csv` | One table | `table`, `numbers`, `separator`, `bom` |
| `@calcdown/core/xlsx` | Excel file as `Uint8Array` | |
| `@calcdown/core/json` | All data | `indent` |

- **Errors:** `errors: 'skip'` (default) leaves out formulas that failed. `'note'` also adds a line that says so. `'show'` prints the message.
- **PDF:** use `html` with `page: true` and print it, in the browser or with headless Chrome.
- **Excel:** formulas keep working, including `sum`, `avg`, `prev`, percentages and units. Dates, comparisons, powers, `IF` and other functions are written as their result, as is anything that Excel would calculate differently.
- **CSV:** use `bom: true` for files that people open in Excel.
- **HTML** from a document is escaped. Only drawn blocks add their own HTML.

An output is a function, so you can write your own:

```ts
import type { CalcDocument } from '@calcdown/core';

const names = (document: CalcDocument) => document.formulas.filter(f => f.kind === 'definition').map(f => f.name);
document.render(names);
```

## Documents

| Member | Meaning |
|---|---|
| `get(name)` | Result of a variable (`total`) or cell (`costs.B2`) |
| `evaluate(formula)` | Calculates a formula with the variables of this document |
| `formulas` | Every formula with its position, source, result and what it depends on |
| `blocks` | Headings, paragraphs, lists, tables and so on, with their lines |
| `errorCount`, `formulaCount` | Totals |
| `commentStart(line)` | Where the comment on a line starts, or `null` |
| `render(output, options)` | Turns the document into something else |
| `JSON.stringify(document)` | All of the above as data |

A result is `{ ok: true, value, text }` or `{ ok: false, error: { code, message } }`. Numbers in `value` are strings such as `'45.375'`, so no digits get lost. Lines and positions count from 0.

**While someone types,** pass the previous document: `engine.run(text, previous)`. Only what changed is calculated again. Results are calculated when you first read them. Use `document.calculate(8)` to work for about 8 milliseconds at a time; it returns `true` when everything is done.

## Support

Node 20 or newer, and Chrome 111 or newer. Firefox, Safari and phones have not been tested yet.

[Changes per version](https://github.com/wotta/calcdown/blob/main/CHANGELOG.md) · MIT license
