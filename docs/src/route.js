import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

const SECTIONS = { examples: 'Examples' };

/** Adds what search engines and link previews need, and Starlight does not have. */
export const onRequest = defineRouteMiddleware(context => {
  const { entry, head } = context.locals.starlightRoute, { id, data } = entry;
  if (id === '404') return;
  const url = path => new URL(path, context.site).href, [folder, page] = id.split('/');
  const image = url(`/og/${id}.png`), crumbs = [{ name: 'Calcdown', item: url('/') }];
  if (page && SECTIONS[folder]) crumbs.push({ name: SECTIONS[folder], item: url(`/${folder}/`) });
  crumbs.push({ name: data.title, item: url(`/${id}/`) });
  head.push(
    { tag: 'meta', attrs: { property: 'og:image', content: image }, content: '' },
    { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' }, content: '' },
    { tag: 'meta', attrs: { property: 'og:image:height', content: '630' }, content: '' },
    { tag: 'meta', attrs: { property: 'og:image:alt', content: data.title }, content: '' },
    { tag: 'link', attrs: { rel: 'alternate', type: 'text/markdown', href: url(`/${id}.md`) }, content: '' },
    { tag: 'script', attrs: { type: 'application/ld+json' }, content: JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((crumb, i) => ({ '@type': 'ListItem', position: i + 1, ...crumb })) }) },
  );
});
