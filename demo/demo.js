import { createEngine } from '@calcdown/core';
import { json } from '@calcdown/core/json';
import { markdown } from '@calcdown/core/markdown';
import { createEditor } from '@calcdown/editor';
import { examples } from './examples.js';

const [main, output, example, numbers, format, errors, errorsLabel, copy, stats] = ['main', 'output', 'example', 'numbers', 'format', 'errors', 'errorsLabel', 'copy', 'stats'].map(id => document.getElementById(id));
const renderers = { json, markdown };

for (const name in examples) example.add(new Option(name));
let stored = null;
try { stored = localStorage.calcdown ?? null; } catch { /* storage is optional */ }

const exampleOf = value => Object.keys(examples).find(name => examples[name] === value);
let loaded = exampleOf(stored) ?? example.value, editor;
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
    engine: createEngine({ numbers: numbers.value }),
    value,
    label: 'Markdown with formulas',
    onChange({ value, document, timing }) {
      stats.textContent = `${document.formulas.length.toLocaleString('en-US')} formulas · ${document.errorCount} errors · calculate ${timing.calculate.toFixed(1)} ms · update page ${timing.render.toFixed(1)} ms`;
      showOutput(document);
      try { localStorage.calcdown = value; } catch { /* storage is optional */ }
    },
  });
}
start(stored ?? examples[loaded]);

example.addEventListener('change', () => {
  if (editor.value !== examples[loaded] && !confirm('Replace your current document with this example?')) {
    example.value = loaded;
    return;
  }
  loaded = example.value;
  editor.value = examples[loaded];
});
numbers.addEventListener('change', () => start(editor.value));
format.addEventListener('change', () => showOutput(editor.document));
errors.addEventListener('change', () => showOutput(editor.document));
copy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(output.textContent);
  copy.textContent = 'Copied';
  setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
});
