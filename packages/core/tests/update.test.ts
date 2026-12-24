import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createEngine } from '../src/index.ts';

const engine = createEngine({ locale: 'en-US' });
const START = `# Notes

a = 4
b = a * 2
c = b + d
d = 1

Rent: €100
Food: €50
sum
prev * 2

[t]
| Name | N | Total |
|---|---|---|
| x | 2 | =B2 * a |
| y |  | =B3 + B2 |

SUM(t.Total)
t.B3
loop = pool
pool = loop + a
We need {{ qty = 3 }} chairs, {{ qty * b }} in total.
- 10% on a
\`\`\`
a = 9
\`\`\`
end`;

let seed = 1;
const random = (n: number) => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % n;
};
const PIECES = ['1', '7', ' ', '\n', '|', '=', 'a', 'b', 'sum', ' + 1', '{{ ', ' }}', '#', '€', ',', '.5', 'x = 2', '```', '[t]', 'loop', '(', ')', 'today', ' * 2 beds', 'beds = 3', ' +', ' +\n', ' -\n', '/month', ' -', '# May\n', '// ', ' // ', '\n// ', '\nq =\n', 'two words = 3', 'tip €4', ''];

it('gives the same document as reading it from scratch, for random edits', () => {
  for (let round = 0; round < 40; round++) {
    let source = START, document = engine.run(source);
    for (let i = 0; i < 40; i++) {
      const at = random(source.length + 1), previous = document, before = i % 10 === 0 ? JSON.stringify(previous) : '';
      source = source.slice(0, at) + PIECES[random(PIECES.length)] + source.slice(at + (random(3) ? 0 : random(4)));
      if (random(2)) previous.calculate(0);
      document = engine.run(source, previous);
      if (random(3) === 0) continue; // Not calculated yet when the next edit arrives.
      assert.deepEqual(document.toJSON(), engine.run(source).toJSON(), source);
      if (i % 10 === 0) assert.equal(JSON.stringify(previous), before, 'the previous document must not change');
    }
  }
});
it('ignores a previous document from another engine', () => {
  const dutch = createEngine({ locale: 'nl-NL' }).run('€1,50 * 2\nx = 1');
  assert.deepEqual(engine.run('€1,50 * 2\nx = 2', dutch).toJSON(), engine.run('€1,50 * 2\nx = 2').toJSON());
});
it('refreshes today after midnight', () => {
  let now = new Date(2026, 11, 23);
  const clock = createEngine({ locale: 'en-US', now: () => now }), first = clock.run('d = today + 1 day\nx = 1');
  now = new Date(2026, 11, 24);
  const result = clock.run('d = today + 1 day\nx = 2', first).get('d');
  assert.equal(result?.ok && result.text, 'Fri, Dec 25, 2026');
});
