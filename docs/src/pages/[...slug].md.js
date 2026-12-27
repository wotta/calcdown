import { getCollection } from 'astro:content';
import { pageMarkdown } from '../markdown.js';

export const getStaticPaths = async () => (await getCollection('docs')).map(entry => ({ params: { slug: entry.id }, props: { entry } }));
export const GET = ({ props, site }) => new Response(pageMarkdown(props.entry, site), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
