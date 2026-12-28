import { getCollection } from 'astro:content';

const SECTIONS = { guide: 'Guide', examples: 'Examples', reference: 'Reference' };

/** A list of all pages in Markdown, for tools that read documentation. */
export async function GET({ site }) {
  const pages = await getCollection('docs');
  const sections = Object.entries(SECTIONS).map(([folder, name]) => `## ${name}\n\n${pages.filter(({ id }) => id.split('/')[0] === folder).map(({ id, data }) => `- [${data.title}](${new URL(`/${id}.md`, site)}): ${data.description}`).join('\n')}`);
  return new Response(`# Calcdown

> Calcdown is a free text editor that calculates, also called a notepad calculator: write down what you know, and the answers appear next to your words. It is also a TypeScript engine and editor to use in other applications.

Install with: npm install @calcdown/core @calcdown/editor. The editor has components for React, Vue and Svelte. A demo is at ${new URL('/demo/', site)}. The source is at https://github.com/wotta/calcdown.

${sections.join('\n\n')}
`);
}
