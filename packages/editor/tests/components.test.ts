import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { BuildOptions } from 'esbuild';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { svelte } from '../../../ci/svelte.mjs';

// The same small app in React, Vue and Svelte, so all three have to do exactly the same.
const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const style = readFileSync(path('../style.css'), 'utf8');
const source: BuildOptions = {
  bundle: true, write: false, target: 'es2022', charset: 'utf8', jsx: 'automatic', logLevel: 'error',
  alias: { '@calcdown/core': path('../../core/src/index.ts') },
  define: { 'process.env.NODE_ENV': '"development"', __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
};
/** The Svelte component uses the built files. The tests do not need those. */
const unbuilt = { name: 'unbuilt', setup: (build: any) => build.onResolve({ filter: /dist\/component\.js$/ }, () => ({ path: path('../src/component.ts') })) };

const START = 'price = €12.50\ntotal = price * 3';
let browser: Browser, page: Page;
const problems: string[] = [];
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(() => browser?.close());
afterEach(async () => {
  await page?.close();
  assert.deepEqual(problems.splice(0), [], 'errors or warnings on the page');
});

for (const [name, file] of [['React', 'react.tsx'], ['Vue', 'vue.ts'], ['Svelte', 'svelte.ts']] as const) {
  describe(`${name} component`, () => {
    let script: string;
    before(async () => {
      const contents = `export { start } from './apps/${file}'; export { createEngine } from '@calcdown/core';`;
      const { outputFiles } = await build({ ...source, stdin: { contents, resolveDir: path('.') }, format: 'iife', globalName: 'test', conditions: ['svelte', 'browser', 'development'], plugins: [unbuilt, svelte()] });
      script = outputFiles![0]!.text;
    });

    async function open(state: object = {}, css = ''): Promise<void> {
      page = await browser.newPage({ viewport: { width: 900, height: 600 } });
      page.on('pageerror', error => problems.push(String(error)));
      page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
      await page.setContent(`<!doctype html><style>${style} ${css}</style><div id="app"></div>`);
      await page.addScriptTag({ content: script });
      await page.evaluate(state => (window as any).test.start(document.querySelector('#app'), state), { isShown: true, text: START, locale: 'en-US', ...state });
      await page.waitForSelector('.mine textarea');
    }
    const settle = () => page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))));
    const set = async (next: object) => {
      await page.evaluate(next => (window as any).app.set(next), next);
      await settle();
    };
    const seen = () => page.evaluate(() => ({ text: document.querySelector('#text')!.textContent, total: document.querySelector('#total')!.textContent, value: document.querySelector('textarea')?.value }));

    it('shows the text and gives the results', async () => {
      await open({ label: 'Notes' }, '.mine { height: 300px; }');
      await settle();
      assert.deepEqual(await seen(), { text: START, total: '€37.50', value: START });
      assert.equal(await page.locator('.calcdown-editor').count(), 1);
      assert.equal(await page.locator('.calcdown-editor').evaluate(e => e.clientHeight), 300);
      assert.equal(await page.locator('textarea').getAttribute('aria-label'), 'Notes');
    });

    it('keeps the cursor and undo while typing in the middle', async () => {
      await open();
      const at = START.indexOf('.50');
      await page.locator('textarea').evaluate((e: HTMLTextAreaElement, at) => { e.focus(); e.setSelectionRange(at, at); }, at);
      await page.keyboard.type('345');
      await settle();
      const text = START.replace('12.50', '12345.50');
      assert.deepEqual(await seen(), { text, total: '€37,036.50', value: text });
      assert.equal(await page.locator('textarea').evaluate((e: HTMLTextAreaElement) => e.selectionStart), at + 3);
      for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
      await settle();
      assert.deepEqual(await seen(), { text: START, total: '€37.50', value: START });
    });

    it('loses no keys in a long document', async () => {
      const long = `total = 1\n${Array.from({ length: 3000 }, (_, i) => `v${i} = ${i} * 2`).join('\n')}`;
      await open({ text: long });
      await page.locator('textarea').evaluate((e: HTMLTextAreaElement) => { e.focus(); e.setSelectionRange(9, 9); });
      await page.keyboard.type(' + 22 + 333 + 4444');
      await page.waitForFunction(() => document.querySelector('#total')!.textContent === '4,800');
      const { text, value } = await seen();
      assert.equal(value, long.replace('total = 1', 'total = 1 + 22 + 333 + 4444'));
      assert.equal(text, value);
    });

    it('loads and clears the text from outside', async () => {
      await open();
      await set({ text: 'total = 1 + 1' });
      assert.deepEqual(await seen(), { text: 'total = 1 + 1', total: '2', value: 'total = 1 + 1' });
      await page.locator('textarea').press('Control+End');
      await page.keyboard.type('0');
      await set({ text: '' });
      assert.deepEqual(await seen(), { text: '', total: '?', value: '' });
    });

    it('changes the language, label and engine', async () => {
      await open({ text: 'total = 1.200 * 2' });
      await settle();
      assert.equal((await seen()).total, '2.4');
      await set({ locale: 'nl-NL', label: 'Notities' });
      assert.equal((await seen()).total, '2.400');
      assert.equal(await page.locator('textarea').getAttribute('aria-label'), 'Notities');
      await page.evaluate(() => (window as any).app.set({ text: 'total = TWICE(4)', engine: (window as any).test.createEngine({ locale: 'en-US', functions: { TWICE: (n: any) => Number(n.value ?? n) * 2 } }) }));
      await settle();
      assert.equal((await seen()).total, '8');
    });

    it('takes a height in pixels or as a size in CSS', async () => {
      const height = () => page.locator('.calcdown-editor').evaluate(e => e.clientHeight);
      await open({ height: 220 });
      assert.equal(await height(), 220);
      await set({ height: '50vh' });
      assert.equal(await height(), 300);
      await set({ height: '10em' });
      assert.equal(await height(), 160);
      await set({ height: undefined });
      assert.ok(await height() > 250, 'the usual height');
      // Your own style still counts.
      await set({ height: 220, style: name === 'React' ? { height: 180 } : 'height: 180px' });
      assert.equal(await height(), 180);
    });

    it('adds and removes the keys', async () => {
      await open({ keys: 'always' });
      await page.locator('textarea').focus();
      await page.waitForSelector('.calcdown-keys', { state: 'attached' });
      await set({ keys: false });
      assert.equal(await page.locator('.calcdown-keys').count(), 0);
    });

    it('gives the editor itself, and leaves nothing behind', async () => {
      await open({ keys: 'always' });
      assert.equal(await page.evaluate(() => (window as any).app.editor().value), START);
      await page.waitForSelector('.calcdown-keys', { state: 'attached' });
      await set({ isShown: false });
      assert.equal(await page.locator('.mine, .calcdown-editor, .calcdown-keys').count(), 0);
      assert.ok(!(await page.evaluate(() => (window as any).app.editor())));
      await set({ isShown: true });
      assert.equal((await seen()).value, START);
    });
  });
}

