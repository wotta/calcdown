---
title: "Trip budget with fuel costs"
description: "Work out what a road trip costs per person in plain text: fuel from the distance, nights, food and what is left of the budget."
sidebar:
  label: Trip budget
---

What does it cost to drive somewhere with three people? Fuel is calculated from the distance, and the rest is a short table.

Change a number to see the rest follow, or [open it in the demo](/demo/?example=trip-budget) to make it yours. The finished document is below the text.

```calcdown output template=trip-budget
```

## How it works

- `6.4 L / 100 km` is how much the car uses. Times the distance, that gives liters.
- `=€30 * people * nights` changes as soon as someone joins.
- The last sentence changes when the trip goes over the budget.

## Next

- [Units and rates](/guide/units/): distances, speeds and fuel
- [Values in sentences](/guide/text/): let the words follow the numbers
