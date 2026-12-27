---
title: "Project planning with an end date"
description: "Go from estimates in hours to a cost, a number of working days and an end date, in one short plain-text document."
sidebar:
  label: Project planning
---

Three estimates, a buffer and a rate. That is enough to know what a project costs and when it is done.

Change a number to see the rest follow, or [open it in the demo](/demo/?example=project-planning) to make it yours. The finished document is below the text.

```calcdown output template=project-planning
```

## How it works

- `SUM(tasks.Estimate) + buffer` adds 15% to the hours.
- `CEIL(hours / 8 h)` makes whole working days of 8 hours.
- The end date is a Friday, because the project starts on a Monday and is counted in weeks of 5 days.

## Next

- [Dates](/guide/dates/): count days and working days
- [Diagrams](/guide/diagrams/): draw a timeline of the tasks
