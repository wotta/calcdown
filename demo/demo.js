import { createEngine } from '@calcdown/core';
import { json } from '@calcdown/core/json';
import { markdown } from '@calcdown/core/markdown';
import { createEditor } from '@calcdown/editor';
import { examples } from './examples.js';

const [main, output, example, locale, numbers, format, errors, errorsLabel, copy, stats] = ['main', 'output', 'example', 'locale', 'numbers', 'format', 'errors', 'errorsLabel', 'copy', 'stats'].map(id => document.getElementById(id));
const renderers = { json, markdown };

for (const name in examples) example.add(new Option(name));
let stored = null;
try { stored = localStorage.calcdown ?? null; } catch { /* storage is optional */ }

let engine, editor, loaded = example.value;
function createSettings() {
  engine = createEngine({ numbers: numbers.value, locale: locale.value || undefined });
  locale.options[0].text = `Browser (${createEngine().locale})`;
}
createSettings();

// The examples are written with decimal points. This rewrites their amounts for languages that use a comma.
const usesComma = () => engine.evaluate('1,5').ok;
const exampleText = name => (usesComma() ? examples[name].replace(/(\d)([.,])(?=\d)/g, (_, digit, sign) => digit + (sign === '.' ? ',' : '.')) : examples[name]);
const exampleOf = value => Object.keys(examples).find(name => exampleText(name) === value);
loaded = exampleOf(stored) ?? loaded;
example.value = loaded;

function showOutput(document) {
  const renderer = renderers[format.value];
  output.hidden = copy.hidden = !renderer;
  errorsLabel.hidden = format.value !== 'markdown';
  main.classList.toggle('split', !!renderer);
  output.textContent = renderer ? document.render(renderer, { errors: errors.value }) : '';
}
function start(value) {
  editor?.destroy();
  const container = document.createElement('div');
  container.style.minHeight = 0;
  main.querySelector('div')?.remove();
  main.prepend(container);
  editor = createEditor(container, {
    engine,
    value,
    label: 'Markdown with formulas',
    onChange({ value, document, timing }) {
      stats.textContent = `${document.formulaCount.toLocaleString(document.locale)} formulas · ${document.errorCount} errors · visible in ${timing.visible.toFixed(1)} ms · everything in ${timing.total.toFixed(1)} ms`;
      showOutput(document);
      try { localStorage.calcdown = value; } catch { /* storage is optional */ }
    },
  });
}
start(stored ?? exampleText(loaded));

example.addEventListener('change', () => {
  if (editor.value !== exampleText(loaded) && !confirm('Replace your current document with this example?')) {
    example.value = loaded;
    return;
  }
  loaded = example.value;
  editor.value = exampleText(loaded);
});
for (const setting of [numbers, locale]) {
  setting.addEventListener('change', () => {
    const isExample = editor.value === exampleText(loaded);
    createSettings();
    start(isExample ? exampleText(loaded) : editor.value);
  });
}
format.addEventListener('change', () => showOutput(editor.document));
errors.addEventListener('change', () => showOutput(editor.document));
copy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(output.textContent);
  copy.textContent = 'Copied';
  setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
});
