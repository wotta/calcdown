---
title: "Keep the car or share one?"
description: "Work out in plain text whether your own car or car sharing is cheaper, how much it saves in a year, and at how many trips that changes."
sidebar:
  label: Keep the car?
---

Two choices, a few amounts and one question. This is what Calcdown is for: write down what you know, and read how you got to the answer. The amounts are made up, so fill in your own.

Change the number of trips to see when the answer flips, or [open it in the demo](/demo/?example=keep-the-car) to make it yours. The finished document is below the text.

```calcdown output template=keep-the-car
```

## How it works

- `sum` adds up the lines above it. All of them are per month, so the total is too.
- `difference * 1 year` turns an amount per month into an amount per year.
- `IF` chooses the words, so the last sentences are right after every change.

## Next

- [Totals and budgets](/guide/totals/): amounts per week, month and year in one total
- [Values in sentences](/guide/text/): let the words follow the numbers
