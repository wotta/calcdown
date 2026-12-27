---
title: "Use results inside sentences"
description: "Put a calculated value in the middle of a sentence, let the words change with the outcome, and calculate with lists."
sidebar:
  label: Values in sentences
---

Put a formula between `{{` and `}}` to use it inside a sentence, a list or a heading.

```calcdown output
We need {{ chairs = 4 }} chairs, so {{ chairs * €12.50 }} in total.

- Per person: {{ chairs * €12.50 / 2 }}
- With delivery: **{{ chairs * €12.50 + €7.95 }}**
```

The value gets its name right where you mention it: `{{ chairs = 4 }}` shows 4 and can be used everywhere.

## Choose the words

Text needs quotes, and `&` joins it to a value.

```calcdown output
budget = €500
spent = €430
left = budget - spent

{{ IF(left >= €0, "Within budget, with " & left & " to spare", "Over budget by " & ABS(left)) }}.
```

Set `spent` to €530 and the sentence changes.

## Lists

Square brackets make a list. A calculation with a list is done for every item.

```calcdown
scores = [7, 8.5, 6, 9]
AVG(scores)
SORT(scores)
scores * 2
JOIN(["bread", "milk"], ", ")
```

## Next

- [Trip budget](/examples/trip-budget/): a sentence that changes when you go over budget
- [Function reference](/reference/functions/#text): functions for text
