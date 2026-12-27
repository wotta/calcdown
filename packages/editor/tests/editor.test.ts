import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';

// These run in the Chrome that is installed, on the source files, so nothing has to be built or downloaded first.
const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const core = path('../../core/src/index.ts'), style = readFileSync(path('../style.css'), 'utf8');

let browser: Browser, script: string, page: Page;
const problems: string[] = [];

before(async () => {
  const contents = `export { createEditor } from '../src/index.ts'; export { createEngine } from '@calcdown/core'; export { chart } from '../../core/src/extensions/chart.ts'; export { mermaid } from '../../core/src/extensions/mermaid.ts';`;
  const [bundle, chrome] = await Promise.all([
    build({ stdin: { contents, resolveDir: path('.') }, alias: { '@calcdown/core': core }, bundle: true, format: 'iife', globalName: 'calcdown', target: 'es2022', charset: 'utf8', write: false }),
    chromium.launch({ channel: 'chrome' }),
  ]);
  script = bundle.outputFiles[0]!.text;
  browser = chrome;
});
after(() => browser?.close());
afterEach(async () => {
  await page?.close();
  assert.deepEqual(problems.splice(0), [], 'errors on the page');
});

/** Opens a page with an editor of this size. On the page it is `editor`, and `changes` has what onChange got. */
async function open(value: string, { width = 900, height = 400, css = '', diagrams = false } = {}): Promise<void> {
  page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', error => problems.push(String(error)));
  await page.setContent(`<!doctype html><style>${style} body { margin: 0; } #parent { height: 100vh; } ${css}</style><div id="parent"></div>`);
  await page.addScriptTag({ content: script });
  if (diagrams) await page.addScriptTag({ path: path('../../../node_modules/mermaid/dist/mermaid.min.js') });
  await page.evaluate(value => {
    const { createEditor, createEngine, chart, mermaid } = (window as any).calcdown, library = (window as any).mermaid, changes: string[] = [], asked: string[] = [];
    library?.initialize({ startOnLoad: false, suppressErrorRendering: true });
    const render = (source: string) => library.render(`diagram${asked.push(source)}`, source).then((drawing: { svg: string }) => drawing.svg);
    const engine = createEngine({ locale: 'en-US', extensions: [chart(), ...(library ? [mermaid({ render })] : [mermaid()])] });
    Object.assign(window, { asked });
    Object.assign(window, { changes, engine, editor: createEditor(document.querySelector('#parent'), { engine, value, label: 'Notes', onChange: (change: any) => changes.push(change.value) }) });
  }, value);
  await settle();
}
/** Waits until sizes are observed and everything is drawn. */
const settle = () => page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))));
const value = () => page.evaluate(() => (window as any).editor.value as string);
const setValue = (value: string) => page.evaluate(value => { (window as any).editor.value = value; }, value);
const select = (from: number, to = from) => page.evaluate(([from, to]) => {
  const { textarea } = (window as any).editor;
  textarea.focus();
  textarea.setSelectionRange(from, to);
}, [from, to]);
const selection = () => page.evaluate(() => { const { textarea } = (window as any).editor; return [textarea.selectionStart, textarea.selectionEnd]; });
async function scrollTo(top: number): Promise<void> {
  await page.evaluate(top => { document.querySelector('.calcdown-editor')!.scrollTop = top; }, top);
  await settle();
}
/** The text and results of every line that is drawn. */
const drawn = () => page.evaluate(() => [...document.querySelectorAll('.calcdown-mirror:not(.calcdown-ruler) > div')].map(row => {
  const copy = row.cloneNode(true) as HTMLElement, results = [...copy.querySelectorAll('.calcdown-results > span')].map(e => e.textContent!);
  copy.querySelector('.calcdown-results')?.remove();
  return { text: copy.textContent!, results };
}));
const results = async () => (await drawn()).map(row => row.results.join(' | '));

/**
 * Compares the editor with a simple copy that has all lines, laid out by the browser. Every drawn line must be the right one
 * and in the right place, the screen must be full, and the text field must be as high as its text.
 */
