import { functions } from '../../packages/editor/dist/catalog.js';
import { exampleText } from './example.js';
import { engineWith } from './engine.js';
import { exampleOf, groups, table } from './functions.js';

const engine = engineWith();

/** The text of an example, with every result after its line. */
function withResults(code) {
  const document = engine.run(code);
  document.calculate(Infinity);
  return document.lines.map((line, i) => {
    const results = document.formulasOnLine(i).filter(f => !f.literal || !f.result.ok).map(f => (f.result.ok ? f.result.text : `error: ${f.result.error.message}`));
    return results.length ? `${line}  → ${results.join(', ')}` : line;
  }).join('\n');
}
const functionList = () => [withResults(table), ...groups.map(group => `## ${group}\n\n${functions.filter(f => f.group === group).map(({ name, description }) => {
  const { example, result } = exampleOf(name);
  return `- \`${name}\`: ${description} Example: \`${example}\`${result === null ? '' : ` gives ${result}`}`;
}).join('\n')}`)];

/** A page as plain Markdown, for people and tools that read the source. The results are in the examples. */
export function pageMarkdown({ id, body, data }, site) {
  let text = body.replace(/^(`{3,})calcdown(.*)\n([\s\S]*?)^\1$/gm, (_, fence, flags, code) => `${fence}text\n${withResults(exampleText(code.trimEnd(), flags.trim().split(' ')))}\n${fence}`);
  if (id === 'reference/functions') {
    const [first, ...list] = functionList();
    text = `${text.slice(0, text.indexOf('<Functions')).replace(/^import .*\n/gm, '').trim()}\n\n\`\`\`text\n${first}\n\`\`\`\n\n${list.join('\n\n')}`;
  }
  text = text.replace(/^:::(\w+)\n([\s\S]*?)^:::$/gm, (_, kind, note) => `> **${kind[0].toUpperCase()}${kind.slice(1)}:** ${note.trim().replaceAll('\n', '\n> ')}`);
  return `# ${data.title}\n\n${data.description}\n\n${text.trim()}\n`.replace(/\]\(\//g, `](${site.origin}/`);
}
