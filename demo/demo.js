import { createEngine } from '@calcdown/core';
import { createEditor } from '@calcdown/editor';
import { examples, slugs } from './examples.js';

const ids = ['main', 'output', 'preview', 'example', 'locale', 'numbers', 'format', 'errors', 'errorsLabel', 'charts', 'diagrams', 'comment', 'copy', 'excel', 'print', 'open', 'stats', 'help', 'helpText', 'openFile', 'saveFile', 'file'];
const [main, output, preview, example, locale, numbers, format, errors, errorsLabel, charts, diagrams, comment, copy, excel, print, openOutput, stats, help, helpText, openFile, saveFile, file] = ids.map(id => document.getElementById(id));

// From outputs.js, which can still be loading.
let outputs = globalThis.calcdownOutputs;
// Mermaid is large, so it is only loaded when there is a diagram to draw.
let mermaidLoading, diagramExtension, diagramCount = 0;
// Combination 263 of Sanzo Wada, as in the editor.
const colors = { text: '#34454C', accent: '#AE5224', cinnamon: '#EEB480', turquoise: '#B5DECC', soft: ['#FCF2E8', '#E5F3ED', '#F9E2CF', '#EBECED'] };
function loadMermaid() {
  return (mermaidLoading ??= new Promise((done, failed) => {
    const script = Object.assign(document.createElement('script'), { src: 'mermaid.min.js' });
    script.onerror = () => {
      alert('Mermaid could not be loaded, so diagrams are not drawn.');
      failed(new Error('Mermaid could not be loaded'));
    };
    script.onload = () => {
      globalThis.mermaid.initialize({
        startOnLoad: false, suppressErrorRendering: true, theme: 'base', flowchart: { wrappingWidth: 240 }, gantt: { useWidth: 720 },
        themeVariables: {
          fontFamily: '"Source Sans 3", Calibri, system-ui, sans-serif', primaryColor: colors.soft[0], primaryTextColor: colors.text, primaryBorderColor: colors.accent, lineColor: colors.text,
          secondaryColor: colors.soft[1], tertiaryColor: colors.soft[2], pie1: colors.cinnamon, pie2: colors.turquoise, pie3: '#CCD0D2', pie4: '#DBB19C', pie5: colors.soft[2], pie6: colors.soft[1], pieOpacity: '1', pieStrokeColor: '#fff', pieOuterStrokeColor: '#fff',
        },
      });
      done();
    };
    document.head.append(script);
  }));
}
// The HTML output has the diagrams that are ready, so it is made again when one is.
let refreshing;
function diagramDone() {
  clearTimeout(refreshing);
  refreshing = setTimeout(() => { if (format.value === 'html') showOutput(editor.document); }, 50);
}
function extensions() {
  if (!outputs) return [];
  diagramExtension ??= outputs.mermaid({
    render: source => loadMermaid().then(() => globalThis.mermaid.render(`calcdown-diagram-${diagramCount++}`, source)).then(drawing => drawing.svg).finally(diagramDone),
  });
  return [...(charts.checked ? [outputs.chart()] : []), ...(diagrams.checked ? [diagramExtension] : [])];
}
const createSettings = () => createEngine({ numbers: numbers.value, locale: locale.value || undefined, extensions: extensions() });
let engine = createSettings();
locale.options[0].text = `Browser (${engine.locale})`;

// The examples are written with decimal points. This rewrites their amounts for languages that use a comma.
const exampleText = name => (engine.evaluate('1,5').ok ? examples[name]?.replace(/(\d)([.,])(?=\d)/g, (_, digit, sign) => digit + (sign === '.' ? ',' : '.')) : examples[name]);
for (const name in examples) example.add(new Option(name));
let stored = null, storedName;
try { stored = localStorage.calcdown ?? null; storedName = localStorage.calcdownExample; } catch { /* storage is optional */ }
const isExample = name => !!stored && stored.startsWith(name.endsWith('formulas') ? '# Stress test' : exampleText(name)) && exampleText(name) === stored;
const names = Object.keys(examples), heading = text => text.split('\n', 1)[0];
/** The example this document started as, also after it was edited. Empty when that is not known. */
function startedAs() {
  if (stored === null) return names[0];
  return names.find(isExample) ?? names.find(name => name === storedName)
    ?? names.find(name => !name.endsWith('formulas') && heading(exampleText(name)) === heading(stored)) ?? '';
}
// An address such as ?example=budget opens that example, but never throws away someone's own text without asking.
const asked = slugs[new URLSearchParams(location.search).get('example')];
if (asked && (stored === null || names.some(isExample) || confirm(`Replace your current document with the example "${asked}"?`))) {
  stored = null;
  storedName = asked;
}
if (location.search) history.replaceState(null, '', location.pathname);
let loaded = stored === null && storedName === asked && asked ? asked : startedAs();
const ownText = Object.assign(new Option('Your own text', ''), { hidden: true });
if (!loaded) example.add(ownText, 0);
example.value = loaded;

