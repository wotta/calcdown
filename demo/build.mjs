import { copyFileSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createEngine } from '@calcdown/core';
import { build } from 'esbuild';
import { lineHtml } from '../packages/editor/dist/line.js';
import { examples, exampleText, slugs } from './examples.js';

const path = name => new URL(name, import.meta.url);
const bundle = async entry => (await build({ entryPoints: [path(entry).pathname], bundle: true, minify: true, format: 'esm', target: 'es2022', charset: 'utf8', write: false })).outputFiles[0].text.trim();

const [script, outputs, style] = await Promise.all([bundle('demo.js'), bundle('outputs.js'), bundle('../packages/editor/style.css')]);
// async lets the editor start before the rest of the page has arrived.
const moduleTag = code => `<script type="module" async>${code.replaceAll('</script', '<\\/script')}</script>`;
const engine = createEngine({ locale: 'en-US' }), escape = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const lines = ['1200 + 150 + 400', '€250 + 21%', '20% off €80', '€40/month * 1 year', '2 h 30 min + 45 min', '5 km to mi', '2027-01-31 + 1 month'].map(line => {
  const result = engine.evaluate(line);
  if (!result.ok) throw new Error(`"${line}" in the help gives "${result.error.message}"`);
  return `<li>${escape(line)} <b>${escape(result.text)}</b></li>`;
});
const templates = Object.entries(slugs).map(([slug, name]) => {
  if (!examples[name]) throw new Error(`There is no example called ${name}`);
  return `<li><a href="?example=${slug}">${name}</a> (<a href="../examples/${slug}/">how it works</a>)</li>`;
});
// What new visitors see until the script has arrived: the first example, the way the editor draws it. Without dates, all kinds of
// English and all kinds of Dutch write it the same.
const first = [['en', 'en-US'], ['nl', 'nl-NL']].map(([language, locale]) => {
  const document = createEngine({ locale }).run(exampleText(Object.keys(examples)[0], locale === 'nl-NL'));
  if (document.errorCount) throw new Error(`The first example has mistakes in ${locale}`);
  return `<div class="calcdown-editor first" lang="${language}" hidden><div class="calcdown-mirror">${document.lines.map((_, line) => `<div>${lineHtml(document, line)}</div>`).join('')}</div></div>`;
});
const page = readFileSync(path('index.html'), 'utf8')
  .replace('<!-- editor style -->', () => `<style>${style}</style>`)
  .replace('<!-- first -->', () => first.join(''))
  .replace('<!-- lines -->', () => lines.join('\n'))
  .replace('<!-- examples -->', () => templates.join('\n'))
  .replace('<!-- script -->', () => `${moduleTag(script)}\n${moduleTag(outputs)}`);
mkdirSync(path('dist'), { recursive: true });
writeFileSync(path('dist/index.html'), page);
// Loaded by the page when there is a diagram.
copyFileSync(path('../node_modules/mermaid/dist/mermaid.min.js'), path('dist/mermaid.min.js'));
console.log(`Open ${path('dist/index.html').pathname}`);
