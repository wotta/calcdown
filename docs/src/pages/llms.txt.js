import { getCollection } from 'astro:content';

const SECTIONS = { guide: 'Guide', examples: 'Examples', reference: 'Reference' };

/** A list of all pages in Markdown, for tools that read documentation. */
export async function GET({ site }) {
  const pages = await getCollection('docs');
  const sections = Object.entries(SECTIONS).map(([folder, name]) => `## ${name}\n\n${pages.filter(({ id }) => id.split('/')[0] === folder).map(({ id, data }) => `- [${data.title}](${new URL(`/${id}.md`, site)}): ${data.description}`).join('\n')}`);
  return new Response(`# Calcdown

> A free notepad calculator and plain-text spreadsheet, and a TypeScript engine and editor to use it in other applications.

Not on npm yet. The packages will be called @calcdown/core and @calcdown/editor. A demo is at ${new URL('/demo/', site)}.

${sections.join('\n\n')}
`);
}
