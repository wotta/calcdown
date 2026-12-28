import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Tells the browser at the top of a page which files the first example needs. Otherwise it finds them in rounds:
 * the page, then a small script, then the editor. On a slow connection every round takes long.
 */
export const preload = {
  name: 'calcdown-preload',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const root = fileURLToPath(dir), files = readdirSync(`${root}_astro`);
      const only = pattern => {
        const found = files.filter(file => pattern.test(file));
        if (found.length !== 1) throw new Error(`Expected one file like ${pattern}, found ${found.length}`);
        return found[0];
      };
      const needed = new Set();
      const follow = file => {
        if (needed.has(file)) return;
        needed.add(file);
        for (const [, next] of readFileSync(`${root}_astro/${file}`, 'utf8').matchAll(/(?:from|import)\s*\(?\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) follow(next);
      };
      follow(only(/^live\..+\.js$/));
      const tags = `<link rel="preload" href="/_astro/${only(/^source-sans-3-latin-wght-normal\..+\.woff2$/)}" as="font" type="font/woff2" crossorigin>`
        + [...needed].map(file => `<link rel="modulepreload" href="/_astro/${file}">`).join('');
      for (const file of readdirSync(root, { recursive: true })) {
        if (!file.endsWith('index.html') || file.startsWith('demo')) continue;
        const page = readFileSync(root + file, 'utf8');
        if (page.includes('<calc-example')) writeFileSync(root + file, page.replace(/<title>/, `${tags}<title>`));
      }
    },
  },
};
