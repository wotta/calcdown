---
title: "Make a budget with totals"
description: "Add up the lines above or below, mark amounts with plus or minus, and mix amounts per week, month, quarter and year in one total."
sidebar:
  label: Totals and budgets
---

## Lines above

`sum` adds up the block of lines above it, and `avg` gives the average. `prev` is the last result.

```calcdown
Rent: €1,200
Energy: €150
Groceries: €400
sum
prev * 12
```

An empty line ends a block. When an amount could not be read, the editor marks that line as not counted. Remove the colon in the next example to see it.

```calcdown
Bread: €2.49
Cheese: €6.80
sum
```

## Lines below

A name with nothing after the `=` is the total of the lines below it.

```calcdown
income =
salary = €2,900
allowance = €210

income * 12
```

## Plus and minus

End a line with `+` or `-` to say what happens with the next line.

```calcdown
# Budget for May

left =
job = €2,000 +
side job = €300 -
rent = €900 -
car tax = €43/quarter

left * 12
```

The car tax is per quarter, and the heading says this budget is for a month. So a third of it is counted.

## Amounts per period

Amounts per week, month, quarter or year can be in the same total. The period of the total comes from its own name or from the heading above it.

```calcdown
€40/month * 1 year
€50/week * 2 months
€118.50/night * 2 nights
```

A year counts as 365 days here, and a month as a twelfth of that.

## Next

- [Keep the car?](/examples/keep-the-car/): compare two choices per month and per year
- [Monthly budget](/examples/budget/): a whole household budget with the 50/30/20 rule
- [Tables](/guide/tables/): when a list of amounts needs columns
