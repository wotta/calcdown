---
title: "Quote template with VAT"
description: "A quote in plain text for a small job: hours times a rate, materials, VAT and a down payment. Change a number and the total follows."
sidebar:
  label: Quote with VAT
---

A quote for a painting job, with hours and materials in their own tables. It ends with sentences you can send as they are.

Change a number to see the rest follow, or [open it in the demo](/demo/?example=quote-with-vat) to make it yours. The finished document is below the text.

```calcdown output template=quote-with-vat
```

## How it works

- `=B2 * rate` turns hours into money, because the rate is in euros per hour.
- `subtotal + vat` adds 21%, and `vat of subtotal` is only the VAT.
- The date until which the quote is valid moves along with `date`.

## Next

- [VAT, discounts and percentages](/guide/percentages/): add a discount to this quote
- [Export](/reference/outputs/): make a page or an Excel file of it
