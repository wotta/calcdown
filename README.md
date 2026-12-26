# Calcdown

Calculations inside Markdown text. Results appear while you type, like a spreadsheet you can write in.

```
Rent: €1,200
Energy: €150
sum                                  → €1,350.00
20% of sum                           → €270.00

We need {{ chairs = 4 }} chairs, so {{ chairs * €12.50 }} in total.
```

| Package | What it does |
|---|---|
| [`@calcdown/core`](packages/core) | Reads and calculates documents, and turns them into Markdown, HTML, CSV, Excel or JSON. Works in browsers and Node, without dependencies. |
| [`@calcdown/editor`](packages/editor) | A text field with highlighting and live results. Needs no framework. |

See the [release plan](PLAN.md) for what is still open.

## Development

```sh
npm install
npm test          # all tests, straight from the TypeScript source
npm run demo      # builds both packages and demo/dist/index.html
npm run bench     # speed of large documents
```

The tests of the editor run in Chrome, which has to be installed.

Tests for formulas are data in `packages/core/tests/cases.json`, so a version in another language can use the same list.

The `prototype` folder holds the single-file version this started with.

## License

[MIT](LICENSE). See the [changelog](CHANGELOG.md) for what changed per version.
