import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { createEngine } from '../../core/src/index.ts';
import { chart } from '../../core/src/extensions/chart.ts';
import { mermaid } from '../../core/src/extensions/mermaid.ts';
import { callOf, diagrams, functions } from '../src/catalog.ts';
import { nextCell, placeAt, suggest } from '../src/cursor.ts';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url)), style = readFileSync(path('../style.css'), 'utf8');
const engine = createEngine({ locale: 'en-US', extensions: [chart(), mermaid()] });

/** A document, and where the cursor is: at the `^`. */
function at(marked: string) {
  const [before, after] = marked.split('^') as [string, string], line = before.split('\n').length - 1;
  return { document: engine.run(before + after), line, column: before.length - before.lastIndexOf('\n') - 1 };
}

describe('functions in the menu', () => {
  it('are the ones that exist, all of them', () => {
    const names = /\*\*Functions:\*\* `([^`]+)`/.exec(readFileSync(path('../../core/README.md'), 'utf8'))![1]!.split(' ');
    assert.deepEqual(functions.map(f => f.name).sort(), names.sort());
  });
  it('have the arguments that they need', () => {
    const values: Record<string, string> = { values: '[3, 1]', range: '["text", "b"]', amounts: '[1, 2]', results: '[1, 2]', condition: '1 > 0', yes: '1', no: '2', number: '4', old: '1', new: '2', divisor: '3', start: '2027-01-01', end: '2027-01-08', date: '2027-01-01', text: '"text"' };
    for (const info of functions) {
      const formula = callOf(info, ',').replace(/«([^»]*)»/g, (_, name: string) => (name in values && !callOf(info, ',').includes(`"«${name}»"`) ? values[name]! : name)), result = engine.evaluate(formula);
      assert.ok(result.ok, `${formula}: ${result.ok || result.error.message}`);
    }
  });
  it('separate arguments as the language does', () => {
    assert.equal(callOf(functions.find(f => f.name === 'SUMIF')!, ';'), 'SUMIF(«range»; "«text»"; «amounts»)');
  });
});

describe('names to choose from', () => {
  const VALUES = 'rent = €900\nper week = €50\n\n[costs]\n| Item | Unit price | Price |\n|---|---|---|\n| Tea | 1 | €2 |\n\n';
  const names = (text: string) => {
    const { document, line, column } = at(VALUES + text);
    return suggest(document, line, placeAt(document, line, column)).map(s => s.label);
  };
  it('are all names in a formula, the nearest first', () => {
    assert.deepEqual(names('x = ^'), ['per_week', 'rent', 'costs.Item', 'costs.Price']);
    assert.deepEqual(names('Costs {{ ^'), ['per_week', 'rent', 'costs.Item', 'costs.Price']);
    assert.deepEqual(names('Total: rent * ^'), ['per_week', 'rent', 'costs.Item', 'costs.Price']);
  });
  it('are those that start with what is typed, with functions', () => {
    assert.deepEqual(names('x = re^'), ['rent']);
    assert.deepEqual(names('x = costs.P^'), ['costs.Price']);
    assert.deepEqual(names('x = su^'), ['SUM( )', 'SUMIF( )']);
    assert.deepEqual(names('Re^'), ['rent']);
    assert.deepEqual(names('x = rent^'), []);
  });
  it('stay away from normal text', () => {
    for (const text of ['^', 'The re^', '# re^', '// re^', 'x = 1 // re^', '```\nre^\n```', '```mermaid\nflowchart LR\n  re^\n```', '| re^ |']) assert.deepEqual(names(text), [], text);
  });
  it('are the other cells on the row in a table', () => {
    const { document, line, column } = at('[a]\n| Item | Price | Total |\n|---|---|---|\n| Tea | €2 | =1 |\n| Milk | €3 | =^ |');
    assert.deepEqual(suggest(document, line, placeAt(document, line, column)).slice(0, 2), [{ label: 'Item', text: 'A3' }, { label: 'Price', text: 'B3' }]);
  });
  it('work in charts and in the formulas of a diagram', () => {
    assert.deepEqual(names('```chart bar\nlabels: costs.I^\n```'), ['costs.Item']);
    assert.deepEqual(names('```mermaid\nflowchart LR\n  A[{{ ren^ }}]\n```'), ['rent']);
  });
});

describe('the next cell', () => {
  const next = (marked: string) => {
    const { document, line, column } = at(marked), step = nextCell(document, line, column), text = document.lines.join('\n');
    if (step?.type === 'select') return `${text.slice(0, step.start)}<${text.slice(step.start, step.end)}>${text.slice(step.end)}`;
    return step && `${text.slice(0, step.at)}${step.text.slice(0, step.cursor)}<>${step.text.slice(step.cursor)}${text.slice(step.at)}`;
  };
  it('is the one after the cursor, and never a formula', () => {
    assert.equal(next('[a^]\n| A | B |\n|---|---|\n| 1 | 2 |'), '[a]\n| <A> | B |\n|---|---|\n| 1 | 2 |');
    assert.equal(next('| A | B^ |\n|---|---|\n| 1 | 2 |'), '| A | B |\n|---|---|\n| <1> | 2 |');
    assert.equal(next('| A | B |\n|---|---|\n| 1^ | =A2 |\n| 3 | 4 |'), '| A | B |\n|---|---|\n| 1 | =A2 |\n| <3> | 4 |');
    assert.equal(next('| A | B |\n|---|---|\n| 1^ |  |'), '| A | B |\n|---|---|\n| 1 | <> |');
  });
  it('is a new row at the end, with the formulas for that row', () => {
    assert.equal(next('| A | B | C |\n|---|---|---|\n| 1 | 2^ | =A2 * B2 |\n\ntext'), '| A | B | C |\n|---|---|---|\n| 1 | 2 | =A2 * B2 |\n| <> |  | =A3 * B3 |\n\ntext');
    assert.equal(next('| A | B |\n|---|---|\n| =B2 & "B2" & x.B2 | 1^ |'), '| A | B |\n|---|---|\n| =B2 & "B2" & x.B2 | 1 |\n| =B3 & "B2" & x.B2 | <> |');
    assert.equal(next('| A | B |\n|---|---|\n| 1 | 2 |\n| Sum^ | =SUM(B2:B2) |'), '| A | B |\n|---|---|\n| 1 | 2 |\n| Sum | =SUM(B2:B2) |\n| <> |  |');
    assert.equal(next('| A | B^ |\n|---|---|'), '| A | B |\n|---|---|\n| <> |  |');
  });
  it('does not exist outside a table', () => assert.equal(next('a = 1^'), null));
});

describe('the keys on a phone', () => {
  let browser: Browser, script: string, page: Page;
  const problems: string[] = [], KEYBOARD = 330;
  before(async () => {
    const contents = `export { createEditor } from '../src/index.ts'; export { createKeys } from '../src/keys.ts'; export { createEngine } from '@calcdown/core'; export { chart } from '../../core/src/extensions/chart.ts'; export { mermaid } from '../../core/src/extensions/mermaid.ts';`;
    const [bundle, chrome] = await Promise.all([
      build({ stdin: { contents, resolveDir: path('.') }, alias: { '@calcdown/core': path('../../core/src/index.ts') }, bundle: true, format: 'iife', globalName: 'calcdown', target: 'es2022', charset: 'utf8', write: false }),
      chromium.launch({ channel: 'chrome' }),
    ]);
    script = bundle.outputFiles[0]!.text;
    browser = chrome;
  });
  after(() => browser?.close());
  afterEach(async () => {
    await page?.context().close();
    assert.deepEqual(problems.splice(0), [], 'errors on the page');
  });
  async function open(value: string, { locale = 'en-US', isTouch = true, show = '', extensions = true, closing = 0 } = {}): Promise<void> {
    const context = await browser.newContext({ viewport: { width: 393, height: 740 }, isMobile: isTouch, hasTouch: isTouch });
    page = await context.newPage();
    page.on('pageerror', error => problems.push(String(error)));
    await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width"><style>${style} body { margin: 0; } #parent { height: 100vh; }</style><div id="parent"></div>`);
    // There is no keyboard here. As in Safari, it covers a part of the page while the text has the focus.
    await page.evaluate(({ keyboard, closing }) => {
      let covered = 0;
      const cover = (height: number) => {
        covered = height;
        visualViewport!.dispatchEvent(new Event('resize'));
      };
      Object.defineProperty(visualViewport, 'height', { get: () => innerHeight - covered });
      document.addEventListener('focusin', event => { if ((event.target as Element).matches('textarea')) cover(keyboard); });
      // Safari tells that the keyboard is gone when it has moved away, not when it starts to.
      document.addEventListener('focusout', () => { closing ? setTimeout(cover, closing, 0) : cover(0); });
    }, { keyboard: isTouch ? KEYBOARD : 0, closing });
    await page.addScriptTag({ content: script });
    await page.evaluate(({ value, locale, show, extensions }) => {
      const { createEditor, createEngine, createKeys, chart, mermaid } = (window as any).calcdown;
      const editor = createEditor(document.querySelector('#parent'), { engine: createEngine({ locale, extensions: extensions ? [chart(), mermaid()] : [] }), value });
      Object.assign(window, { editor, keys: createKeys(editor, show ? { show } : undefined) });
    }, { value, locale, show, extensions });
  }
  /** Puts the cursor at the `^`, or selects what is between two of them. */
  async function openAt(marked: string, options?: Parameters<typeof open>[1]): Promise<void> {
    const parts = marked.split('^');
    await open(parts.join(''), options);
    await page.evaluate(([from, to]) => {
      const { textarea } = (window as any).editor;
      textarea.focus();
      textarea.setSelectionRange(from, to);
    }, [parts[0]!.length, parts.length > 2 ? parts[0]!.length + parts[1]!.length : parts[0]!.length] as const);
    await settle();
  }
  const settle = () => page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))));
  const keys = () => page.locator('.calcdown-keys');
  async function tap(name: string | RegExp): Promise<void> {
    await keys().getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).tap();
    await settle();
  }
  const add = () => tap('Add a table, chart, diagram or function');
  async function type(text: string): Promise<void> {
    await page.keyboard.type(text);
    await settle();
  }
  /** The text, with the selection between `<` and `>`. */
  const text = () => page.evaluate(() => {
    const { value, selectionStart: from, selectionEnd: to } = (window as any).editor.textarea;
    return `${value.slice(0, from)}<${value.slice(from, to)}>${value.slice(to)}`;
  });
  const names = () => page.locator('.calcdown-keys-name').allTextContents();

  it('are only there on a touch screen, while the text has the focus', async () => {
    await open('a = 1');
    assert.equal(await keys().isVisible(), false);
    await page.locator('textarea').tap();
    await settle();
    assert.equal(await keys().isVisible(), true);
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await keys().waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => (document.querySelector('.calcdown-editor') as HTMLElement).style.maxHeight), '');
    await page.context().close();
    await openAt('a = 1^', { isTouch: false });
    assert.equal(await keys().isVisible(), false);
    await page.context().close();
    await openAt('a = 1^', { isTouch: false, show: 'always' });
    assert.equal(await keys().isVisible(), true);
  });
  it('are right above the keyboard, and never cover the line with the cursor', async () => {
    await openAt(`${'line\n'.repeat(60)}x = ^\n${'line\n'.repeat(60)}`);
    const [bar, editor, line] = await page.evaluate(() => {
      const row = [...document.querySelectorAll('.calcdown-mirror:not(.calcdown-ruler) > div')].find(row => row.textContent!.startsWith('x ='))!;
      return [document.querySelector('.calcdown-keys')!, document.querySelector('.calcdown-editor')!, row].map(e => e.getBoundingClientRect().toJSON());
    });
    assert.ok(Math.abs(bar.bottom - (740 - KEYBOARD)) < 1, `the keys end at ${bar.bottom}`);
    assert.ok(Math.abs(editor.bottom - bar.top) <= 1, `the text ends at ${editor.bottom}, the keys start at ${bar.top}`);
    assert.ok(line.top >= 0 && line.bottom <= bar.top, `the line is at ${line.top}`);
  });
  it('type signs without losing the keyboard, and can be undone', async () => {
    await openAt('price ^');
    await tap('=');
    await type(' ');
    await tap('€');
    await type('5');
    assert.equal(await text(), 'price = €5<>');
    assert.equal(await page.evaluate(() => document.activeElement!.tagName), 'TEXTAREA');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
    assert.equal((await text()).replace(/[<>]/g, ''), 'price ');
  });
  it('put braces around what is selected', async () => {
    await openAt('Costs ^1 + 1^ now');
    await tap('Formula in a sentence');
    assert.equal(await text(), 'Costs {{ 1 + 1 }}<> now');
  });
  it('use the separator of the language', async () => {
    await openAt('^', { locale: 'nl-NL' });
    assert.equal(await keys().getByRole('button', { name: ';', exact: true }).count(), 1);
    assert.equal(await keys().getByRole('button', { name: ',', exact: true }).count(), 0);
  });
  it('offer names, that replace what was typed', async () => {
    await openAt('budget = €900\nrent = €500\nleft = ^');
    assert.deepEqual(await names(), ['rent', 'budget']);
    await type('bu');
    assert.deepEqual(await names(), ['budget']);
    await tap('budget');
    assert.equal(await text(), 'budget = €900\nrent = €500\nleft = budget<>');
    assert.deepEqual(await names(), []);
  });
  it('show a whole error, that does not cover the text', async () => {
    await openAt('something = nothing + 1^');
    assert.match(await page.locator('.calcdown-keys-message').textContent() ?? '', /^⚠ Unknown name "nothing"/);
    const [error, name] = await Promise.all([page.locator('.calcdown-error').boundingBox(), page.locator('.calcdown-number').last().boundingBox()]);
    assert.ok(error!.x > name!.x + name!.width, 'the error is after the text');
  });
  it('make a table and fill it, row by row', async () => {
    await openAt('Trip^\nend');
    await add();
    await tap(/^Table/);
    await tap(/^Price list/);
    assert.equal(await text(), 'Trip\n\n[<table>]\n| Item | Price | Count | Total |\n|---|---|---|---|\n|  |  |  | =B2 * C2 |\n\nend');
    await type('costs');
    for (let i = 0; i < 5; i++) await tap('Next');
    for (const value of ['Tea', '€2', '3']) {
      await type(value);
      if (value !== '3') await tap('Next');
    }
    await tap('+ Row');
    await type('Milk');
    assert.equal(await text(), 'Trip\n\n[costs]\n| Item | Price | Count | Total |\n|---|---|---|---|\n| Tea | €2 | 3 | =B2 * C2 |\n| Milk<> |  |  | =B3 * C3 |\n\nend');
    assert.equal(await page.evaluate(() => (window as any).editor.document.get('costs.D2').text), '€6.00');
  });
  it('give a second table another name', async () => {
    await openAt('[table]\n| A |\n|---|\n| 1^ |\n| 2 |\nend');
    await add();
    await tap(/^Table/);
    await tap(/^Two columns/);
    assert.equal(await text(), '[table]\n| A |\n|---|\n| 1 |\n| 2 |\n\n[<table2>]\n| Item | Amount |\n|---|---|\n|  |  |\n\nend');
  });
  it('fill in a function, argument by argument', async () => {
    await openAt('[costs]\n| Item | Price |\n|---|---|\n| Tea | €2 |\n| Milk | €3 |\n\nlimit = 1\nx = ^');
    await add();
    await tap(/^Function/);
    await tap(/^SUMIF/);
    assert.match(await text(), /x = SUMIF\(<range>, "text", amounts\)$/);
    assert.deepEqual((await names()).slice(0, 2), ['costs.Item', 'costs.Price'], 'columns first');
    await tap('costs.Item');
    await tap('Next');
    await type('tea');
    await tap('Next');
    await tap('costs.Price');
    await tap('Next');
    await type(' * 2');
    assert.match(await text(), /x = SUMIF\(costs\.Item, "tea", costs\.Price\) \* 2<>$/);
    assert.equal(await page.evaluate(() => (window as any).editor.document.get('x').text), '€4.00');
  });
  it('put a function where it belongs', async () => {
    const insert = async (marked: string) => {
      await openAt(marked);
      await add();
      await tap(/^Function/);
      await tap(/^SUM(?!IF)/);
      const result = await text();
      await page.context().close();
      return result;
    };
    assert.equal(await insert('We pay ^'), 'We pay {{ SUM(<values>) }}');
    assert.equal(await insert('| A |\n|---|\n| ^ |'), '| A |\n|---|\n| =SUM(<values>) |');
    assert.equal(await insert('x = 1 + ^'), 'x = 1 + SUM(<values>)');
    assert.equal(await insert('^'), 'SUM(<values>)');
    await openAt('x = SU^');
    await tap('SUM( )');
    assert.equal(await text(), 'x = SUM(<values>)');
  });
  it('make a chart from a table, with an example of it', async () => {
    await openAt('[costs]\n| Item | Price | Total |\n|---|---|---|\n| Tea | €2 | €4 |\n| Milk | €3 | €9 |\n\n^');
    await add();
    await tap(/^Chart/);
    const field = (label: string) => keys().getByLabel(label);
    assert.deepEqual([await field('Names from').inputValue(), await field('Numbers from').inputValue()], ['Item', 'Total']);
    assert.match(await page.locator('.calcdown-keys-preview svg').textContent() ?? '', /€9\.00/);
    await field('Compare with').selectOption('Price');
    await field('Kind').selectOption('line');
    await tap('Add chart');
    assert.match(await text(), /\n\n```chart line\ntitle: <Costs>\nlabels: costs\.Item\nTotal: costs\.Total\nPrice: costs\.Price\n```$/);
  });
  it('explain that a chart needs a table, and leave out what is not drawn', async () => {
    await openAt('^');
    await add();
    await tap(/^Chart/);
    assert.match(await page.locator('.calcdown-keys-body').textContent() ?? '', /needs a table/);
    await tap(/^Add a table/);
    await tap(/^Two columns/);
    assert.match(await text(), /^\[<table>\]\n/);
    await page.context().close();
    await openAt('^', { extensions: false });
    await add();
    assert.deepEqual(await page.locator('.calcdown-keys-option b').allTextContents(), ['Table', 'Function', 'Comment']);
  });
  it('make place for the menu at the bottom, also while the keyboard still moves away', async () => {
    await openAt('a = 1^', { closing: 300 });
    const edges = () => page.evaluate(() => {
      const box = document.querySelector('.calcdown-keys')!.getBoundingClientRect(), last = [...document.querySelectorAll('.calcdown-keys-option')].at(-1)!.getBoundingClientRect();
      return { bottom: Math.round(box.bottom), top: Math.round(box.top), last: Math.round(last.bottom) };
    });
    await add();
    const early = await edges();
    assert.equal(early.bottom, 740);
    assert.ok(early.last <= 740, `the last option ends at ${early.last}`);
    await page.waitForTimeout(700);
    assert.deepEqual(await edges(), early, 'it does not move after that');
    // A long list stays on the screen, and only the list itself scrolls.
    const touch = () => page.evaluate(() => ['.calcdown-keys', '.calcdown-keys-body'].map(name => getComputedStyle(document.querySelector(name)!).touchAction));
    assert.deepEqual(await touch(), ['none', 'none']);
    await tap(/^Function/);
    assert.deepEqual([(await edges()).bottom, (await edges()).top >= 740 * .19], [740, true]);
    assert.deepEqual(await touch(), ['none', 'pan-y']);
  });
  it('go back to the text when the menu is closed', async () => {
    await openAt('one ^two^');
    await add();
    await tap(/^Function/);
    await tap('Back');
    assert.equal(await page.locator('.calcdown-keys-option').count(), 5);
    await tap('Close');
    assert.equal(await text(), 'one <two>');
    await add();
    await page.locator('textarea').tap({ position: { x: 30, y: 30 } });
    await settle();
    assert.equal(await page.locator('.calcdown-keys-panel').count(), 0);
    assert.equal(await page.locator('.calcdown-keys-bar').isVisible(), true);
  });
  it('are gone after destroy', async () => {
    await openAt('a = ^');
    await page.evaluate(() => (window as any).keys.destroy());
    assert.equal(await keys().count(), 0);
    await type('1');
    assert.equal(await text(), 'a = 1<>');
  });
  it('have diagrams that Mermaid can draw', async () => {
    await open('');
    await page.addScriptTag({ path: path('../../../node_modules/mermaid/dist/mermaid.min.js') });
    for (const { label, text } of diagrams('2027-01-04')) {
      const source = text.replace(/[«»]/g, '').split('\n').slice(1, -1).join('\n');
      const drawn = await page.evaluate(source => (window as any).mermaid.render('test', source).then((d: { svg: string }) => d.svg.startsWith('<svg'), String), source);
      assert.equal(drawn, true, label);
    }
  });
});