function outputOf(document, kind = format.value) {
  if (!outputs) return '';
  const { csv, html, json, markdown } = outputs, options = { errors: errors.value };
  switch (kind) {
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
  openOutput.textContent = format.value ? 'Open in new tab' : 'Open as HTML';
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
    try { localStorage.calcdown = value; localStorage.calcdownExample = loaded; } catch { /* storage is optional */ }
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
for (const setting of [numbers, locale, charts, diagrams]) {
  setting.addEventListener('change', () => {
    const unchanged = editor.value === exampleText(loaded);
    engine = editor.engine = createSettings();
    if (unchanged && editor.value !== exampleText(loaded)) editor.value = exampleText(loaded);
  });
}
for (const setting of [format, errors]) setting.addEventListener('change', () => showOutput(editor.document));

for (const button of [excel, print, openOutput]) button.disabled = !outputs;
outputs?.createKeys(editor);
addEventListener('calcdown-outputs', () => {
  outputs = globalThis.calcdownOutputs;
  outputs.createKeys(editor);
  for (const button of [excel, print, openOutput]) button.disabled = false;
  if (charts.checked || diagrams.checked) engine = editor.engine = createSettings();
  if (format.value) showOutput(editor.document);
});

/** Downloads a file that is made here. */
function download(content, type, name) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let saved = null;
saveFile.addEventListener('click', () => {
  // The first line is often the title.
  const title = heading(editor.value).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60);
  download(editor.value, 'text/plain;charset=utf-8', `${title || 'calcdown'}.txt`);
  saved = editor.value;
});
openFile.addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const [chosen] = file.files;
  if (!chosen) return;
  const text = (await chosen.text()).replaceAll('\r\n', '\n').replace(/^\uFEFF/, '');
  // The same file can be chosen again.
  file.value = '';
  if (editor.value.trim() && ![saved, exampleText(loaded)].includes(editor.value) && !confirm(`Replace your current document with "${chosen.name}"?`)) return;
  if (!ownText.parentNode) example.add(ownText, 0);
  loaded = example.value = '';
  editor.value = saved = text;
});
help.addEventListener('click', () => helpText.showModal());
// A click next to the window closes it.
helpText.addEventListener('click', event => { if (event.target === helpText) helpText.close(); });
comment.addEventListener('click', () => editor.toggleComment());
copy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(outputOf(editor.document));
  copy.textContent = 'Copied';
  setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
});
excel.addEventListener('click', () => {
  download(editor.document.render(outputs.xlsx), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'calcdown.xlsx');
});
/** On a small screen the editor draws no diagrams, so they can still have to be made. */
async function diagramsReady(document) {
  const pending = () => document.extensionLines.map(line => document.drawExtension(line)).find(drawing => drawing.ok && drawing.pending)?.pending;
  for (let next = pending(); next; next = pending()) await next;
}
openOutput.addEventListener('click', async () => {
  const kind = format.value || 'html', { document } = editor;
  // Browsers only allow a new tab right after the click, so it is opened before the diagrams are ready.
  const tab = open('', '_blank');
  if (!tab) return alert('Your browser blocked the new tab.');
  if (kind === 'html') {
    tab.document.body.textContent = 'Loading…';
    await diagramsReady(document);
  }
  // The page is part of this site when it is opened like this, so nothing in it may run as a script.
  const text = outputOf(document, kind), isHtml = kind === 'html';
  const content = isHtml ? text.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="script-src 'none'">`) : text;
  // The address stays valid as long as this page is open, so the new tab can be reloaded.
  tab.location.replace(URL.createObjectURL(new Blob([content], { type: `text/${isHtml ? 'html' : 'plain'};charset=utf-8` })));
});
print.addEventListener('click', async () => {
  await diagramsReady(editor.document);
  const frame = Object.assign(document.createElement('iframe'), { srcdoc: editor.document.render(outputs.html, { page: true, errors: errors.value }) });
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  frame.addEventListener('load', () => {
    frame.contentWindow.addEventListener('afterprint', () => frame.remove());
    frame.contentWindow.print();
  });
  document.body.append(frame);
});
