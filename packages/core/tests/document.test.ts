import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEngine } from '../src/index.ts';
import type { DocumentData } from '../src/index.ts';
import { json } from '../src/outputs/json.ts';
import { markdown } from '../src/outputs/markdown.ts';

const engine = createEngine({ locale: 'en-US', now: () => new Date(2026, 11, 23, 23, 30) });
const value = (formula: string) => {
  const result = engine.evaluate(formula);
  return result.ok ? result.value : result.error.code;
};

describe('result values', () => {
  it('keeps type and unit apart from the number', () => {
    assert.deepEqual(value('€12.50 * 3'), { type: 'money', value: '37.50', currency: 'EUR' });
    assert.deepEqual(value('21%'), { type: 'percent', value: '21' });
    assert.deepEqual(value('90 km / 1.5 h'), { type: 'quantity', value: '60', unit: 'km/h' });
    assert.deepEqual(value('85 EUR/h * 1'), { type: 'quantity', value: '85', unit: 'EUR/h' });
    assert.deepEqual(value('3 m * 2 m'), { type: 'quantity', value: '6', unit: 'm^2' });
    assert.deepEqual(value('today + 1 day'), { type: 'date', value: '2026-12-24' });
    assert.deepEqual(value('today + 90 min'), { type: 'date', value: '2026-12-23T01:30' });
    assert.deepEqual(value('[1, "a", true]'), { type: 'list', value: [{ type: 'number', value: '1' }, { type: 'text', value: 'a' }, { type: 'boolean', value: true }] });
  });
  it('is exact where JavaScript numbers are not', () => {
    assert.deepEqual(value('123456789012345678.91 + 0.01'), { type: 'number', value: '123456789012345678.92' });
    assert.deepEqual(value('€80.01/h * 2 h / 3 * 3'), { type: 'money', value: '160.02', currency: 'EUR' });
    assert.deepEqual(value('2^70'), { type: 'number', value: '1180591620717411303424' });
    assert.deepEqual(value('1 / 3'), { type: 'number', value: `0.${'3'.repeat(34)}` });
  });
  it('stays exact when units do not divide evenly', () => {
    assert.deepEqual(value('70 EUR/h * 6.3 s'), { type: 'money', value: '0.1225', currency: 'EUR' });
  });
});

const source = `# Trip

people = 4

[costs]
| Item  | Price | Total |
|:------|------:|:-----:|
| Train | €34.20 | =B2 * people |

Total: SUM(costs.Total)
half = 50% of prev

Each pays {{ prev / people }}.

- one
- 10% on people

\`\`\`
x = 1
\`\`\``;

describe('document', () => {
  const document = engine.run(source);

  it('describes the structure', () => {
    assert.deepEqual(document.blocks.map(b => [b.type, b.start, b.end]), [
      ['heading', 0, 1], ['calculation', 2, 3], ['table', 4, 8], ['calculation', 9, 11], ['paragraph', 12, 13], ['list', 14, 16], ['code', 17, 20],
    ]);
    const table = document.blocks[2]!;
    assert.ok(table.type === 'table');
    assert.deepEqual([table.name, table.alignments], ['costs', ['left', 'right', 'center']]);
    assert.deepEqual(table.rows[1]!.map(c => [c.reference, c.text]), [['A2', 'Train'], ['B2', '€34.20'], ['C2', '=B2 * people']]);
  });
  it('gives the position and dependencies of formulas', () => {
    for (const f of document.formulas) assert.equal(document.lines[f.line]!.slice(f.start, f.end).trim(), f.source);
    const total = document.formulas.find(f => f.source === 'SUM(costs.Total)')!;
    assert.deepEqual(total.dependsOn.map(id => document.formulas[id]!.name), ['costs.C2']);
  });
  it('defines variables inside sentences', () => {
    const doc = engine.run('We need {{ qty = 3 }} chairs for {{ qty * €20 }}.');
    assert.deepEqual(doc.formulas.map(f => [f.kind, f.name, f.source, doc.lines[0]!.slice(f.outerStart, f.outerEnd)]), [['inline', 'qty', '3', '{{ qty = 3 }}'], ['inline', null, 'qty * €20', '{{ qty * €20 }}']]);
    assert.equal(doc.render(markdown), 'We need 3 chairs for €60.00.');
  });
  it('looks up variables and cells', () => {
    const texts = ['half', 'costs.c2', 'people'].map(name => document.get(name)).map(r => r?.ok && r.text);
    assert.deepEqual(texts, ['€68.40', '€136.80', '4']);
    assert.equal(document.get('nope'), undefined);
  });
  it('gives tokens for highlighting', () => {
    const line = 't = SUM(x, 2 km) & "a" to % {{';
    const tokens = engine.run('t = SUM(x, 2 km) & "a"').tokens(0);
    assert.deepEqual(tokens.map(t => [line.slice(t.start, t.end), t.kind]), [
      ['t', 'name'], ['SUM', 'function'], ['(', 'operator'], ['x', 'name'], [',', 'operator'], ['2', 'number'], ['km', 'number'], [')', 'operator'], ['&', 'operator'], ['"a"', 'text'],
    ]);
  });
  it('handles chains of any length', () => {
    const chain = Array.from({ length: 20000 }, (_, i) => (i === 19999 ? `v${i} = 1` : `v${i} = v${i + 1} + 1`)).join('\n');
    const result = engine.run(chain).get('v0');
    assert.equal(result?.ok && result.text, '20,000');
  });
});

