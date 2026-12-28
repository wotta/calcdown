// Lets esbuild read Svelte files, for the tests.
import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';

export const svelte = (generate = 'client') => ({
  name: 'svelte',
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, ({ path }) => {
      const { js, warnings } = compile(readFileSync(path, 'utf8'), { filename: path, generate });
      return { contents: js.code, warnings: warnings.map(({ message }) => ({ text: message })) };
    });
  },
});
