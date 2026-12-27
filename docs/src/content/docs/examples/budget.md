---
title: "Monthly budget with the 50/30/20 rule"
description: "A monthly household budget in plain text with the 50/30/20 rule: spending per pot, what is left to save, and when a saving goal is reached."
sidebar:
  label: Monthly budget
---

This budget splits an income into needs, wants and savings, and compares it with the 50/30/20 rule. The amounts are based on figures from Statistics Netherlands (CBS), with the sources at the end. Replace them with your own.

## Start small

A budget can be a few lines. What is left each month, and in a year:

```calcdown
left =
Income: €2,900 -
Rent: €1,100 -
Groceries: €420 -
Energy and phone: €190 -
Everything else: €600

left * 12
```

## The whole budget

Change a number to see the rest follow, or [open it in the demo](/demo/?example=budget) to make it yours. The finished document is below the text.

```calcdown output template=budget
```

## How it works

- Every row in `spending` has a pot. `SUMIF` adds up the rows of one pot.
- `plan` puts the rule next to what this household really spends.
- `goals` works out how many months of saving a goal takes, and `CEIL` rounds that up to whole months.

## Next

- [Totals and budgets](/guide/totals/): a budget without tables
- [Tables](/guide/tables/): how `SUMIF` and column names work
