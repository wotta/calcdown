---
title: Dates
description: Add weeks and months, count days, and plan ahead.
---

Write a date as year, month and day. It is shown in the notation of your language.

```calcdown
2027-01-31 + 1 month
2027-04-16 + 2 weeks
2027-04-16 - 2027-01-08
WEEKDAY(2027-04-16)
WORKDAYS(2027-04-01, 2027-04-30)
```

Adding a month follows the calendar, so January 31 plus a month is the last day of February.

`today` is the current date:

```calcdown
deadline = today + 2 weeks
```

## A small planning

```calcdown
# Repainting the office

start = 2027-05-10
hours = 60 h
days = hours / 8 h
finish = start + CEIL(days / 5) * 1 week - 3 days

Work starts on a {{ WEEKDAY(start) }}.
It is done on {{ finish }}.
```