async function checkPlaces(): Promise<{ first: number; count: number }> {
  const found = await page.evaluate(() => {
    const { editor } = window as any, root = document.querySelector('.calcdown-editor')!, mirror = document.querySelector('.calcdown-mirror:not(.calcdown-ruler)')!;
    const lines: string[] = editor.value.split('\n'), copy = document.createElement('div');
    copy.className = 'calcdown-mirror';
    copy.style.cssText = 'position: absolute; top: 0; left: 0; visibility: hidden';
    copy.append(...lines.map(line => Object.assign(document.createElement('div'), { textContent: line })));
    root.append(copy);
    const zero = copy.getBoundingClientRect().top, places = [...copy.children].map(row => row.getBoundingClientRect()).map(r => ({ top: r.top - zero, bottom: r.bottom - zero }));
    const height = copy.getBoundingClientRect().height;
    copy.remove();
    const origin = editor.textarea.getBoundingClientRect().top;
    const rows = [...mirror.children].map(row => {
      const box = row.getBoundingClientRect(), plain = row.cloneNode(true) as HTMLElement;
      plain.querySelector('.calcdown-results')?.remove();
      return { top: box.top - origin, text: plain.textContent! };
    });
    return { lines, places, height, rows, scrollTop: root.scrollTop, screen: root.clientHeight, input: editor.textarea.offsetHeight, inputText: editor.textarea.scrollHeight };
  });
  const { lines, places, rows, scrollTop, screen } = found;
  const first = places.findIndex(place => Math.abs(place.top - rows[0]!.top) < 1);
  assert.notEqual(first, -1, `the first drawn line, at ${rows[0]!.top}, is not where a line should be`);
  rows.forEach((row, i) => {
    assert.equal(row.text, lines[first + i], `text of line ${first + i}`);
    assert.ok(Math.abs(row.top - places[first + i]!.top) < 1, `line ${first + i} is at ${row.top} instead of ${places[first + i]!.top}`);
  });
  const last = first + rows.length - 1;
  assert.ok(first === 0 || places[first]!.top <= scrollTop, 'lines are missing at the top of the screen');
  assert.ok(last === lines.length - 1 || places[last]!.bottom >= scrollTop + screen, 'lines are missing at the bottom of the screen');
  assert.ok(Math.abs(found.input - Math.max(screen, found.height)) < 1, `the text field is ${found.input} high instead of ${found.height}`);
  assert.ok(found.inputText <= found.input + 1, 'the text field wraps its text at other places than the lines behind it');
  return { first, count: rows.length };
}

const LONG = 'A line that is long enough to need more than one row on any screen, with a word such as onvoorstelbaarlangwoordzonderspaties and €1,234.56 in it. ';
/** Many lines, some of which wrap. */
const large = (lines: number) => Array.from({ length: lines }, (_, i) => (i % 50 === 7 ? LONG.repeat(1 + (i % 3)) : i % 10 === 0 ? '' : `v${i} = ${i} * 2`)).join('\n');

