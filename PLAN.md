# Release plan

Goal: `@calcdown/core` and `@calcdown/editor` 0.1.0 on npm. Only a tag in Jenkins and an approval on npm make them public.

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
- [x] First result under 500 ms on slow 4G with a 4x slower processor. New visitors of the demo see it after about 290 ms, because the first example is already in the page. The editor itself works after about 550 ms

## Phase 3: prepare

- [x] Add `LICENSE` to the root and both packages, and set `license` in each `package.json`
- [x] Add `repository`, `homepage` and `keywords` to both packages
- [x] Replace the relative links between the READMEs, because they do not work on npm
- [x] Add `CHANGELOG.md`
- [x] Run tests and build on Jenkins for every push, on Node 22 and 24
- [x] Test the editor in Chrome, as part of `npm test`
- [x] State which browsers are supported. Only Chrome is tested; Firefox, Safari and phones are on hold

## Phase 4: publish

Jenkins does most of this. The steps are in `README.md` under "Releasing".

- [x] Pack both packages in every build, install them in an empty project, and try them in Node 20, Node 24 and Chrome
- [x] Upload a tag to npm from Jenkins, where it waits for approval, and check it after that
- [x] Make the organization `calcdown` on npm, and a token that can only stage
- [x] Add the token and "Discover tags" in Jenkins
- [ ] Decide about the email address in the git history, before the repository is public
- [x] Make the GitHub repository public, so the links on npm work
- [x] In a pull request: `node ci/release.mjs prepare 0.1.0`, and no more "not on npm yet"
- [x] A link from the website to GitHub, once the repository is public
- [x] Push the tag `v0.1.0`, build it in Jenkins and approve both packages on npm

A published version cannot be replaced, only followed by a new one. Do not count on being able to remove it.

## Being found

**Who it is for:** people who work something out for themselves, such as a budget, a trip or a choice between two things, and now do that in a notes app or on paper. It is not positioned for sending quotes or invoices. Developers who want this in their own application are the second group, and get more attention after the release.

**What it is called:** a **text editor that calculates**. "Notepad calculator" is the word that similar tools use, so it is in the descriptions. For developers it is a **calculation engine for TypeScript**. Markdown is an extra, not the first thing to say.

How often people search for these words is not known, and nobody has tested yet whether this group wants Calcdown. So first:

- [ ] Ask five people who keep sums in their notes to redo a real one in the demo. Ask a week later whether they used it again, and for what

- [x] A title and description per page that say what the reader wants to do
- [x] Example pages: car, budget, trip, bill and planning
- [x] Text, links and `?example=` addresses for the demo
- [x] Images for shared links, structured data without made-up ratings, `robots.txt`, and previews kept out of search engines
- [x] Markdown copies and `llms.txt`. Useful for people with a coding assistant. Google does not use them
- [ ] Add the website to Google Search Console and Bing Webmaster Tools, and send in `sitemap-index.xml`
- [ ] After 4 to 8 weeks: see which searches show which page, and change titles where they do not match

After the release:

- [ ] GitHub: description, website, topics and a preview image of 1280 by 640
- [x] A page about installing, with the editor in React, Vue and Svelte
- [x] Release 0.2.0 with components for React, Vue and Svelte
- [ ] A comparison with other notepad calculators, only with facts that were checked
- [ ] Say "open source" in titles and descriptions

Not doing: FAQ pages for search engines, a page per conversion, or a blog without a plan to keep it going.

## Later

- Clock times, such as `09:00 - 17:30` in a time sheet
- Names with spaces inside formulas. Now `per person = 4` is used as `per_person`
- Publish from Jenkins, so no npm token is needed on a laptop
- Dutch function names and error messages, as an extension
- Temperature, time zones, trigonometry and logarithms
- Faster renaming, adding and removing of variables in documents with 10,000 formulas
- Long results that cover the end of a formula on phones
- Charts and diagrams in the editor on phones. Now they are only in the output there
