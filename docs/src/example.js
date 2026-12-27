import { html } from '@calcdown/core/html';
import { engineWith } from './engine.js';

const engine = engineWith();
const escape = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/**
 * An example with its results, which the browser replaces with an editor.
 * Flags: `output` also shows the finished document, `mistakes` is for examples that have to show errors.
 */
export function exampleHtml(code, flags = []) {
  const document = engine.run(code);
  document.calculate(Infinity);
  const failed = document.formulas.filter(formula => !formula.result.ok);
  if (failed.length && !flags.includes('mistakes')) throw new Error(`An example in the docs has a mistake: ${failed.map(f => `"${f.source}" gives "${f.result.error.message}"`).join(', ')}\n\n${code}`);
  if (!flags.includes('mistakes') && html(document, { errors: 'show' }).includes('class="calcdown-error"')) throw new Error(`A chart or diagram in the docs can't be drawn:\n\n${code}`);
  if (!failed.length && flags.includes('mistakes')) throw new Error(`An example in the docs should have a mistake, but has none:\n\n${code}`);

  // Blank lines would end the HTML block in Markdown, so every line gets its own element.
  const lines = document.lines.map((line, i) => {
    const results = document.formulasOnLine(i).filter(f => !f.literal || !f.result.ok).map(f => (f.result.ok ? `<b>${escape(f.result.text)}</b>` : `<b class="example-error">${escape(f.result.error.message)}</b>`));
    return `<div>${escape(line) || ' '}${results.length ? ` ${results.join(' ')}` : ''}</div>`;
  });
  const output = flags.includes('output') ? `<div class="example-output" role="region" aria-label="Finished document">${html(document).replace(/\n\s*\n/g, '\n')}</div>` : '';
  return `<calc-example class="example not-content" data-code="${escape(code).replaceAll('\n', '&#10;')}"><div class="example-editor"><div class="example-static">${lines.join('')}</div></div>${output}</calc-example>`;
}