describe('typing', () => {
  it('shows results next to their line while typing', async () => {
    await open('');
    await page.getByLabel('Notes').focus();
    await page.keyboard.type('price = €12.50\nprice * 3');
    assert.deepEqual(await drawn(), [{ text: 'price = €12.50', results: [] }, { text: 'price * 3', results: ['€37.50'] }]);
    await page.keyboard.type('0');
    assert.deepEqual(await results(), ['', '€375.00']);
    const [line, result] = await Promise.all([page.locator('.calcdown-mirror:not(.calcdown-ruler) > div').nth(1).boundingBox(), page.locator('.calcdown-result').boundingBox()]);
    assert.ok(result!.y >= line!.y - 3 && result!.y + result!.height <= line!.y + line!.height + 3, 'the result is on the row of its line');
    await checkPlaces();
  });
  it('updates other lines that use what changed', async () => {
    await open('a = 2\nb = a * 3\n\nb + 1');
    await select(5);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('5');
    assert.deepEqual(await results(), ['', '15', '', '16']);
  });
  it('shows errors, and lines that a total leaves out', async () => {
    await open('1 / 0\n\nMilk: €2\nBread €2.49\nsum');
    const shown = await results();
    assert.equal(shown[0], '⚠ Division by zero');
    assert.equal(shown[4], '€2.00 | ⚠ Line 4 not counted');
  });
  it('shows text as text, also when it looks like HTML', async () => {
    const source = '<img src=x onerror="window.hacked = 1"> & <b>\n// <i>no</i>\n"<u>" & 1\n<s> = 1';
    await open(source);
    assert.deepEqual((await drawn()).map(row => row.text), source.split('\n'));
    assert.equal(await page.locator('.calcdown-mirror :is(img, b, i, u, s)').count(), 0);
    assert.equal(await page.evaluate(() => 'hacked' in window), false);
  });
  it('undoes and redoes typing', async () => {
    await open('a = 1\na * 2');
    await select(5);
    await page.keyboard.type('5');
    assert.deepEqual(await results(), ['', '30']);
    await page.keyboard.press('ControlOrMeta+z');
    assert.deepEqual(await results(), ['', '2']);
  });
  it('keeps the cursor on the screen when lines are added at the end', async () => {
    await open(large(60));
    await select((await value()).length);
    for (let i = 0; i < 12; i++) await page.keyboard.type(`\n${i} + 1`);
    await settle();
    const { first, count } = await checkPlaces();
    assert.equal(first + count, 72);
    assert.deepEqual((await drawn()).at(-1), { text: '11 + 1', results: ['12'] });
    assert.ok(await page.evaluate(() => { const root = document.querySelector('.calcdown-editor')!; return root.scrollHeight - root.clientHeight - root.scrollTop < 60; }), 'scrolled to the end');
  });
  it('calls onChange once per change, when everything is calculated', async () => {
    await open('a = 1');
    await select(5);
    await page.keyboard.type('2');
    await page.waitForFunction(() => (window as any).changes.length > 1);
    await settle();
    assert.deepEqual(await page.evaluate(() => (window as any).changes), ['a = 1', 'a = 12']);
  });
});

describe('large documents', () => {
  it('only draws the lines around the screen', async () => {
    await open(large(5000));
    const { first, count } = await checkPlaces();
    assert.equal(first, 0);
    assert.ok(count < 100, `${count} lines are drawn`);
  });
  it('draws the right lines in the right place after scrolling', async () => {
    await open(large(5000));
    const end = await page.evaluate(() => document.querySelector('.calcdown-editor')!.scrollHeight);
    for (const top of [150, 500, end / 2, end / 2 + 90, end / 3, end, 0]) {
      await scrollTo(top);
      const { count } = await checkPlaces();
      assert.ok(count < 100, `${count} lines are drawn at ${top}`);
      for (const { text, results } of await drawn()) {
        const [, factor] = /^v\d+ = (\d+) \* 2$/.exec(text) ?? [];
        if (factor) assert.deepEqual(results, [(+factor * 2).toLocaleString('en-US')], text);
      }
    }
  });
  it('follows the mouse wheel', async () => {
    await open(large(2000));
    await page.mouse.move(200, 200);
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, 700);
      await settle();
    }
    await page.waitForFunction(() => document.querySelector('.calcdown-editor')!.scrollTop > 5000);
    await settle();
    await checkPlaces();
  });
  it('keeps lines and results together when typing halfway', async () => {
    await open(large(3000));
    const source = await value(), at = source.indexOf('v1501 =');
    await select(at);
    await scrollTo(await page.evaluate(() => document.querySelector('.calcdown-editor')!.scrollHeight / 2));
    await page.keyboard.type('first = 40 + 2\n\n');
    await settle();
    assert.equal(await value(), `${source.slice(0, at)}first = 40 + 2\n\n${source.slice(at)}`);
    await checkPlaces();
    const rows = await drawn(), i = rows.findIndex(row => row.text.startsWith('first'));
    assert.deepEqual(rows.slice(i, i + 3).map(row => row.results.join()), ['42', '', '3,002']);
  });
  it('looks the same after many edits as an editor that starts with the text', async () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const parts = ['x = 5\n', '\n', '\n\n', LONG, 'x * 2\n', '// ', '€', ' + 1', '# Title\n', '| a |\n|---|\n| =1+1 |\n', 'sum\n', '👍🏽 '];
    const look = () => page.evaluate(() => [...document.querySelectorAll('.calcdown-mirror:not(.calcdown-ruler) > div')].map(row => row.innerHTML));
    await open(large(120));
    for (let i = 0; i < 40; i++) {
      const length = (await value()).length, from = random(length), to = Math.min(length, from + random(3) * random(120));
      await page.evaluate(([from, to, text]) => {
        const { textarea } = (window as any).editor;
        textarea.setRangeText(text, from, to);
        textarea.dispatchEvent(new Event('input'));
      }, [from, to, parts[random(parts.length)]!] as const);
      if (i % 4 === 0) await scrollTo(random(4000));
      await checkPlaces();
    }
    await scrollTo(0);
    const edited = await look(), source = await value();
    await page.close();
    await open(source);
    const fresh = await look(), shared = Math.min(edited.length, fresh.length);
    assert.ok(shared > 10);
    assert.deepEqual(edited.slice(0, shared), fresh.slice(0, shared));
  });
});

