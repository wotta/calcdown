---
title: "Tables with spreadsheet formulas"
description: "Put formulas in the cells of a plain-text table, use a whole column by its name, and look up or add up the rows you need."
sidebar:
  label: Tables
---

A table is a Markdown table. Cells that start with `=` are formulas, and work like a spreadsheet: columns are letters and row 1 is the header.

```calcdown output
[costs]
| Item | Price | Count | Total |
|---|---|---|---|
| Train | €34.20 | 4 | =B2 * C2 |
| Museum | €12 | 4 | =B3 * C3 |

total = SUM(costs.Total)
```

## Use a table in formulas

The name in brackets above the table lets you use it anywhere.

| Write | What you get |
|---|---|
| `costs.Total` | The whole column, as a list |
| `costs.D2` | One cell |

## Look something up

```calcdown
[costs]
| Item | Category | Price |
|---|---|---|
| Train | travel | €34.20 |
| Tram | travel | €8.50 |
| Museum | fun | €12 |

travel = SUMIF(costs.Category, "travel", costs.Price)
over_ten = COUNTIF(costs.Price, ">€10")
tram = LOOKUP("Tram", costs.Item, costs.Price)
boat = LOOKUP("Boat", costs.Item, costs.Price, €0)
```

- Capitals make no difference.
- A condition needs the same unit as the values. `">10"` does not work for prices, and `">€10"` does.
- The last value in `LOOKUP` is used when nothing is found. Without it, that is an error.
- To use a variable in a condition, write `COUNTIF(costs.Price > limit, true)`.

All functions are in the [function reference](/reference/functions/).

## Next

- [Trip budget](/examples/trip-budget/): a small table inside a longer calculation
- [Charts](/guide/charts/): draw a table as a bar, line or pie chart
- [Function reference](/reference/functions/#find-and-choose): `LOOKUP`, `IF`, `UNIQUE` and more
