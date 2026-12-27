---
title: "Engine API: @calcdown/core"
description: "Run a Calcdown document from TypeScript or JavaScript, read its values and errors, and calculate again while someone types."
sidebar:
  label: Engine and documents
---

`@calcdown/core` reads and calculates documents. It has no dependencies, and works in browsers and in Node 20 or newer.

:::note
Calcdown is not on npm yet. The commands on this page work from the first release.
:::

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

## Options

Pass these to `createEngine`.

| Option | Meaning |
|---|---|
| `locale` | Notation of numbers and dates. Defaults to the language of the browser or system. |
| `numbers` | `'exact'` (default) uses fractions. `'fast'` uses JavaScript numbers, with about 15 digits. |
| `now` | Function that gives the current time, for `today`. |
| `functions`, `units`, `variables`, `rates`, `blocks` | Your own additions. See [Extend the engine](/reference/extend/). |
| `extensions` | A list of such additions, for example `[chart()]`. |

:::caution
Always pass `locale` for documents that are stored or shared. `1.200` is 1200 in Dutch and 1.2 in English.
:::

To change options later, create a new engine.

## Documents

| Member | Meaning |
|---|---|
| `get(name)` | Result of a variable (`total`) or cell (`costs.B2`) |
| `evaluate(formula)` | Calculates a formula with the variables of this document |
| `formulas` | Every formula with its position, source, result and what it depends on |
| `blocks` | Headings, paragraphs, lists, tables and so on, with their lines |
| `errorCount`, `formulaCount` | Totals |
| `commentStart(line)` | Where the comment on a line starts, or `null` |
| `render(output, options)` | Turns the document into [something else](/reference/outputs/) |
| `JSON.stringify(document)` | All of the above as data |

A result is `{ ok: true, value, text }` or `{ ok: false, error: { code, message } }`. Numbers in `value` are strings such as `'45.375'`, so no digits get lost. Lines and positions count from 0.

## While someone types

Pass the previous document, and only what changed is calculated again:

```ts
document = engine.run(text, document);
```

Results are calculated when you first read them. Use `document.calculate(8)` to work for about 8 milliseconds at a time. It returns `true` when everything is done.

## Next

- [Extend the engine](/reference/extend/): your own functions, units and rates
- [Editor API](/reference/editor/): a text field with live results