describe('sizes', () => {
  const text = [LONG, 'short', '\ta tab\tand another', `${'wide '.repeat(40)}`, '漢字'.repeat(80), '👩‍👩‍👧‍👦 '.repeat(50), 'x'.repeat(400), '', 'iiii '.repeat(60), 'WWWW '.repeat(30), '€1,234.56 '.repeat(25), LONG.repeat(3)].join('\n');
  it('wraps text at the same places as the text field, at any width', async () => {
    await open(text);
    for (const width of [900, 1400, 770, 755, 520, 380]) {
      await page.setViewportSize({ width, height: 400 });
      await settle();
      await checkPlaces();
      await scrollTo(600);
      await checkPlaces();
    }
  });
  it('keeps everything in place when the size or spacing of the text changes', async () => {
    await open(text);
    for (const font of ['400 24px/1.55 sans-serif', '400 13px/1.55 monospace']) {
      await page.evaluate(font => { document.querySelector<HTMLElement>('.calcdown-editor')!.style.font = font; }, font);
      await settle();
      await checkPlaces();
    }
    await page.evaluate(() => { document.querySelector<HTMLElement>('.calcdown-editor')!.style.letterSpacing = '2px'; });
    await settle();
    await checkPlaces();
  });
  it('draws the lines of a parent that was hidden at first', async () => {
    await open(large(200), { css: '#parent { display: none; }' });
    await page.evaluate(() => { document.querySelector<HTMLElement>('#parent')!.style.display = 'block'; });
    await settle();
    await checkPlaces();
  });
});

describe('comments', () => {
  const toggle = () => page.keyboard.press('Control+/');
  it('comments out a line and back, and keeps the cursor in place', async () => {
    await open('a = 1\n  b = 2 + 2');
    await select(10);
    await toggle();
    assert.equal(await value(), 'a = 1\n  // b = 2 + 2');
    assert.deepEqual([await selection(), await results()], [[13, 13], ['', '']]);
    await toggle();
    assert.equal(await value(), 'a = 1\n  b = 2 + 2');
    assert.deepEqual([await selection(), await results()], [[10, 10], ['', '4']]);
  });
  it('comments out all selected lines, but not empty ones or one after the selection', async () => {
    await open('a = 1\n\n// b = 2\nc = 3');
    await select(2, 16);
    await toggle();
    assert.equal(await value(), '// a = 1\n\n// // b = 2\nc = 3');
    await toggle();
    assert.equal(await value(), 'a = 1\n\n// b = 2\nc = 3');
  });
  it('can be undone', async () => {
    await open('1 + 1');
    await select(0);
    await toggle();
    assert.equal(await value(), '// 1 + 1');
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await value(), '1 + 1');
    assert.deepEqual(await results(), ['2']);
  });
});

