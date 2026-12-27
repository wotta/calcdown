---
title: "Calculate with units and rates"
description: "Add kilometers to meters, convert hours to minutes, and use rates such as euros per hour or liters per 100 km in plain text."
sidebar:
  label: Units and rates
---

Write a unit after a number. Units that belong together are converted for you.

```calcdown
2 km + 300 m
5 km to mi
1.5 h to min
500 g * 3 to kg
```

## Rates

Divide one unit by another, and multiply it back.

```calcdown
90 km / 1 h 30 min
85 EUR/h * 90 min

distance = 195 km
speed = 90 km/h
distance / speed to min
distance * 6.4 L / 100 km
```

## Units that don't match

Adding kilometers to hours is a mistake, and Calcdown says so instead of guessing.

```calcdown mistakes
90 km + 2 h
```

Your application can [add its own units](/reference/extend/#units), such as a box of 24 pieces.

## Next

- [Hours and invoice](/examples/hours-and-invoice/): hours and minutes times an hourly rate
- [Trip budget](/examples/trip-budget/): distance, fuel and driving time
