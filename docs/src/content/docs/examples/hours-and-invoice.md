---
title: "Hours and invoice template"
description: "Keep track of hours and minutes in a plain-text table, and turn them into an invoice with an hourly rate, VAT and a payment date."
sidebar:
  label: Hours and invoice
---

A month of work, written down per day. The invoice below the hours is made from the same table.

Change a number to see the rest follow, or [open it in the demo](/demo/?example=hours-and-invoice) to make it yours. The finished document is below the text.

```calcdown output template=hours-and-invoice
```

## How it works

- Time can be written as `2 h 30 min`. `SUM` adds it up, and `to h` shows it in hours.
- Hours times a rate per hour gives an amount.
- `sent + 14 days` is the last day to pay.

## Next

- [Units and rates](/guide/units/): more about time and rates
- [Dates](/guide/dates/): working days and deadlines
