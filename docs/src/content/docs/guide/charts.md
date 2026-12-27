---
title: Charts
description: Bar, line and pie charts from the values in a document.
---

A chart is a code block that uses values from the document. Change a price and the chart changes with it.

````calcdown output
[costs]
| Item | Price |
|---|---|
| Hotel | €474 |
| Train | €136.80 |
| Dinner | €328 |
| Museum | €48 |

```chart bar
title: Weekend in Antwerp
labels: costs.Item
Price: costs.Price
```
````

| Line | Meaning |
|---|---|
| ` ```chart bar ` | The type: `bar`, `line` or `pie` |
| `title:` | The title above the chart |
| `labels:` | The name of every bar, point or slice |
| Any other line | A series. The word before the colon is its name. |

## Lines

With dates as labels, the space between the points follows the calendar.

````calcdown output
[energy]
| Date | Gas | Power |
|---|---|---|
| 2027-01-01 | 210 | 240 |
| 2027-02-01 | 185 | 225 |
| 2027-03-01 | 140 | 230 |
| 2027-05-01 | 45 | 190 |

```chart line
title: Usage per month
labels: energy.Date
Gas: energy.Gas
Power: energy.Power
```
````

## Pie

A pie shows one row of values.

````calcdown output
[plan]
| Part | Amount |
|---|---|
| Needs | €1,450 |
| Wants | €870 |
| Saving | €580 |

```chart pie
title: Where the money goes
labels: plan.Part
Amount: plan.Amount
```
````

In the finished document a chart is a drawing, and in Markdown it is a table. In your own application charts are [an extension](/reference/extend/#charts-and-diagrams) that you turn on.
