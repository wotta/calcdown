import { copyFileSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const path = name => new URL(name, import.meta.url);
const bundle = async entry => (await build({ entryPoints: [path(entry).pathname], bundle: true, minify: true, format: 'esm', target: 'es2022', charset: 'utf8', write: false })).outputFiles[0].text.trim();

const [script, outputs, style] = await Promise.all([bundle('demo.js'), bundle('outputs.js'), bundle('../packages/editor/style.css')]);
// async lets the editor start before the rest of the page has arrived.
const moduleTag = code => `<script type="module" async>${code.replaceAll('</script', '<\\/script')}</script>`;
const page = readFileSync(path('index.html'), 'utf8')
  .replace('<!-- editor style -->', () => `<style>${style}</style>`)
  .replace('<!-- script -->', () => `${moduleTag(script)}\n${moduleTag(outputs)}`);
mkdirSync(path('dist'), { recursive: true });
writeFileSync(path('dist/index.html'), page);
// Loaded by the page when Diagrams is turned on.
copyFileSync(path('../node_modules/mermaid/dist/mermaid.min.js'), path('dist/mermaid.min.js'));
console.log(`Open ${path('dist/index.html').pathname}`);