describe('outputs', () => {
  const document = engine.run(source);

  it('renders JSON', () => {
    const data: DocumentData = JSON.parse(document.render(json));
    assert.deepEqual(data, document.toJSON());
    assert.equal(document.render(json, { indent: 0 }).includes('\n'), false);
  });
  it('renders Markdown with results', () => {
    assert.equal(document.render(markdown), `# Trip

people = 4

**costs**

| Item  | Price | Total |
|:------|------:|:-----:|
| Train | €34.20 | €136.80 |

Total: €136.80  
half = €68.40

Each pays €17.10.

- one
- 10% on people = 4.4

\`\`\`
x = 1
\`\`\``);
  });
  it('escapes text results in Markdown', () => {
    const out = engine.run('a {{ "*b* <i>" }} {{ 5 }}\n\n| x |\n|---|\n| ="p" & "|q" |').render(markdown);
    assert.equal(out.split('\n')[0], 'a \\*b\\* \\<i\\> 5');
    const table = engine.run('x = "p" & "|q"\n\n| a | b |\n|---|---|\n| =x | is {{ x }} |').render(markdown);
    assert.equal(table.split('\n').at(-1), '| p\\|q | is p\\|q |');
  });
  it('leaves failed formulas out of Markdown', () => {
    const broken = engine.run('# A\n\n€5 + 3 km\n\n1 + 1\nx = 1 / 0\n2 + 2\n1 / 0\n\nCosts {{ x }} each.\n- 1 / 0\n- 3 + 3\n\n| a | b |\n|---|---|\n| =x | 5 |\n| 1,50 | =2*3 |\n\nRent: €12,50');
    assert.equal(broken.render(markdown), '# A\n\n1 + 1 = 2  \n2 + 2 = 4\n\nCosts … each.\n- 3 + 3 = 6\n\n| a | b |\n|---|---|\n|  | 5 |\n| 1,50 | 6 |\n\nRent: €12,50');
    assert.ok(broken.render(markdown, { errors: 'show' }).includes("€5 + 3 km = ⚠ Can't combine EUR and km"));
    assert.ok(broken.render(markdown, { errors: 'show' }).endsWith('Rent: €12,50 = ⚠ Unexpected ",". Decimals use a point'));
    assert.ok(broken.render(json).includes("Can't combine EUR and km"));
  });
  it('can note that formulas were left out of Markdown', () => {
    const note = (source: string) => engine.run(source).render(markdown, { errors: 'note' });
    assert.equal(note('1 + 1\nx = 1 / 0\n{{ x }} and {{ x }}\n'), '1 + 1 = 2\n… and …\n\n> ⚠ 3 formulas left out because of errors (lines 2, 3 of the original)');
    assert.equal(note('a\n\n1 / 0'), 'a\n\n> ⚠ 1 formula left out because of errors (line 3 of the original)');
    assert.equal(note('1 + 1\n\nRent: €12,50'), '1 + 1 = 2\n\nRent: €12,50');
  });
  it('accepts custom renderers', () => {
    const names = (doc: typeof document, options?: { upper: boolean }) => doc.formulas.filter(f => f.kind === 'definition').map(f => (options?.upper ? f.name!.toUpperCase() : f.name));
    assert.deepEqual(document.render(names, { upper: true }), ['PEOPLE', 'HALF']);
  });
});
