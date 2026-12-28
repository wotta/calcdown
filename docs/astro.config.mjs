import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { exampleHtml } from './src/example.js';
import { codeThemes } from './src/code-themes.js';
import { preload } from './src/preload.js';

/** Turns a ```calcdown block into an example that people can edit. An example with a mistake stops the build. */
const examples = {
  name: 'calcdown-examples',
  code(node, context) {
    if (node.lang === 'calcdown') context.replaceNode(node, { type: 'html', value: exampleHtml(node.value, node.meta?.split(' ') ?? []) });
  },
};

export default defineConfig({
  site: 'https://calcdown.woutervm.com',
  trailingSlash: 'always',
  // Text shows sooner when the browser does not have to fetch the styles first.
  build: { inlineStylesheets: 'always' },
  markdown: { processor: satteri({ mdastPlugins: [examples], features: { smartPunctuation: false } }) },
  integrations: [
    preload,
    // The demo is made by another build, so Astro does not know it.
    sitemap({ customPages: ['https://calcdown.woutervm.com/demo/'] }),
    starlight({
      title: 'Calcdown',
      description: 'A free text editor that calculates, with the answers next to your words.',
      routeMiddleware: './src/route.js',
      logo: { src: './src/logo.svg', alt: '' },
      favicon: '/favicon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/wotta/calcdown' }],
      customCss: ['@fontsource-variable/petrona/wght.css', '@fontsource-variable/source-sans-3/wght.css', '@calcdown/editor/style.css', './src/styles/docs.css', './src/styles/example.css'],
      components: { Footer: './src/components/Footer.astro', MarkdownContent: './src/components/MarkdownContent.astro' },
      expressiveCode: { themes: codeThemes, minSyntaxHighlightingColorContrast: 0, styleOverrides: { borderRadius: '6px', frames: { shadowColor: 'transparent', terminalTitlebarBackground: 'var(--sl-color-gray-6)', terminalTitlebarBorderBottomColor: 'transparent', terminalTitlebarDotsForeground: '#7D898E' } } },
      sidebar: [
        { label: 'Guide', items: ['guide/start', 'guide/totals', 'guide/tables', 'guide/percentages', 'guide/units', 'guide/dates', 'guide/text', 'guide/charts', 'guide/diagrams', 'guide/mistakes'] },
        { label: 'Examples', items: ['examples', 'examples/keep-the-car', 'examples/budget', 'examples/trip-budget', 'examples/project-planning', 'examples/split-a-bill'] },
        { label: 'Reference', items: ['reference/functions', 'reference/install', 'reference/core', 'reference/extend', 'reference/outputs', 'reference/editor'] },
        { label: 'Demo', link: '/demo/' },
      ],
    }),
  ],
});