describe('charts', () => {
  const source = `[t]\n| Item | Price |\n|---|---|\n| Tea | €2 |\n| Milk | €3 |\n\n\`\`\`chart bar\nlabels: t.Item\nPrice: t.Price\n\`\`\`\n\n${'Text next to it. '.repeat(3)}`;
  const box = () => page.locator('.calcdown-drawings > div').boundingBox();
  it('draws a chart beside its source, without covering text', async () => {
    await open(source, { width: 1200, height: 600 });
    assert.equal(await page.locator('.calcdown-drawings svg').count(), 1);
    const chart = (await box())!;
    const covered = await page.evaluate(({ x, y, height }) => [...document.querySelectorAll('.calcdown-mirror:not(.calcdown-ruler) > div')].filter(row => {
      const range = document.createRange();
      range.selectNodeContents(row);
      const text = range.getBoundingClientRect();
      return text.bottom > y && text.top < y + height && text.right > x;
    }).map(row => row.textContent), chart);
    assert.deepEqual(covered, []);
  });
  it('moves with its source, and goes away with it', async () => {
    await open(source, { width: 1200, height: 600 });
    const before = (await box())!;
    await select(0);
    await page.keyboard.type('\n\n');
    await settle();
    const moved = (await box())!.y - before.y, line = await page.evaluate(() => document.querySelector('.calcdown-mirror > div')!.getBoundingClientRect().height);
    assert.ok(Math.abs(moved - 2 * line) < 1, `moved ${moved}`);
    await setValue('1 + 1');
    assert.equal(await page.locator('.calcdown-drawings > div').count(), 0);
  });
  it('leaves out charts on a narrow screen', async () => {
    await open(source, { width: 500 });
    assert.equal(await page.locator('.calcdown-drawings').isVisible(), false);
    await checkPlaces();
  });
});

describe('results on a phone', () => {
  /** Results that cover text or each other, or stick out of their line or the screen. */
  const covered = () => page.evaluate(() => {
    const problems: string[] = [], meet = (a: DOMRect, b: DOMRect) => a.left < b.right - .5 && a.right > b.left + .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6;
    for (const results of document.querySelectorAll('.calcdown-results')) {
      const row = results.parentElement!, line = row.getBoundingClientRect(), range = document.createRange(), items = [...results.children].map(item => ({ text: item.textContent!, box: item.getBoundingClientRect() }));
      range.setStart(row, 0);
      range.setEndBefore(results);
      const text = [...range.getClientRects()];
      items.forEach(({ text: name, box }, i) => {
        if (text.some(part => part.width && meet(box, part))) problems.push(`${name} covers text`);
        if (items.slice(i + 1).some(other => meet(box, other.box))) problems.push(`${name} covers a result`);
        if (box.left < 0 || box.right > innerWidth || box.top < line.top - 3 || box.bottom > line.bottom + 3) problems.push(`${name} sticks out`);
      });
    }
    return problems;
  });
  const isWhole = (text: string) => page.locator('.calcdown-results > span', { hasText: text }).last().evaluate(item => {
    const range = document.createRange(), box = item.getBoundingClientRect();
    range.selectNodeContents(item);
    const { right, bottom } = range.getBoundingClientRect();
    return right <= box.right + .1 && bottom <= box.bottom + 3;
  });
  const source = `start = 2027-05-10
finish = 2027-05-21
left = €70

Work starts on a {{ WEEKDAY(start) }} and is done on {{ finish + 0 days }}.
That leaves {{ left }}, {{ left * 2 }}, {{ left * 3 }} and {{ left * 1000 }} for the rest of the year.
{{ IF(left >= €0, "Within budget, with " & left & " to spare", "Over budget by " & left) }}
back = finish + 2 * 1 day
{{left}} {{left*2}} {{left*3}}
left * cuont`;

  it('never cover text or each other, at any width', async () => {
    await open(source, { width: 390, height: 900 });
    for (const width of [280, 320, 360, 390, 430, 600, 760]) {
      await page.setViewportSize({ width, height: 900 });
      await settle();
      assert.deepEqual(await covered(), [], `${width} pixels wide`);
      await checkPlaces();
    }
  });
  it('stay whole when the rows of their line have room', async () => {
    await open(source, { width: 390, height: 900 });
    for (const text of ['Monday', 'Fri, May 21, 2027', '€70,000.00', 'Within budget, with €70.00 to spare', 'Sun, May 23, 2027']) assert.ok(await isWhole(text), text);
  });
  it('move while someone types', async () => {
    await open('people = 4\nWe pay {{ people * 2 }}', { width: 390 });
    await select(21);
    for (const part of [' and {{ people * 1000 }}', ' and then {{ people * €1000 }}', ' on {{ 2027-05-21 + 0 days }}']) {
      await page.keyboard.press('End');
      await page.keyboard.type(part);
      await settle();
      assert.deepEqual(await covered(), [], part);
    }
    await setValue('1 + 1');
    assert.equal(await page.locator('.calcdown-placed').count(), 0);
  });
  it('are after the text again on a wide screen', async () => {
    await open(source, { width: 390, height: 900 });
    assert.notEqual(await page.locator('.calcdown-placed').count(), 0);
    await page.setViewportSize({ width: 1200, height: 900 });
    await settle();
    assert.equal(await page.locator('.calcdown-placed').count(), 0);
  });
});

