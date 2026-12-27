---
title: "Fix mistakes and write decimals"
description: "See what Calcdown does with a line it cannot read, and why 1.200 is another number in Dutch than in English."
sidebar:
  label: Mistakes and languages
---

## When something is wrong

A mistake shows on its own line. The rest of the document keeps working.

```calcdown mistakes
price = €12.50
price * cuont
price * 3
```

A line that is clearly meant as a calculation but can't be read shows an error too. It is never silently left out of a total.

In the finished document, formulas with a mistake are left out by default. You can also have it [show a note or the message](/reference/outputs/#mistakes).

## Decimal points and commas

`1.200` is 1200 in Dutch and 1.2 in English. A document is read with the notation of one language, chosen by the application. These pages use English.

| | English | Dutch |
|---|---|---|
| Amount | `€1,200.50` | `€1.200,50` |
| Arguments | `SUM(1.5, 2)` | `SUM(1,5; 2)` |

Languages with a decimal comma separate arguments with `;`.

:::caution
If you store or share documents, always set the language yourself. Otherwise the same text can give another result on someone else's computer. See [Engine options](/reference/core/#options).
:::

## Next

- [Function reference](/reference/functions/): every function with an example
- [Engine options](/reference/core/#options): set the language in your own application
