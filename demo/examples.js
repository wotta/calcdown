export const examples = {
  'Tour of everything': `# Weekend in Antwerp

Change any number. Results appear on the same line as you type.

people = 4
nights = 2
budget = €900

[costs]
| Item       | Category | Price   | Count              | Total   |
|------------|----------|---------|--------------------|---------|
| Hotel room | stay     | €118.50 | =people / 2 * nights | =C2 * D2 |
| Train      | travel   | €34.20  | =people            | =C3 * D3 |
| Dinner     | food     | €41     | =people * nights   | =C4 * D4 |
| Museum     | fun      | €12     | =people            | =C5 * D5 |

total = SUM(costs.Total)
per_person = total / people
left = budget - total

The trip costs {{ total }}, so **{{ per_person }}** each. Food takes {{ SUMIF(costs.Category, "food", costs.Total) / total to % }} of it.

> {{ IF(left >= 0 EUR, "Within budget, " & left & " to spare", "Over budget by " & ABS(left)) }}

## Dates

departure = 2027-04-16
back = departure + nights * 1 day

- Leaving on a {{ WEEKDAY(departure) }}, back on {{ back }}
- Final payment due {{ departure - 1 month }}

## Units and rates

distance = 195 km
speed = 90 km/h
travel_time = distance / speed to min
fuel = distance * 6.4 L / 100 km

That is {{ distance to mi }} and {{ ROUND(travel_time) }} of driving.

## Percentages, text and lists

ex_vat = €250
with_vat = ex_vat + 21%
scores = [7, 8.5, 6, 9]

- Discount: {{ 15% off ex_vat }}, surcharge: {{ 10% on ex_vat }}
- Share: {{ 50 as % of 80 }}, change: {{ CHANGE(€50, €60) }}
- Average score {{ AVG(scores) }}, sorted {{ SORT(scores) }}
- Doubled {{ scores * 2 }}
- No rounding noise: \`0.1 + 0.2\` gives {{ 0.1 + 0.2 }}
`,
  'Quick notes': `# Quick notes

Rent: €1,200
Energy: €150
Groceries: €400
sum
avg

A colon only labels a value. Use = to give it a name for formulas.

rent = €1,200
energy = €150
rent + energy
rent * 12

New laptop
€1,100
15% off prev
prev / 12

- 2 h 30 min
- 45 min
- 1 h

time = sum
time * 85 EUR/h
`,
  'Splitting a bill': `# Dinner with friends

Six friends share the dinner. Two of them also share the drinks.

dinner = €240
drinks = €30

each = dinner / 6 people
with_drinks = each + drinks / 2 people

| Friend   | Pays         |
|----------|--------------|
| Friend 1 | =with_drinks |
| Friend 2 | =with_drinks |
| Friend 3 | =each        |
| Friend 4 | =each        |
| Friend 5 | =each        |
| Friend 6 | =each        |
`,
  'Charts': `# Charts

A chart is drawn from the values of this document. On a small screen, open it as HTML to see the result.

[costs]
| Item       | Budget | Spent   |
|------------|--------|---------|
| Hotel      | €450   | €474.00 |
| Train      | €150   | €136.80 |
| Dinner     | €250   | €328.00 |
| Museum     | €60    | €48.00  |

\`\`\`chart bar
title: Spent per item
labels: costs.Item
Spent: costs.Spent
\`\`\`

\`\`\`chart bar
title: Budget and spent
labels: costs.Item
Budget: costs.Budget
Spent: costs.Spent
\`\`\`


\`\`\`chart pie
title: Share of the total
labels: costs.Item
costs.Spent
\`\`\`

[visits]
| Month      | Visitors |
|------------|----------|
| 2027-01-01 | 1840     |
| 2027-02-01 | 2310     |
| 2027-03-01 | 2150     |
| 2027-04-01 | 3275     |
| 2027-05-01 | =B5 + 10% |

\`\`\`chart line
title: Visitors per month
labels: visits.Month
visits.Visitors
\`\`\`
`,
  'Diagrams': `# Diagrams

A diagram is Mermaid text with values of this document in it. On a small screen, open it as HTML to see the result.

people = 4
budget = €900

[costs]
| Item   | Kind   | Price   | Start      | Days |
|--------|--------|---------|------------|------|
| Hotel  | stay   | €474.00 | 2027-01-08 | 2    |
| Train  | travel | €136.80 | 2027-01-08 | 1    |
| Dinner | food   | €328.00 | 2027-01-09 | 1    |
| Museum | fun    | €48.00  | 2027-01-10 | 1    |

total = SUM(costs.Price)

\`\`\`mermaid
flowchart LR
  B["Budget {{ budget }}"] --> T["Costs {{ total }}"]
  T --> P["{{ total / people }} each"]
  T --> L{{"{{ IF(budget >= total, "Left", "Short") }}: {{ ABS(budget - total) }}"}}
\`\`\`

A line with a column of a table is written once for every row.

\`\`\`mermaid
pie title Costs of {{ total }}
  "{{ costs.Item }}" : {{ costs.Price }}
\`\`\`

\`\`\`mermaid
gantt
  title Weekend for {{ people }} people
  dateFormat YYYY-MM-DD
  tickInterval 1day
  {{ costs.Item }} :{{ costs.Start }}, {{ costs.Days }}d
\`\`\`
`,
  'Project planning': `# Project planning

rate = 85 EUR/h
start = 2027-01-11
buffer = 15%

[tasks]
| Task     | Estimate | Cost       |
|----------|----------|------------|
| Design   | 24 h     | =B2 * rate |
| Build    | 80 h     | =B3 * rate |
| Testing  | 20 h     | =B4 * rate |

hours = SUM(tasks.Estimate) + buffer
cost = hours * rate
working_days = CEIL(hours / 8 h)
finish = start + CEIL(working_days / 5) * 1 week - 3 days

With a {{ buffer }} buffer: {{ hours }}, {{ working_days }} working days, **{{ cost }}**.
Finished by {{ finish }}. Working days available: {{ WORKDAYS(start, finish) }}.
`,
  get '1,000 formulas'() { return stress(1000); },
  get '10,000 formulas'() { return stress(10000); },
};
function stress(n) {
  const lines = ['# Stress test', '', `Change v0. All ${n} formulas depend on it.`, '', 'v0 = 1'];
  for (let i = 1; i < n; i++) lines.push(`v${i} = (v${i - 1} + ${i} * 2) / 1.5 - v${i >> 1} / 3`);
  return lines.join('\n');
}
