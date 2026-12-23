# Release plan

Goal: `@calcdown/core` and `@calcdown/editor` 0.1.0 on npm. Both have `"private": true` until phase 4, so they cannot be published by accident.

## Status

- [x] Engine with exact numbers, units, dates, locale and incremental updates
- [x] Editor with highlighting and live results
- [x] Outputs: Markdown, HTML, CSV, Excel, JSON
- [x] Extensions, with charts as the first one
- [x] README per package, with examples tested in a clean project

## Phase 1: decide

- [ ] License. Suggestion: MIT when the packages are public
- [ ] Public or private packages. Private ones need a paid npm plan
- [ ] Keep this repository private, or open it at release. A public package shows its compiled code either way
- [ ] Create the free npm organisation `calcdown` at https://www.npmjs.com/org/create, with two-factor authentication on the account
- [ ] Fallback when that name is taken: `@<npm username>/calcdown-core` and `@<npm username>/calcdown-editor`

## Phase 2: try it

The way formulas are written is hard to change once others use it, so this comes before publishing.

- [ ] Write at least five real notes: a budget, a quote, a trip, a time sheet, a shopping list
- [ ] Use both packages in one real application
- [ ] Turn every surprise into a case in `packages/core/tests/cases.json`
- [ ] Open an exported file in Excel itself. So far it was only checked with another reader
- [ ] Measure load time on a quiet machine. Goal: under 500 ms on slow 4G with a 4x slower processor

## Phase 3: prepare

- [ ] Add `LICENSE` to the root and both packages, and set `license` in each `package.json`
- [ ] Add `repository`, `homepage` and `keywords` to both packages
- [ ] Replace the relative links between the READMEs, because they do not work on npm
- [ ] Add `CHANGELOG.md`
- [ ] Run tests and build on GitHub Actions for every push, on Node 22 and 24
- [ ] State which browsers are supported. Only Chrome is tested; Firefox, Safari and phones are on hold

## Phase 4: publish

- [ ] Remove `"private": true` from both packages
- [ ] `npm test && npm run build`, then `npm pack --dry-run` per package to check its files
- [ ] `npm publish --access public` in `packages/core` first, then in `packages/editor`, which depends on it
- [ ] Install both in an empty project and run the README examples
- [ ] Tag the commit `v0.1.0` and push the tag

A published version cannot be replaced, only followed by a new one. Do not count on being able to remove it.

## Later

- Publish from GitHub Actions, so no npm token is needed on a laptop
- Dutch function names and error messages, as an extension
- Temperature, time zones, trigonometry and logarithms
- Faster renaming, adding and removing of variables in documents with 10,000 formulas
- Long results that cover the end of a formula on phones
