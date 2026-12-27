export const examples = {
  'Tour of everything': `# Weekend in Antwerp

Change any number. Results appear on the same line as you type.

people = 4
nights = 2
budget = €900

[costs]
| Item | Category | Price | Count | Total |
|---|---|---|---|---|
| Hotel room | stay | €118.50 | =people / 2 * nights | =C2 * D2 |
| Train | travel | €34.20 | =people | =C3 * D3 |
| Dinner | food | €41 | =people * nights | =C4 * D4 |
| Museum | fun | €12 | =people | =C5 * D5 |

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
  '50/30/20 budget': `# Household budget with the 50/30/20 rule

Half of the income goes to needs, 30% to wants and 20% to savings. This is a middle-income household in the Netherlands. Change any amount to make it yours.

income = €49,500 / 12

[spending]
| Item | Pot | Monthly |
|---|---|---|
| Housing | needs | €1,206 |
| Food | needs | €464 |
| Transport | needs | €412 |
| Insurance | needs | €279 |
| Phone | needs | €128 |
| Local taxes | needs | €62 |
| Health | needs | €60 |
| Education | needs | €46 |
| Recreation | wants | €315 |
| Furniture | wants | €238 |
| Eating out | wants | €172 |
| Clothes | wants | €145 |
| Alcohol | wants | €127 |
| Charity | wants | €15 |

needs = SUMIF(spending.Pot, "needs", spending.Monthly)
wants = SUMIF(spending.Pot, "wants", spending.Monthly)
savings = income - needs - wants

[plan]
| Pot | Rule | Target | Now | Share |
|---|---|---|---|---|
| Needs | 50% | =B2 * income | =needs | =ROUND(D2 / income to %) |
| Wants | 30% | =B3 * income | =wants | =ROUND(D3 / income to %) |
| Savings | 20% | =B4 * income | =savings | =ROUND(D4 / income to %) |

Of {{ income }} a month, {{ savings }} is left to save. The rule asks for {{ plan.C4 }}, so this household {{ IF(savings >= plan.C4, "saves enough", "is " & plan.C4 - savings & " short") }}.

\`\`\`chart bar
title: The rule and this household
labels: plan.Pot
Rule: plan.Target
Now: plan.Now
\`\`\`

## Getting to 20%

Small changes together close the gap. These are ideas, so fill in your own.

[changes]
| Change | Saves |
|---|---|
| Compare energy and phone plans | €70 |
| Plan meals and waste less food | €60 |
| Take the bike for short trips | €60 |
| Eat out one time less | €80 |
| Buy furniture second-hand | €60 |
| Wait a week before buying | €40 |

new_savings = savings + SUM(changes.Saves)

That makes {{ new_savings }} a month, or {{ ROUND(new_savings / income to %) }} of the income. {{ IF(new_savings >= plan.C4, "The 20% is reached.", "Still " & plan.C4 - new_savings & " to go.") }}

## Saving goals

start = 2027-01-01

[goals]
| Goal | Amount | Saved | Share | Months | Ready |
|---|---|---|---|---|---|
| Buffer | =3 * needs | €3,000 | 50% | =CEIL((B2 - C2) / (D2 * new_savings)) | =start + E2 * 1 month |
| Summer holiday | €2,000 | €500 | 30% | =CEIL((B3 - C3) / (D3 * new_savings)) | =start + E3 * 1 month |
| Washing machine | €700 | €0 | 20% | =CEIL((B4 - C4) / (D4 * new_savings)) | =start + E4 * 1 month |

Share is the part of the monthly saving that goes to a goal. {{ IF(SUM(goals.Share) = 100%, "Together they use all of it.", "Together they use " & SUM(goals.Share) & " of it, so change them until it is 100%.") }}

The buffer covers three months of needs and is full in {{ goals.E2 }} months. Without the changes above it would take {{ CEIL((goals.B2 - goals.C2) / (goals.D2 * savings)) }}. When a goal is reached, its share can go to the others.

\`\`\`mermaid
gantt
  title Saving goals
  dateFormat YYYY-MM-DD
  axisFormat %m-%Y
  tickInterval 3month
  {{ goals.Goal }} :{{ start }}, {{ goals.Ready }}
\`\`\`

## Sources

- Income: median disposable income of households in 2025, CBS table 86380NED. Taxes and health insurance are already taken off.
- Spending: what an average household spent in 2020, the latest year in CBS table 83676NED, divided by 12. Prices rose 25% from 2020 to 2025 according to CBS, so that is added. Housing includes water and energy, insurance includes personal care, phone includes internet, eating out includes hotels and alcohol includes tobacco. Which pot an item goes in is a choice.
- The changes and goals are made up.
`,
  'Splitting a bill': `# Dinner with friends

Six friends share the dinner. Two of them also share the drinks.

dinner = €240
drinks = €30

each = dinner / 6 people
with_drinks = each + drinks / 2 people

| Friend | Pays |
|---|---|
| Friend 1 | =with_drinks |
| Friend 2 | =with_drinks |
| Friend 3 | =each |
| Friend 4 | =each |
| Friend 5 | =each |
| Friend 6 | =each |
`,
  'Charts': `# Charts

A chart is drawn from the values of this document. On a small screen, open it as HTML to see the result.

[costs]
| Item | Budget | Spent |
|---|---|---|
| Hotel | €450 | €474.00 |
| Train | €150 | €136.80 |
| Dinner | €250 | €328.00 |
| Museum | €60 | €48.00 |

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
| Month | Visitors |
|---|---|
| 2027-01-01 | 1840 |
| 2027-02-01 | 2310 |
| 2027-03-01 | 2150 |
| 2027-04-01 | 3275 |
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
| Item | Kind | Price | Start | Days |
|---|---|---|---|---|
| Hotel | stay | €474.00 | 2027-01-08 | 2 |
| Train | travel | €136.80 | 2027-01-08 | 1 |
| Dinner | food | €328.00 | 2027-01-09 | 1 |
| Museum | fun | €48.00 | 2027-01-10 | 1 |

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
| Task | Estimate | Cost |
|---|---|---|
| Design | 24 h | =B2 * rate |
| Build | 80 h | =B3 * rate |
| Testing | 20 h | =B4 * rate |

hours = SUM(tasks.Estimate) + buffer
cost = hours * rate
working_days = CEIL(hours / 8 h)
finish = start + CEIL(working_days / 5) * 1 week - 3 days

With a {{ buffer }} buffer: {{ hours }}, {{ working_days }} working days, **{{ cost }}**.
Finished by {{ finish }}. Working days available: {{ WORKDAYS(start, finish) }}.
`,
  'Quote with VAT': `# Quote for painting two rooms

The living room and the hall, with paint included.

date = 2027-03-01
rate = 48 EUR/h
vat = 21%

[work]
| Work | Hours | Cost |
|---|---|---|
| Sanding and filling | 6 h | =B2 * rate |
| Walls | 14 h | =B3 * rate |
| Doors and frames | 8 h | =B4 * rate |

[materials]
| Material | Price | Count | Cost |
|---|---|---|---|
| Wall paint, 10 liters | €64.50 | 2 | =B2 * C2 |
| Primer | €21.95 | 1 | =B3 * C3 |
| Tape and filler | €18.40 | 1 | =B4 * C4 |

subtotal = SUM(work.Cost) + SUM(materials.Cost)
total = subtotal + vat

The price is **{{ total }}**, including {{ vat of subtotal }} VAT.

- To pay before the start: {{ 30% of total }}
- This quote is valid until {{ date + 30 days }}
`,
  'Hours and invoice': `# Invoice for March

rate = 75 EUR/h
sent = 2027-03-31
vat = 21%

[hours]
| Date | Work | Time |
|---|---|---|
| 2027-03-04 | Kick-off and planning | 2 h 30 min |
| 2027-03-11 | Design | 6 h |
| 2027-03-18 | Building | 7 h 45 min |
| 2027-03-25 | Changes after review | 3 h 15 min |

worked = SUM(hours.Time) to h
subtotal = worked * rate
total = subtotal + vat

| | Amount |
|---|---|
| {{ worked }} at {{ rate }} | =subtotal |
| VAT | =vat of subtotal |
| **To pay** | =total |

Please pay {{ total }} before {{ sent + 14 days }}.
`,
  'Trip budget': `# Driving to Copenhagen

people = 3
nights = 4
budget = €1,500

distance = 780 km
fuel_price = 1.95 EUR/L

fuel = distance * 2 * 6.4 L / 100 km
driving = distance / 95 km/h

[costs]
| Item | Cost |
|---|---|
| Fuel | =fuel * fuel_price |
| Bridge and ferry | €130 |
| Apartment | =€145 * nights |
| Food | =€30 * people * nights |

total = SUM(costs.Cost)

The trip costs {{ total }}, or {{ total / people }} each. One way is {{ driving to h }} of driving.

{{ IF(total <= budget, "That leaves " & budget - total & " for fun", "That is " & total - budget & " over budget") }}.
`,
  get '1,000 formulas'() { return stress(1000); },
  get '10,000 formulas'() { return stress(10000); },
};
/** Names in addresses, such as /examples/budget/ and /demo/?example=budget. */
export const slugs = {
  budget: '50/30/20 budget',
  'quote-with-vat': 'Quote with VAT',
  'hours-and-invoice': 'Hours and invoice',
  'trip-budget': 'Trip budget',
  'project-planning': 'Project planning',
  'split-a-bill': 'Splitting a bill',
};
function stress(n) {
  const lines = ['# Stress test', '', `Change v0. All ${n} formulas depend on it.`, '', 'v0 = 1'];
  for (let i = 1; i < n; i++) lines.push(`v${i} = (v${i - 1} + ${i} * 2) / 1.5 - v${i >> 1} / 3`);
  return lines.join('\n');
}
