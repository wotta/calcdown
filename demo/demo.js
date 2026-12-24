import { createEngine } from '@calcdown/core';
import { createEditor } from '@calcdown/editor';
import { examples } from './examples.js';

const ids = ['main', 'output', 'preview', 'example', 'locale', 'numbers', 'format', 'errors', 'errorsLabel', 'charts', 'comment', 'copy', 'excel', 'print', 'stats'];
const [main, output, preview, example, locale, numbers, format, errors, errorsLabel, charts, comment, copy, excel, print, stats] = ids.map(id => document.getElementById(id));

// From outputs.js, which can still be loading.
let outputs = globalThis.calcdownOutputs;
const createSettings = () => createEngine({ numbers: numbers.value, locale: locale.value || undefined, extensions: outputs && charts.checked ? [outputs.chart()] : [] });
let engine = createSettings();
locale.options[0].text = `Browser (${engine.locale})`;

// The examples are written with decimal points. This rewrites their amounts for languages that use a comma.
const exampleText = name => (engine.evaluate('1,5').ok ? examples[name].replace(/(\d)([.,])(?=\d)/g, (_, digit, sign) => digit + (sign === '.' ? ',' : '.')) : examples[name]);
for (const name in examples) example.add(new Option(name));
let stored = null;
try { stored = localStorage.calcdown ?? null; } catch { /* storage is optional */ }
const isExample = name => !!stored && stored.startsWith(name.endsWith('formulas') ? '# Stress test' : exampleText(name)) && exampleText(name) === stored;
let loaded = Object.keys(examples).find(isExample) ?? example.value;
example.value = loaded;

function outputOf(document) {
  if (!outputs) return '';
  const { csv, html, json, markdown } = outputs, options = { errors: errors.value };
  switch (format.value) {
    case 'markdown': return document.render(markdown, options);
    case 'html': return document.render(html, { ...options, page: true });
    case 'json': return document.render(json);
    case 'csv': return document.blocks.some(b => b.type === 'table') ? document.render(csv) : 'This document has no table.';
    default: return '';
  }
}
const MOST_SHOWN = 100_000;
let waiting;
/** Large documents wait for a pause in typing, because their output takes longer than a key. */
function updateOutput(document) {
  clearTimeout(waiting);
  if (format.value && document.lines.length > 500) waiting = setTimeout(showOutput, 500, document);
  else showOutput(document);
}
function showOutput(document) {
  clearTimeout(waiting);
  const isHtml = format.value === 'html', text = outputOf(document);
  output.hidden = !format.value || isHtml;
  preview.hidden = !isHtml;
  copy.hidden = !format.value;
  errorsLabel.hidden = !['markdown', 'html'].includes(format.value);
  main.classList.toggle('split', !!format.value);
  // Browsers need seconds to show millions of characters. Copy still gives all of it.
  output.textContent = isHtml ? '' : text.length > MOST_SHOWN ? `${text.slice(0, MOST_SHOWN)}\n\n… ${(text.length - MOST_SHOWN).toLocaleString(document.locale)} more characters. Copy gives all of them.` : text;
  if (isHtml) preview.srcdoc = text;
}

const container = document.createElement('div');
container.style.minHeight = 0;
main.prepend(container);
const editor = createEditor(container, {
  engine,
  value: stored ?? exampleText(loaded),
  label: 'Markdown with formulas',
  onChange({ value, document, timing }) {
    stats.textContent = `${document.formulaCount.toLocaleString(document.locale)} formulas · ${document.errorCount} errors · visible in ${timing.visible.toFixed(1)} ms · everything in ${timing.total.toFixed(1)} ms`;
    updateOutput(document);
    try { localStorage.calcdown = value; } catch { /* storage is optional */ }
  },
});

example.addEventListener('change', () => {
  if (editor.value !== exampleText(loaded) && !confirm('Replace your current document with this example?')) {
    example.value = loaded;
    return;
  }
  loaded = example.value;
  editor.value = exampleText(loaded);
});
for (const setting of [numbers, locale, charts]) {
  setting.addEventListener('change', () => {
    const unchanged = editor.value === exampleText(loaded);
    engine = editor.engine = createSettings();
    if (unchanged && editor.value !== exampleText(loaded)) editor.value = exampleText(loaded);
  });
}
for (const setting of [format, errors]) setting.addEventListener('change', () => showOutput(editor.document));

for (const button of [excel, print]) button.disabled = !outputs;
addEventListener('calcdown-outputs', () => {
  outputs = globalThis.calcdownOutputs;
  for (const button of [excel, print]) button.disabled = false;
  // The browser can have kept these choices from an earlier visit.
  if (charts.checked) engine = editor.engine = createSettings();
  if (format.value) showOutput(editor.document);
});

comment.addEventListener('click', () => editor.toggleComment());
copy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(outputOf(editor.document));
  copy.textContent = 'Copied';
  setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
});
excel.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([editor.document.render(outputs.xlsx)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  Object.assign(document.createElement('a'), { href: url, download: 'calcdown.xlsx' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
print.addEventListener('click', () => {
  const frame = Object.assign(document.createElement('iframe'), { srcdoc: editor.document.render(outputs.html, { page: true, errors: errors.value }) });
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  frame.addEventListener('load', () => {
    frame.contentWindow.addEventListener('afterprint', () => frame.remove());
    frame.contentWindow.print();
  });
  document.body.append(frame);
});
