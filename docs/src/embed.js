/** Headings of a finished document inside a page. They go below the headings of the page itself, which has the only h1. */
export const embed = html => html.replace(/<(\/?)h([1-6])\b/g, (_, slash, level) => `<${slash}h${Math.min(6, Number(level) + 2)}`);
