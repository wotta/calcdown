---
title: "Calculate VAT, discounts and percentages"
description: "Add VAT, take off a discount, work out a share or a change between two amounts, and see how results are rounded."
sidebar:
  label: Money and percentages
---

```calcdown
€250 + 21%
20% off €80
20% of 50
10% on €125
12 as % of 48
CHANGE(€50, €60)
```

| Write | Meaning |
|---|---|
| `€250 + 21%` | The amount with 21% added |
| `20% off €80` | The price after a discount |
| `20% of 50` | A part of a number |
| `12 as % of 48` | What share one number is of another |

A word after an amount says what it is. It makes no difference for the result.

```calcdown
€500 + 21% vat
3 nights at €95
€90 * 2 tickets
€25 p/m
```

## Rounding

A result shows at most two decimals, or as many as you wrote. The calculation goes on with the exact number, so small differences don't add up.

```calcdown
0.1 + 0.2
20 / 3
20 / 3 * 3
ROUND(20 / 3, 4)
```

## Currencies

Amounts in different currencies can't be added up, unless your application gives the engine [exchange rates](/reference/extend/#rates).

## Next

- [Quote with VAT](/examples/quote-with-vat/): VAT and a down payment in a real quote
- [Units and rates](/guide/units/): amounts per hour, night or kilometer