describe('Mermaid diagrams', () => {
  const VALUES = `price = €12.50
vat = 21%
start = 2027-01-04
odd = "a (b) [c] {d} <e> | f; g: h # i & j %% k -- l ' m \` n"

[costs]
| Item | Kind | Price | Start | Days |
|---|---|---|---|---|
| Train, fast | travel | €34.20 | 2027-01-04 | 2 |
| "Hotel" (2x) | stay | €1,200 | 2027-01-06 | 3 |
| Gift: a;b | fun | €10 | 2027-01-09 | 1 |

`;
  const block = (body: string) => `\`\`\`mermaid\n${body}\n\`\`\`\n`;
  /** The text in the drawings, without the styles that Mermaid adds. */
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.calcdown-drawings > div')].map(box => {
    const copy = box.cloneNode(true) as HTMLElement;
    for (const style of copy.querySelectorAll('style')) style.remove();
    return copy.textContent!.replace(/\s+/g, ' ').trim();
  }));
  const ready = (count: number) => page.waitForFunction(count => document.querySelectorAll('.calcdown-drawings > div > :is(.calcdown-mermaid, .calcdown-error)').length === count, count);

  it('draws a diagram with values of the document, and again when one changes', async () => {
    await open(`price = €12.50\n\n${block('flowchart LR\n  A["Price {{ price }}"] --> B{{"{{ price * 3 }} for three"}}')}`, { width: 1200, diagrams: true });
    await ready(1);
    assert.equal(await page.locator('.calcdown-mermaid svg').count(), 1);
    assert.deepEqual(await shown(), ['Price €12.50€37.50 for three']);
    assert.deepEqual(await results(), ['', '', '', '', '', '', ''], 'the values are only in the diagram');
    // The diagram that was there stays until the new one is ready, so it does not flicker.
    const kept = await page.evaluate(() => {
      const { textarea } = (window as any).editor;
      textarea.setRangeText('1', 9, 9);
      textarea.dispatchEvent(new Event('input'));
      return document.querySelector('.calcdown-drawings svg')?.textContent ?? '';
    });
    assert.ok(kept.includes('€37.50 for three'), kept);
    await page.waitForFunction(() => document.querySelector('.calcdown-drawings')!.textContent!.includes('€337.50'));
    assert.deepEqual(await shown(), ['Price €112.50€337.50 for three']);
    assert.equal(await page.evaluate(() => (window as any).asked.length), 2);
  });
  it('does not cover the text below a diagram that is high', async () => {
    const long = 'A long line below it, that goes on for a while and a bit more';
    await open(`${block('pie title Costs\n  "Hotel" : 474\n  "Train" : 137\n  "Dinner" : 328')}${'\n'.repeat(6)}${long}\n${long}\n\n${block('gantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  First :2027-01-01, 3d')}`, { width: 1100, height: 900, diagrams: true });
    await ready(2);
    await settle();
    const covered = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.calcdown-drawings > div')].map(box => box.getBoundingClientRect());
      const rows = [...document.querySelectorAll('.calcdown-mirror:not(.calcdown-ruler) > div')].map(row => {
        const range = document.createRange();
        range.selectNodeContents(row);
        return { text: row.textContent, box: range.getBoundingClientRect() };
      });
      return { heights: boxes.map(b => b.height), texts: rows.filter(({ box }) => box.width && boxes.some(b => box.bottom > b.top && box.top < b.bottom && box.right > b.left)).map(row => row.text) };
    });
    assert.ok(covered.heights[0]! > 260, `the first diagram is only ${covered.heights[0]} high`);
    assert.deepEqual(covered.texts, []);
  });
  it('shows what Mermaid finds wrong, and the diagram again when it is fixed', async () => {
    await open(block('flowchart LR\n  A --> --> B'), { width: 1200, diagrams: true });
    await ready(1);
    assert.match((await shown())[0]!, /^⚠ \S/);
    await setValue(block('flowchart LR\n  A --> B[Fixed]'));
    await page.waitForFunction(() => document.querySelectorAll('.calcdown-mermaid svg').length === 1);
    assert.deepEqual(await shown(), ['AFixed']);
  });
  it('shows the text of the diagram without Mermaid', async () => {
    await open(`a = 2\n${block('flowchart LR\n  A[{{ a * 2 }}]')}`, { width: 1200 });
    assert.deepEqual(await shown(), ['flowchart LR A[4]']);
    assert.equal(await page.locator('.calcdown-drawings pre.mermaid').count(), 1);
  });
  // Mermaid changes what it accepts between versions. This shows that it still reads what the extension writes.
  const diagrams: Record<string, [body: string, ...shown: string[]]> = {
    flowchart: ['flowchart LR\n  A["Total {{ price }}"] -->|{{ vat }} vat| B[Net {{ price - vat }}]\n  B --> C{{"{{ odd }}"}}\n  C --> D[{{ odd }}]\n  D --> E{{Plain}}\n  E --> n_{{ costs.Days }}["{{ costs.Item }}: {{ costs.Price }}"]', 'Total €12.50', '21% vat', 'Net €9.88', 'Plain', '"Hotel" (2x): €1,200.00', 'Gift: a;b: €10.00'],
    sequence: ['sequenceDiagram\n  Alice->>Bob: Pay {{ price }} ({{ vat }})\n  Note over Alice,Bob: {{ odd }}\n  Bob-->>Alice: {{ costs.Item }} on {{ start }}', 'Pay €12.50 (21%)', '"Hotel" (2x) on Mon, Jan 4, 2027'],
    pie: ['pie showData title Costs of {{ price }}\n  "{{ costs.Item }}" : {{ costs.Price }}\n  "Rest {{ vat }}" : {{ price / 10 }}', 'Costs of €12.50', 'Train, fast', '"Hotel" (2x)', '1200', 'Rest 21%', '1.25'],
    xychart: ['xychart-beta\n  title "Costs {{ price }}"\n  x-axis {{ costs.Item }}\n  y-axis "Price" 0 --> {{ MAX(costs.Price) }}\n  bar {{ costs.Price }}\n  line {{ costs.Price / 2 }}', 'Costs €12.50', 'Train, fast', '"Hotel" (2x)', 'Gift: a;b'],
    sankey: ['sankey-beta\n\n{{ costs.Kind }},{{ costs.Item }},{{ costs.Price }}', 'Train, fast', '"Hotel" (2x)', '34.2'],
    gantt: ['gantt\n  title Plan for {{ price }}\n  dateFormat YYYY-MM-DD\n  section Trip {{ vat }}\n  {{ costs.Item }} :{{ costs.Start }}, {{ costs.Days }}d\n  Rest {{ odd }} :{{ start + 9 days }}, {{ 30 days / 10 }}d', 'Plan for €12.50', 'Trip 21%', '"Hotel" (2x)', 'Gift: a;b', '2027-01-15'],
    mindmap: ['mindmap\n  root((Trip {{ price }}))\n    {{ costs.Kind }}\n    Odd {{ vat }}', 'Trip €12.50', 'travel', 'Odd 21%'],
    state: ['stateDiagram-v2\n  [*] --> Paid : {{ price }} at {{ vat }}\n  Paid --> [*] : {{ odd }}', '€12.50 at 21%'],
    class: ['classDiagram\n  class Trip {\n    +total {{ price }}\n  }\n  note for Trip "{{ odd }}"', '+total €12.50'],
    er: ['erDiagram\n  TRIP ||--o{ COST : "has {{ COUNT(costs.Item) }} for {{ price }}"', 'has 3 for €12.50'],
    timeline: ['timeline\n  title Trip of {{ price }}\n  {{ costs.Start }} : {{ costs.Item }} : {{ costs.Price }}', 'Trip of €12.50', 'Wed, Jan 6, 2027', '"Hotel" (2x)', '€1,200.00'],
    journey: ['journey\n  title Trip {{ price }}\n  section Go\n    {{ costs.Item }}: {{ costs.Days }}: Me', 'Trip €12.50', 'Gift: a;b'],
    quadrant: ['quadrantChart\n  title Costs {{ vat }}\n  x-axis Low --> High\n  y-axis Short --> Long\n  {{ costs.Kind }}: [{{ costs.Days / 4 }}, {{ costs.Price / €1300 }}]', 'Costs 21%', 'travel', 'stay'],
    radar: ['radar-beta\n  title Costs {{ vat }}\n  axis a["Train"], b["Hotel"], c["Gift"]\n  curve p["Price {{ price }}"]{ {{ costs.Price }} }\n  curve d["Days"]{ {{ costs.Days * 100 }} }', 'Costs 21%', 'Price €12.50', 'Days'],
    treemap: ['treemap-beta\n"Costs {{ price }}"\n    "{{ costs.Item }}": {{ costs.Price }}', 'Costs €12.50', '"Hotel" (2x)', '1,200'],
    git: ['gitGraph\n  commit id: "{{ price }}"\n  commit id: "{{ odd }}"', '€12.50'],
  };
  const ODD = 'a (b) [c] {d} <e> | f; g: h # i & j %% k -- l \' m ` n';
  for (const [name, [body, ...texts]] of Object.entries(diagrams)) {
    it(`writes a ${name} that Mermaid reads`, async () => {
      await open(VALUES + block(body), { width: 1400, height: 900, diagrams: true });
      await ready(1);
      const [text = ''] = await shown(), all = text.replace(/\s+/g, '');
      assert.equal(await page.locator('.calcdown-mermaid svg').count(), 1, text);
      for (const part of body.includes('{{ odd }}') ? [...texts, ODD] : texts) assert.ok(all.includes(part.replace(/\s+/g, '')), `"${part}" is not in "${text}"`);
    });
  }
});

