// The steps of a release. README.md has the order.
//   node ci/release.mjs prepare 0.2.0    sets the version and date everywhere
//   node ci/release.mjs check v0.2.0     stops when something is not ready for this tag
//   node ci/release.mjs stage            uploads ./release to npm, where it waits for approval
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Staging needs npm 11.15 or newer, and not every Node comes with that.
const NPM = 'npm@11.21.3';
const NAMES = ['core', 'editor'], root = resolve(import.meta.dirname, '..');
const [step, value = '', ...flags] = process.argv.slice(2);
const read = path => readFileSync(join(root, path), 'utf8');
const manifest = name => `packages/${name}/package.json`;
const stop = message => {
  console.error(message);
  process.exit(1);
};
const versionOf = text => /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(text) ? text : stop(`"${text}" is not a version such as 0.2.0`);

function prepare(version) {
  const changelog = read('CHANGELOG.md'), heading = `## ${version} (not released yet)`;
  if (!changelog.includes(`${heading}\n`)) stop(`CHANGELOG.md needs a part called "${heading}"`);
  writeFileSync(join(root, 'CHANGELOG.md'), changelog.replace(heading, `## ${version} (${new Date().toISOString().slice(0, 10)})`));
  for (const name of NAMES) {
    const data = JSON.parse(read(manifest(name)));
    data.version = version;
    delete data.private;
    if (data.dependencies?.['@calcdown/core']) data.dependencies['@calcdown/core'] = version;
    writeFileSync(join(root, manifest(name)), `${JSON.stringify(data, null, 2)}\n`);
  }
  execFileSync('npm', ['install', '--package-lock-only', '--no-audit', '--no-fund'], { cwd: root, stdio: 'inherit' });
  const left = problems(version);
  console.log(left.length ? `Version ${version} is set. Still to do:\n- ${left.join('\n- ')}` : `Version ${version} is ready for a pull request`);
}

function problems(version) {
  const found = [], [core, editor] = NAMES.map(name => JSON.parse(read(manifest(name))));
  for (const data of [core, editor]) {
    if (data.version !== version) found.push(`${data.name} has version ${data.version}`);
    if (data.private) found.push(`${data.name} is still private`);
  }
  if (editor.dependencies['@calcdown/core'] !== version) found.push(`${editor.name} uses @calcdown/core ${editor.dependencies['@calcdown/core']}`);
  if (!new RegExp(`^## ${version.replaceAll('.', '\\.')} \\(\\d{4}-\\d\\d-\\d\\d\\)$`, 'm').test(read('CHANGELOG.md'))) found.push(`CHANGELOG.md has no date for ${version}`);
  for (const file of readdirSync(join(root, 'docs/src'), { recursive: true })) {
    if (/\.(astro|js|mdx?)$/.test(file) && /not on npm yet/i.test(read(join('docs/src', file)))) found.push(`docs/src/${file} says "not on npm yet"`);
  }
  return found;
}

function stage() {
  const files = readdirSync(join(root, 'release')), failed = [];
  // The editor needs the core, so the core is first in the list to approve.
  for (const name of NAMES) {
    const file = files.find(file => file.startsWith(`calcdown-${name}-`)) ?? stop(`There is no package for ${name} in ./release`);
    // Next to a version, npm wants to know which one is the latest. A version such as 0.2.0-beta.1 is not.
    const tag = /-\d+\.\d+\.\d+-/.test(file) ? 'next' : 'latest';
    const { status } = spawnSync('npx', ['--yes', NPM, 'stage', 'publish', `./release/${file}`, '--access', 'public', '--tag', tag, ...[value, ...flags].filter(Boolean)], { cwd: root, stdio: 'inherit' });
    if (status) failed.push(file);
  }
  if (failed.length) stop(`npm did not accept ${failed.join(' and ')}`);
}

if (step === 'prepare') prepare(versionOf(value));
else if (step === 'check') {
  const found = problems(versionOf(value.replace(/^v/, '')));
  if (found.length) stop(`${value} is not ready:\n- ${found.join('\n- ')}`);
  console.log(`${value} is ready`);
} else if (step === 'stage') stage();
else stop('Use prepare, check or stage');
