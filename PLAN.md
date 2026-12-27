# Release plan

Goal: `@calcdown/core` and `@calcdown/editor` 0.1.0 on npm. Both have `"private": true` until phase 4, so they cannot be published by accident.

## Status

- [x] Engine with exact numbers, units, dates, locale and incremental updates
- [x] Editor with highlighting and live results
- [x] Outputs: Markdown, HTML, CSV, Excel, JSON
- [x] Extensions, with charts as the first one
- [x] README per package, with examples tested in a clean project

## Phase 1: decide

- [x] License: MIT
- [x] Public packages
- [x] Open this repository at release
- [x] Create the free npm organisation `calcdown`
- [x] Turn on two-factor authentication on the npm account

## Phase 2: try it

The way formulas are written is hard to change once others use it, so this comes before publishing.

- [x] Write at least five real notes: a budget, a quote, a trip, a time sheet, a shopping list
- [ ] Use both packages in one real application
- [ ] Turn every surprise into a case in `packages/core/tests/cases.json`
- [x] Open an exported file in Excel itself, and change its inputs there
- [ ] Load time under 500 ms on slow 4G with a 4x slower processor. The demo is right at the limit: 480 to 565 ms, depending on how busy the machine is

## Phase 3: prepare

- [x] Add `LICENSE` to the root and both packages, and set `license` in each `package.json`
- [x] Add `repository`, `homepage` and `keywords` to both packages
- [x] Replace the relative links between the READMEs, because they do not work on npm
- [x] Add `CHANGELOG.md`
- [x] Run tests and build on GitHub Actions for every push, on Node 22 and 24
- [x] Test the editor in Chrome, as part of `npm test`
- [x] State which browsers are supported. Only Chrome is tested; Firefox, Safari and phones are on hold

## Phase 4: publish

- [ ] Remove `"private": true` from both packages
- [ ] `npm test && npm run build`, then `npm pack --dry-run` per package to check its files
- [ ] Set the release date in `CHANGELOG.md`
- [ ] Make the GitHub repository public, so the links on npm work
- [ ] Link from the README to the website, and from the website to GitHub
- [ ] Take away "not on npm yet" on the website: the landing page and the pages about the engine and the editor
- [ ] `npm publish --access public` in `packages/core` first, then in `packages/editor`, which depends on it
- [ ] Install both in an empty project and run the README examples
- [ ] Tag the commit `v0.1.0` and push the tag

A published version cannot be replaced, only followed by a new one. Do not count on being able to remove it.

## Later

- Clock times, such as `09:00 - 17:30` in a time sheet
- Names with spaces inside formulas. Now `per person = 4` is used as `per_person`
- Publish from GitHub Actions, so no npm token is needed on a laptop
- Dutch function names and error messages, as an extension
- Temperature, time zones, trigonometry and logarithms
- Faster renaming, adding and removing of variables in documents with 10,000 formulas
- Long results that cover the end of a formula on phones
- Charts and diagrams in the editor on phones. Now they are only in the output there
