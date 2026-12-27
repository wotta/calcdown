---
title: "Write your first calculation"
description: "Type a sum in plain text and read the answer on the same line. Learn how to name a value, label an amount and add a comment."
sidebar:
  label: Your first document
---

A Calcdown document is ordinary text. A line that is a calculation gets a result, and everything else stays as you wrote it.

Every example on these pages is an editor. Change a number and see what happens.

```calcdown
# Dinner on Friday

price = €24.50
people = 6

price * people
price * people + 10%
```

## Give a value a name

`price = €24.50` gives a value a name, so you can use it in other lines. The order of the lines does not matter: a formula can use a name from further down.

A name can have spaces. In a formula you write an underscore instead.

```calcdown
side job = €300
side_job * 12
```

## Label a value

A colon only labels a value. It counts in a total, but it is not a name for formulas.

```calcdown
Rent: €1,200
Energy: €150
sum
```

| You want to | Write |
|---|---|
| Use the value in a formula | `rent = €1,200` |
| Only show it, or count it in a total | `Rent: €1,200` |

## Add a comment

Everything after `//` is a comment. It does not count, and it is left out of the finished document.

```calcdown
rent = €900 // until June
// rent = €950
rent * 12
```

In the editor, Ctrl+/ or Cmd+/ turns the selected lines into comments and back.

## Next

Read how to [add things up](/guide/totals/), or [open the demo](/demo/) for an empty page and larger examples.