describe('Components on a server', () => {
  it('render an empty place without a browser', async () => {
    const contents = `
      import { createElement } from 'react'; import { renderToString as react } from 'react-dom/server';
      import { h, createSSRApp } from 'vue'; import { renderToString as vue } from 'vue/server-renderer';
      import { render } from 'svelte/server';
      import { CalcEditor as ReactEditor } from '../src/react.ts'; import { CalcEditor as VueEditor } from '../src/vue.ts'; import { CalcEditor as SvelteEditor } from '../svelte/index.js';
      export const pages = [react(createElement(ReactEditor, { value: '1 + 1', className: 'mine', height: 200 })), await vue(createSSRApp(() => h(VueEditor, { modelValue: '1 + 1', class: 'mine', height: 200 }))), render(SvelteEditor, { props: { value: '1 + 1', class: 'mine', height: 200 } }).body];`;
    const { outputFiles } = await build({ ...source, stdin: { contents, resolveDir: path('.') }, format: 'esm', platform: 'node', conditions: ['svelte'], banner: { js: `import { createRequire } from 'node:module'; const require = createRequire(${JSON.stringify(import.meta.url)});` }, plugins: [unbuilt, svelte('server')] });
    const { pages } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles![0]!.contents).toString('base64')}`);
    for (const page of pages) {
      assert.match(page, /<div [^>]*class="mine"[^>]*><\/div>/);
      assert.match(page, /style="height: ?200px;?"/);
    }
  });
});
