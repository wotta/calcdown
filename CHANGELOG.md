# Changelog

`@calcdown/core` and `@calcdown/editor` always get the same version number.

## 0.2.0 (2026-12-28)

- **Editor:** components for React, Vue and Svelte, from `@calcdown/editor/react`, `/vue` and `/svelte`. The text works like in any other field: `value` and `onChange`, `v-model` or `bind:value`
- **Docs:** a page about installing, and two samples that gave an error in strict TypeScript

## 0.1.0 (2026-12-28)

First release.

- **Core:** variables, tables, units, money, percentages, dates and lists inside Markdown text, calculated with exact numbers
- **Core:** words for what you count, such as `€90 * 2 tickets`, and prices per night, day, week, month or year
- **Core:** `income =` as the total of the lines below, also with `-` and with amounts per week, month, quarter or year, and a warning for lines that a total does not count
- **Core:** numbers show two decimals, or as many as were written, and stay exact
- **Core:** conditions such as `">€10"` in `SUMIF` and `COUNTIF`, and `LOOKUP` to find a value in a table
- **Core:** comments with `//`, for a whole line or after a calculation
- **Core:** follows the notation of a locale, and only calculates again what changed
- **Core:** your own functions, units, variables, rates and blocks, with charts as an included extension
- **Demo:** saving and opening text files, a help window, new examples, and addresses that open an example, such as `/demo/?example=budget`
- **Editor:** results on a phone go where the text leaves room, and never cover it
- **Editor:** keys for phones, with a menu to add tables, charts, diagrams and functions
- **Core:** Mermaid diagrams with values of the document, as an included extension
- **Core:** output as Markdown, HTML, CSV, Excel and JSON
- **Editor:** a text field with highlighting, live results and charts, and Ctrl+/ to comment out lines
