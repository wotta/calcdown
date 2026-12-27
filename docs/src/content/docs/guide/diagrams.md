---
title: Diagrams
description: Mermaid diagrams that use the values of the document.
---

[Mermaid](https://mermaid.js.org) makes diagrams from text. In Calcdown, a diagram can use the values of the document between `{{` and `}}`.

````calcdown output
budget = €900
people = 4
total = €640

```mermaid
flowchart LR
  B["Budget {{ budget }}"] --> T["Costs {{ total }}"]
  T --> P["{{ total / people }} each"]
```
````

## One line per row

A line with a column of a table is repeated for every row.

````calcdown output
[costs]
| Item | Price |
|---|---|
| Hotel | €474 |
| Train | €136.80 |
| Dinner | €328 |

```mermaid
pie title Costs of {{ SUM(costs.Price) }}
  "{{ costs.Item }}" : {{ costs.Price }}
```
````

## Good to know

- Between quotes you get the value as the document shows it, such as `€474.00`. Outside quotes, charts such as `pie` and `xychart` get the plain number.
- Directly after a letter or digit, `{{ }}` stays the hexagon shape of Mermaid: `A{{Text}}`.
- GitHub, GitLab and Obsidian draw the diagrams in the Markdown output.

To turn diagrams on in your own application, see [Extend the engine](/reference/extend/#charts-and-diagrams).
