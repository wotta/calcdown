---
title: "Export to HTML, Markdown, CSV, Excel and JSON"
description: "Turn a Calcdown document into a web page, Markdown, a CSV file, an Excel file with formulas or JSON, or write your own output."
sidebar:
  label: Outputs
---

```ts
import { html } from '@calcdown/core/html';

const page = document.render(html, { page: true });
```

| Import | Gives | Options |
|---|---|---|
| `@calcdown/core/markdown` | Text with results instead of formulas | `errors` |
| `@calcdown/core/html` | HTML | `errors`, `page`, `title`, `width` |
| `@calcdown/core/csv` | One table | `table`, `numbers`, `separator`, `bom` |
| `@calcdown/core/xlsx` | Excel file as `Uint8Array` | |
| `@calcdown/core/json` | All data | `indent` |

## Mistakes

| `errors` | What happens with formulas that failed |
|---|---|
| `'skip'` (default) | They are left out |
| `'note'` | They are left out, and a line says so |
| `'show'` | The message is printed |

## HTML and PDF

`page: true` gives a complete page with styling. Print it for a PDF, in the browser or with headless Chrome.

Text from a document is escaped. Only drawn blocks, such as charts, add their own HTML.

## Excel

Formulas keep working in Excel, including `sum`, `avg`, `prev`, percentages and units. Dates, comparisons, powers, `IF` and other functions are written as their result, as is anything that Excel would calculate differently.

For a CSV file that people open in Excel, use `bom: true`.

## Your own output

An output is a function that gets the document:

```ts
import type { CalcDocument } from '@calcdown/core';

const names = (document: CalcDocument) => document.formulas.filter(f => f.kind === 'definition').map(f => f.name);

document.render(names);
```

## Next

- [Engine API](/reference/core/): where a document comes from
- [Monthly budget](/examples/budget/): a document with tables, a chart and a diagram
