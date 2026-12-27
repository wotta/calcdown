# Calcdown

A spreadsheet you can read. Calcdown is a notepad calculator and plain-text spreadsheet: write a budget, a quote or a planning, and the answers appear while you type.

[Website](https://calcdown.woutervm.com) | [Demo](https://calcdown.woutervm.com/demo/) | [Guide](https://calcdown.woutervm.com/guide/start/) | [Examples](https://calcdown.woutervm.com/examples/)

```
Rent: €1,200
Energy: €150
sum                                  → €1,350.00
20% of sum                           → €270.00

salary = €2,500
salary * 12                          → €30,000.00

We need {{ chairs = 4 }} chairs, so {{ chairs * €12.50 }} in total.
```

A colon only labels a value, so `sum` counts it but `Rent * 12` stays text. Use `=` to give a value a name for formulas.

| Package | What it does |
|---|---|
| [`@calcdown/core`](packages/core) | Reads and calculates documents, and turns them into Markdown, HTML, CSV, Excel or JSON. Works in browsers and Node, without dependencies. |
| [`@calcdown/editor`](packages/editor) | A text field with highlighting and live results. Needs no framework. |

See the [release plan](PLAN.md) for what is still open.

## Development

```sh
npm install
npm test          # all tests, straight from the TypeScript source
npm run demo      # builds both packages and the page in demo/dist
npm run site      # builds the website in docs/dist, with the demo in it
npm run bench     # speed of large documents
```

The tests of the editor run in Chrome, which has to be installed.

Tests for formulas are data in `packages/core/tests/cases.json`, so a version in another language can use the same list.

The `prototype` folder holds the single-file version this started with.

## Colors

Combination [263](https://www.wada-sanzo-colors.com/combination/classic/263) from *A Dictionary of Color Combinations* by Sanzo Wada. Lighter tints of these four are the backgrounds.

| Color | Code | Used for |
|---|---|---|
| Slate Color | `#34454C` | Text |
| Burnt Sienna | `#AE5224` | Functions, errors, links and the most important buttons |
| Pinkish Cinnamon | `#EEB480` | Numbers |
| Turquoise Green | `#B5DECC` | Results |

## Website

The landing page and documentation are in `docs`, made with [Starlight](https://starlight.astro.build). It has its own packages, so run `npm install --prefix docs` once. After `npm run site`, `npm --prefix docs run dev` shows changes while you write.

Pages are Markdown files in `docs/src/content/docs`. A code block with the language `calcdown` becomes an example that readers can edit, and `calcdown output` also shows the finished document. The build stops when an example has a mistake. Use `calcdown mistakes` for an example that has to show one.

A page in `examples` shows a document from `demo/examples.js`, so the website and the demo always have the same one. To add one, write the document there, give it a name in `slugs`, and add a page with `calcdown output template=<name>`.

Every page needs a title that says what the reader wants to do, and its own description. The short name in the menu is `sidebar.label`. The build makes the image for shared links, the Markdown copy of each page (`/guide/tables.md`) and `llms.txt`.

## Publishing the website

The `Dockerfile` builds the website, with the demo at `/demo/`, and serves it with nginx on port 80. In [Coolify](https://coolify.io), add this repository as a new resource and choose:

| Setting | Value |
|---|---|
| Build pack | Dockerfile |
| Base directory | `/` |
| Ports exposes | `80` |

Only `calcdown.woutervm.com` can be found in search engines, so previews of pull requests stay out of them. On another address, change it in `demo/nginx.conf`, `demo/index.html`, `docs/astro.config.mjs` and `docs/public/robots.txt`.

To try it on your own computer: `docker build -t calcdown-site . && docker run --rm -p 8080:80 calcdown-site`

## Jenkins

The `Jenkinsfile` runs the tests on Node 22 and 24, and builds and checks the website. Use it in a Multibranch Pipeline. Jenkins needs the Docker Pipeline plugin and an x64 Linux agent that can use Docker. Node and Chrome come from `ci/Dockerfile`.

## License

[MIT](LICENSE). See the [changelog](CHANGELOG.md) for what changed per version.