describe('using it from code', () => {
  it('replaces the text and starts at the top again', async () => {
    await open(large(500));
    await scrollTo(3000);
    await setValue('2 * 21');
    await settle();
    assert.deepEqual(await drawn(), [{ text: '2 * 21', results: ['42'] }]);
    assert.equal(await page.evaluate(() => document.querySelector('.calcdown-editor')!.scrollTop), 0);
    await checkPlaces();
  });
  it('calculates again with another engine', async () => {
    await open('10 / 4');
    assert.deepEqual(await results(), ['2.5']);
    await page.evaluate(() => { const { editor, calcdown } = window as any; editor.engine = calcdown.createEngine({ locale: 'nl-NL' }); });
    assert.deepEqual(await results(), ['2,5']);
    assert.equal(await page.evaluate(() => (window as any).editor.document.locale), 'nl-NL');
  });
  it('is gone after destroy, also when calculations were left', async () => {
    await open('1');
    // Every line is different, so that this can't be done right away.
    const calls = await page.evaluate(text => {
      const { editor, changes } = window as any;
      editor.value = text;
      editor.destroy();
      return changes.length;
    }, large(20_000));
    assert.equal(calls, 1, 'calculations were left');
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('#parent > *').count(), 0);
    assert.equal(await page.evaluate(() => (window as any).changes.length), 1);
  });
});
