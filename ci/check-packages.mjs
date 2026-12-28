// Packs both packages, installs them in an empty project like a user does, and tries them there.
//   node ci/check-packages.mjs          packs this version into ./release
//   node ci/check-packages.mjs 0.1.0    takes that version from npm
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '..'), release = join(root, 'release'), [version] = process.argv.slice(2);
const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const project = realpathSync(mkdtempSync(join(tmpdir(), 'calcdown-')));

function pack() {
  rmSync(release, { recursive: true, force: true });
  mkdirSync(release);
  return ['core', 'editor'].map(name => {
    const [{ filename, files }] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', release], join(root, 'packages', name)));
    const paths = files.map(file => file.path);
    for (const needed of ['LICENSE', 'README.md', 'dist/index.js', 'dist/index.d.ts']) assert.ok(paths.includes(needed), `${filename} has no ${needed}`);
    const extra = paths.filter(path => !/^(dist\/[\w/-]+\.(js|d\.ts)|LICENSE|README\.md|package\.json|style\.css)$/.test(path));
    assert.deepEqual(extra, [], `${filename} has files that do not belong in it`);
    console.log(`${filename}: ${paths.length} files`);
    return join(release, filename);
  });
}

try {
  writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }');
  run('npm', ['install', '--no-audit', '--no-fund', ...(version ? [`@calcdown/core@${version}`, `@calcdown/editor@${version}`] : pack())], project);

  const installed = name => JSON.parse(readFileSync(join(project, 'node_modules/@calcdown', name, 'package.json'), 'utf8'));
  const [core, editor] = [installed('core'), installed('editor')];
  assert.equal(core.version, editor.version);
  if (version) assert.equal(core.version, version);

  // Every address in "exports" has to work, also in the oldest Node that the package promises.
  const oldest = core.engines.node.match(/\d+/)[0], paths = Object.keys(core.exports).map(path => `@calcdown/core${path.slice(1)}`);
  writeFileSync(join(project, 'core.js'), `
import assert from 'node:assert/strict';
import { createEngine } from '@calcdown/core';
import { markdown } from '@calcdown/core/markdown';
for (const path of ${JSON.stringify(paths)}) assert.ok(Object.keys(await import(path)).length, path + ' is empty');
const document = createEngine({ locale: 'en-US' }).run('price = €12.50\\ntotal = price * 3 + 21%\\n\\nYou pay {{ total }}.');
assert.equal(document.get('total').text, '€45.38');
assert.match(document.render(markdown), /You pay €45\\.38\\./);
console.log('@calcdown/core works in Node ' + process.versions.node);
`);
  console.log(run('node', ['core.js'], project).trim());
  console.log(run('npx', ['--yes', '--package', `node@${oldest}`, 'node', 'core.js'], project).trim());

  // The types, for both ways in which projects look up modules.
  writeFileSync(join(project, 'types.ts'), `
import { createEngine } from '@calcdown/core';
import { html } from '@calcdown/core/html';
import { createEditor } from '@calcdown/editor';
import { createKeys } from '@calcdown/editor/keys';
const editor = createEditor(document.body, { engine: createEngine({ locale: 'en-US' }), value: '1 + 1', onChange: ({ value }) => value.length });
createKeys(editor).destroy();
export const page: string = editor.document.render(html, { page: true });
`);
  const strict = ['--noEmit', '--strict', '--target', 'es2022', '--lib', 'es2023,dom,dom.iterable', '--types', ''];
  for (const lookup of [['--module', 'nodenext'], ['--module', 'esnext', '--moduleResolution', 'bundler']]) run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), ...strict, ...lookup, 'types.ts'], project);
  console.log('The types are right');

  writeFileSync(join(project, 'page.js'), `
import { createEngine } from '@calcdown/core';
import { createEditor } from '@calcdown/editor';
import '@calcdown/editor/style.css';
createEditor(document.querySelector('#editor'), { engine: createEngine({ locale: 'en-US' }), value: '€250 + 21%' });
`);
  await build({ absWorkingDir: project, entryPoints: ['page.js'], bundle: true, format: 'esm', outdir: 'site', logLevel: 'error' });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><style>${readFileSync(join(project, 'site/page.css'), 'utf8')}</style><div id="editor" style="height: 200px"></div>`);
    await page.addScriptTag({ content: readFileSync(join(project, 'site/page.js'), 'utf8'), type: 'module' });
    assert.equal(await page.locator('.calcdown-results').innerText(), '€302.50');
  } finally {
    await browser.close();
  }
  console.log(`@calcdown/editor works in Chrome\nVersion ${core.version} is good`);
} finally {
  rmSync(project, { recursive: true, force: true });
}
