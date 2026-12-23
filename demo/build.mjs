import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const path = name => new URL(name, import.meta.url);
const bundle = async entry => (await build({ entryPoints: [path(entry).pathname], bundle: true, minify: true, format: 'esm', target: 'es2022', charset: 'utf8', write: false })).outputFiles[0].text.trim();

const [script, style] = await Promise.all([bundle('demo.js'), bundle('../packages/editor/style.css')]);
const page = readFileSync(path('index.html'), 'utf8')
  .replace('<!-- editor style -->', () => `<style>${style}</style>`)
  .replace('<!-- script -->', () => `<script type="module">${script.replaceAll('</script', '<\\/script')}</script>`);
mkdirSync(path('dist'), { recursive: true });
writeFileSync(path('dist/index.html'), page);
console.log(`Open ${path('dist/index.html').pathname}`);
