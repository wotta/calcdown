# Calcdown

A spreadsheet you can read. Calcdown is a text editor that calculates: write down what you know, and the answers appear next to your words.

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

The `Jenkinsfile` runs the tests on Node 22 and 24, and builds and checks the website. Use it in a Multibranch Pipeline. Jenkins needs the Docker Pipeline plugin and an x64 Linux agent that can use Docker. Node and Chrome come from `ci/Dockerfile`. Every build also packs both packages, installs them in an empty project and tries them there. The files are with the build in Jenkins.

## Releasing

Jenkins uploads a release to npm, but it only becomes public after you approve it with your second factor. npm calls this [staged publishing](https://docs.npmjs.com/staged-publishing/). Jenkins can't use the login without a token that npm has for some other services.

Once:

1. Make the organization `calcdown` on npmjs.com, and turn on two-factor authentication for your account.
2. Make a granular access token for the scope `@calcdown` with **Read and write (stage only)**. It can upload versions, but not make them public.
3. In Jenkins, add it as a **Secret text** credential with the ID `npm-stage-token`. Tokens expire, so put the date in your calendar.
4. In the Multibranch Pipeline, or the folder it is in, add the behavior **Discover tags**. A filter by name has to let `v*` through.
5. To build new tags without a click, install the plugin [Basic Branch Build Strategies](https://plugins.jenkins.io/basic-branch-build-strategies/). Add the build strategies **Regular branches**, **Change requests** and **Tags**. With only **Tags**, Jenkins no longer builds the others.

For every release:

1. On a new branch, run `node ci/release.mjs prepare 0.2.0`. It sets the version and the date in the changelog, and lists what is left to do. The changelog needs a part called `## 0.2.0 (not released yet)`.
2. Merge the pull request.
3. `git switch main && git pull`, then `git tag v0.2.0 && git push origin v0.2.0`.
4. Jenkins builds the tag. Without the plugin from step 5 above, start that build yourself. It runs all checks and uploads both packages. Once a build of a tag has succeeded, building that tag again does nothing.
5. On npmjs.com, approve `@calcdown/core` first, and then `@calcdown/editor`, which needs it.
6. Go back to Jenkins and confirm. It installs both from npm and tries them.

`node ci/release.mjs stage --dry-run` shows what would be uploaded, after `node ci/check-packages.mjs`. A published version can't be replaced, only followed by a new one.

## License

[MIT](LICENSE). See the [changelog](CHANGELOG.md) for what changed per version.
