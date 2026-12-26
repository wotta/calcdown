import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chart } from '../src/extensions/chart.ts';
import { mermaid } from '../src/extensions/mermaid.ts';
import { createEngine } from '../src/index.ts';
import type { EngineOptions, ResultValue } from '../src/index.ts';
import { html } from '../src/outputs/html.ts';
import { markdown } from '../src/outputs/markdown.ts';

const show = (formula: string, options: EngineOptions) => {
  const result = createEngine({ locale: 'en-US', ...options }).evaluate(formula);
  return result.ok ? result.text : `! ${result.error.code}: ${result.error.message}`;
};

describe('own functions', () => {
  const functions = {
    SHIPPING: (weight: ResultValue): ResultValue => ({ type: 'money', value: weight.type === 'quantity' && Number(weight.value) > 2 ? '6.95' : '3.95', currency: 'EUR' }),
    DOUBLE: (n: ResultValue) => (n.type === 'number' ? Number(n.value) * 2 : 0),
    SPEED: () => ({ type: 'quantity' as const, value: 25, unit: 'm/s' }),
    BROKEN: () => { throw new Error('no connection'); },
    SOM: 'SUM', ALS: 'IF', TOTAAL: 'SOM', LUS: 'LUS',
  };
  it('take and return plain data', () => {
    assert.equal(show('SHIPPING(3 kg) * 2', { functions }), '€13.90');
    assert.equal(show('shipping(500 g to kg)', { functions }), '€3.95');
    assert.equal(show('DOUBLE(4) + 1', { functions }), '9');
    assert.equal(show('SPEED() to km/h', { functions }), '90 km/h');
  });
  it('can be another name for an existing function', () => {
    assert.equal(show('SOM(1, 2) + TOTAAL(3)', { functions }), '6');
    assert.equal(show('ALS(1 < 2, "ja", 1 / 0)', { functions }), 'ja');
    assert.match(show('LUS(1)', { functions }), /unknown-function/);
  });
  it('show their error to the user', () => {
    assert.equal(show('BROKEN()', { functions }), '! function: BROKEN: no connection');
  });
});

describe('own units, variables and rates', () => {
  it('adds units', () => {
    const units = { 'piece, pieces': null, 'box, boxes': '24 piece', 'pallet, pallets': '40 boxes', nmi: '1852 m' };
    assert.equal(show('2 pallets to box', { units }), '80 boxes');
    assert.equal(show('1 box + 6 pieces to pieces', { units }), '30 pieces');
    assert.equal(show('€48 / 1 box * 6 pieces', { units }), '€12.00');
    assert.equal(show('10 nmi to km', { units }), '18.52 km');
    assert.throws(() => createEngine({ units: { crate: '5 frogs' } }), /Unit "crate"/);
    assert.throws(() => createEngine({ units: { crate: '5' } }), /needs one other unit/);
  });
  it('adds variables, which a document can define itself', () => {
    const variables = { vat: '21%', price: '€12.50', people: 4, city: { type: 'text' as const, value: 'Antwerp' } };
    assert.equal(show('price * people + vat', { variables }), '€60.50');
    assert.equal(show('city & "!"', { variables }), 'Antwerp!');
    const engine = createEngine({ locale: 'nl-NL', variables });
    assert.equal(engine.run('price * 2\nprice').formulas.map(f => f.result.ok && f.result.text).join(), '€ 25,00,€ 12,50');
    assert.equal(engine.run('price = €2\nprice * 2').get('price')?.ok, true);
    assert.equal(engine.run('price = €2\nprice * 2').render(markdown), 'price = €2  \nprice * 2 = € 4,00');
  });
  it('exchanges currencies when there are rates', () => {
    const rates = { EUR: 1, USD: '1.10', TRY: 40 };
    assert.equal(show('€10 to USD', { rates }), '$11.00');
    assert.equal(show('€10 + $11', { rates }), '€20.00');
    assert.equal(show('$11 = €10', { rates }), 'true');
    assert.equal(show('SUM(€1, $1.10, 40 TRY)', { rates }), '€3.00');
    assert.equal(show('11 USD/h to EUR/h', { rates }), '€10.00/h');
    assert.match(show('€10 + £5', { rates }), /unit-mismatch/);
    assert.match(show('€10 + $11', {}), /unit-mismatch/);
    assert.throws(() => createEngine({ rates: { EUR: 0 } }), TypeError);
  });
});

const SOURCE = `[costs]
| Item | Total | Note |
|---|---|---|
| <b>Train</b> | €34.20 | a |
| Hotel | €118.50 | b |
| Refund | €-12 | |

\`\`\`chart bar
title: Costs & more
labels: costs.Item
Total: costs.Total
\`\`\``;

describe('charts', () => {
  const engine = createEngine({ locale: 'en-US', extensions: [chart()] });
  const draw = (body: string, info = 'bar') => {
    const document = engine.run(`a = 5\n\`\`\`chart ${info}\n${body}\n\`\`\``), result = document.drawExtension(1, 300);
    return result.ok ? result.html : result.error.message;
  };

  it('are off by default', () => {
    const document = createEngine({ locale: 'en-US' }).run(SOURCE);
    assert.deepEqual(document.extensionLines, []);
    assert.equal(document.blocks.at(-1)!.type, 'code');
  });
  it('draw their values, with escaped text', () => {
    const document = engine.run(SOURCE), result = document.drawExtension(7);
    assert.deepEqual(document.extensionLines, [7]);
    assert.ok(result.ok);
    assert.equal(result.html.match(/<path d="M[^"]*" fill="#E11486"/g)?.length, 3);
    assert.ok(result.html.includes('Costs &#38; more') && result.html.includes('&#60;b&#62;Train') && !result.html.includes('<b>'));
    assert.ok(result.html.includes('€118.50') && result.html.includes('-€12.00'));
    assert.ok(!/NaN|undefined|Infinity/.test(result.html));
  });
  it('become a table in Markdown and a figure in HTML', () => {
    const document = engine.run(SOURCE);
    assert.ok(document.render(markdown).endsWith('**Costs & more**\n\n|  | Total |\n| --- | ---: |\n| \\<b\\>Train\\</b\\> | €34.20 |\n| Hotel | €118.50 |\n| Refund | -€12.00 |'));
    assert.ok(document.render(html).includes('<figure><svg class="calcdown-chart"'));
  });
  it('update when a value they use changes', () => {
    const first = engine.run(SOURCE), second = engine.run(SOURCE.replace('€118.50', '€200'), first), result = second.drawExtension(7);
    assert.ok(result.ok && result.html.includes('€200.00'));
    const edited = engine.run(SOURCE.replace('Total: costs.Total', 'Total: costs.Total * 2'), first).drawExtension(7);
    assert.ok(edited.ok && edited.html.includes('€237.00'));
  });
  it('draw lines and pies', () => {
    assert.match(draw('labels: [2027-01-01, 2027-01-02, 2027-02-01]\nA: [1, 2, 3]\nB: [3, 1, 2]', 'line'), /<svg.*>A<\/text>.*>B<\/text>/s);
    assert.match(draw('[1, 1, 2]', 'pie'), /50%/);
    assert.match(draw('[1, 2, 3, 4, 5, 6, 7, 8]', 'pie'), /Other/);
    for (const kind of ['bar', 'line', 'pie']) for (const values of ['[5]', '[0, 5]', 'a', '[0.001, 0.002]', '[1000000, 2]']) assert.ok(!/NaN|undefined|Infinity|^(?!<svg)/.test(draw(values, kind)), `${kind} ${values}`);
  });
  it('explain what is wrong', () => {
    assert.match(draw('title: only'), /needs values/);
    assert.match(draw('[€1, 2 km]'), /same unit/);
    assert.match(draw('["a"]'), /no numbers/);
    assert.match(draw('[1, -1]', 'pie'), /negative/);
    assert.match(draw('[1]', 'radar'), /bar, line or pie/);
    assert.match(draw('costs.Total'), /Unknown table/);
  });
  it('are left out of Markdown when they fail', () => {
    const document = engine.run('1 + 1\n\n```chart pie\n[-1]\n```');
    assert.equal(document.render(markdown).trim(), '1 + 1 = 2');
    assert.match(document.render(markdown, { errors: 'note' }), /1 formula left out because of errors \(line 3 /);
    assert.match(document.render(markdown, { errors: 'show' }), /⚠ A pie chart cannot show negative values/);
  });
});

describe('Mermaid diagrams', () => {
  const VALUES = `total = €1,234.50
vat = 21%
start = 2027-01-04
odd = "a (b) <c> # d; e"

[costs]
| Item | Kind | Price | Start | Days |
|---|---|---|---|---|
| Train, fast | travel | €34.20 | 2027-01-04 | 2 |
| "Hotel" (2x) | stay | €1,200 | 2027-01-06 | 3 |
`;
  const engine = createEngine({ locale: 'en-US', extensions: [mermaid()] });
  const run = (body: string, from = engine) => from.run(`${VALUES}\n\`\`\`mermaid\n${body}\n\`\`\`\nend`);
  /** The Mermaid text that is made, or the error. */
  const fill = (body: string) => {
    const document = run(body), result = document.drawExtension(document.extensionLines[0]!);
    return result.ok ? result.markdown!.split('\n').slice(1, -1).join('\n') : `! ${result.error.message}`;
  };

  it('are off by default', () => {
    const document = createEngine({ locale: 'en-US' }).run('a = 1\n```mermaid\nflowchart LR\n  A[{{ a }}]\n```');
    assert.deepEqual([document.extensionLines, document.blocks.at(-1)!.type, document.formulaCount], [[], 'code', 1]);
  });
  it('fill in values as the document shows them', () => {
    assert.equal(fill('flowchart LR\n  A["Total {{ total }}"] -->|{{ vat }}| B[{{ total + vat }} on {{ start }}]'),
      'flowchart LR\n  A["Total €1,234.50"] -->|21%| B[€1,493.75 on Mon, Jan 4, 2027]');
    assert.equal(fill('sequenceDiagram\n  A->>B: Pay {{ total * 2 }}'), 'sequenceDiagram\n  A->>B: Pay €2,469.00');
    assert.equal(createEngine({ locale: 'nl-NL', extensions: [mermaid()] }).run('a = 1,5\n```mermaid\nflowchart LR\n  A[{{ a * €3 }}]\n```').render(markdown), 'a = 1,5\n```mermaid\nflowchart LR\n  A[€\u00a04,50]\n```', 'an amount stays on one line');
  });
  it('escape what has a meaning in Mermaid, and less between quotes', () => {
    assert.equal(fill('flowchart LR\n  A[{{ odd }}] --> B["{{ odd }}"]\n  %% {{ "%% 5%" }}'),
      'flowchart LR\n  A[a #40;b#41; #60;c#62; #35; d#59; e] --> B["a (b) #60;c#62; #35; d#59; e"]\n  %% #37;#37; 5%');
  });
  it('leave the hexagons of Mermaid alone', () => {
    assert.equal(fill('flowchart LR\n  A{{Start}} --> B{{"Total {{ total }}"}}\n  n_{{ 1 + 1 }} --> C{{ }}'), 'flowchart LR\n  A{{Start}} --> B{{"Total €1,234.50"}}\n  n_2 --> C{{ }}');
    assert.equal(run('flowchart LR\n  A{{Start}}').formulaCount, run('flowchart LR').formulaCount);
  });
  it('write a line with a list once for every item', () => {
    assert.equal(fill('flowchart TD\n  T --> {{ costs.Kind }}["{{ costs.Item }}: {{ costs.Price }}"]\n  T --> X'),
      'flowchart TD\n  T --> travel["Train, fast: €34.20"]\n  T --> stay["#34;Hotel#34; (2x): €1,200.00"]\n  T --> X');
    assert.equal(fill('flowchart TD\n  {{ [1, 2] }} --> {{ costs.Item }}{{ [1, 2, 3] }}'), '! The lists on one line of a diagram have different lengths');
    assert.equal(fill('flowchart TD\n  A --> {{ ITEM(costs.Kind, 5) }}\n  B'), '! No item at that position');
  });
  it('write plain numbers where a diagram needs them', () => {
    assert.equal(fill('pie showData title Costs of {{ total }}\n  "{{ costs.Item }} {{ vat }}" : {{ costs.Price }}\n  "Rest" : {{ total / 3 }}'),
      'pie showData title Costs of €1,234.50\n  "Train, fast 21%" : 34.2\n  "#34;Hotel#34; (2x) 21%" : 1200\n  "Rest" : 411.5');
    assert.equal(fill('xychart-beta\n  title "Costs {{ total }}"\n  x-axis {{ costs.Item }}\n  y-axis "Price" 0 --> {{ MAX(costs.Price) }}\n  bar {{ costs.Price }}\n  line {{ [1 / 3, vat, 2 km] }}'),
      'xychart-beta\n  title "Costs €1,234.50"\n  x-axis ["Train, fast", "#34;Hotel#34; (2x)"]\n  y-axis "Price" 0 --> 1200\n  bar [34.2, 1200]\n  line [0.333333333333, 21, 2]');
    assert.equal(fill('radar-beta\n  curve a["Price"]{ {{ costs.Price }} }'), 'radar-beta\n  curve a["Price"]{ 34.2, 1200 }');
    assert.equal(fill('sankey-beta\n\n{{ costs.Kind }},{{ costs.Item }},{{ costs.Price }}'), 'sankey-beta\n\ntravel,"Train, fast",34.2\nstay,"""Hotel"" (2x)",1200');
    assert.equal(fill('---\ntitle: {{ total }}\n---\n%% note\n\n  PIE\n  "a" : {{ total }}'), '---\ntitle: €1,234.50\n---\n%% note\n\n  PIE\n  "a" : 1234.5');
  });
  it('write dates and numbers of a Gantt chart after the colon', () => {
    assert.equal(fill('gantt\n  title Trip of {{ total }}\n  dateFormat YYYY-MM-DD\n  {{ costs.Item }} :{{ costs.Start }}, {{ costs.Days }}d\n  Rest {{ start }} :{{ start + 1 week }}, {{ 30 days / 10 }}d'),
      'gantt\n  title Trip of €1,234.50\n  dateFormat YYYY-MM-DD\n  Train, fast :2027-01-04, 2d\n  #34;Hotel#34; #40;2x#41; :2027-01-06, 3d\n  Rest Mon, Jan 4, 2027 :2027-01-11, 3d');
  });
  it('become a Mermaid block in Markdown, and text for Mermaid in HTML', () => {
    const document = run('flowchart LR\n  A["{{ odd }}"]');
    assert.ok(document.render(markdown).endsWith('```mermaid\nflowchart LR\n  A["a (b) #60;c#62; #35; d#59; e"]\n```\nend'));
    assert.ok(document.render(html).includes('<figure><pre class="mermaid">flowchart LR\n  A[&#34;a (b) #60;c#62; #35; d#59; e&#34;]</pre></figure>'));
  });
  it('explain what is wrong', () => {
    assert.equal(fill('flowchart LR\n  A[{{ total / 0 }}]'), '! Division by zero');
    assert.match(fill('flowchart LR\n  A[{{ nothing }}]'), /^! Unknown name "nothing"/);
    assert.equal(fill('%% only a comment'), '! A diagram needs Mermaid text, such as "flowchart LR"');
    const document = run('flowchart LR\n  A[{{ total / 0 }}]');
    assert.ok(!document.render(markdown).includes('mermaid'));
    assert.match(document.render(markdown, { errors: 'note' }), /1 formula left out because of errors \(line 14 /);
  });
  it('update when a value or a line changes', () => {
    const body = 'flowchart LR\n  A["{{ total }}"] --> B', source = `${VALUES}\n\`\`\`mermaid\n${body}\n\`\`\`\nend`, first = engine.run(source);
    first.calculate();
    for (const next of [source.replace('€1,234.50', '€5'), source.replace('--> B', '--> B[{{ vat }}]'), source.replace('"{{ total }}"', '{{Total}}'), source.replace('  A[', 'x\n  A[')]) {
      const updated = engine.run(next, first);
      assert.deepEqual(updated.toJSON(), engine.run(next).toJSON());
      assert.deepEqual(updated.drawExtension(11), engine.run(next).drawExtension(11));
    }
    assert.match(engine.run(source.replace('€1,234.50', '€5'), first).render(markdown), /A\["€5.00"\] --> B/);
  });

  describe('with a function that draws', () => {
    const wait = () => new Promise(done => setTimeout(done));
    function setup() {
      const asked: string[] = [], finish: (() => void)[] = [];
      const render = (source: string) => new Promise<string>((done, failed) => {
        asked.push(source.split('\n')[1]!.trim());
        finish.push(() => (source.includes('wrong') ? failed(new Error('\n  Parse error on line 2\nmore')) : done(`<svg viewBox="0 0 812.5 90">${source.length}</svg>`)));
      });
      const drawing = createEngine({ locale: 'en-US', extensions: [mermaid({ render })] });
      const draw = (node: string) => drawing.run(`\`\`\`mermaid\nflowchart LR\n  ${node}\n\`\`\``).drawExtension(0);
      return { asked, finish, draw };
    }
    it('gives the text first, and the drawing when it is ready', async () => {
      const { asked, finish, draw } = setup(), first = draw('A');
      assert.ok(first.ok && first.pending && first.html.startsWith('<pre class="mermaid">'));
      assert.equal(draw('A').ok && draw('A').pending, first.pending);
      await wait();
      finish[0]!();
      await first.pending;
      assert.deepEqual([draw('A'), asked], [{ ok: true, html: '<div class="calcdown-mermaid" style="--calcdown-min-width:407px"><svg viewBox="0 0 812.5 90">16</svg></div>', markdown: '```mermaid\nflowchart LR\n  A\n```' }, ['A']]);
    });
    it('shows the error of Mermaid', async () => {
      const { finish, draw } = setup(), first = draw('wrong');
      await wait();
      finish[0]!();
      await (first.ok && first.pending);
      assert.deepEqual(draw('wrong'), { ok: false, error: { code: 'function', message: 'Parse error on line 2' } });
    });
    it('draws one at a time, the newest first, and drops what has waited too long', async () => {
      const { asked, finish, draw } = setup(), results = ['A', 'B', 'C', 'D', 'E', 'F'].map(draw);
      await wait();
      assert.deepEqual(asked, ['A']);
      // B has waited longest and is dropped, so its promise is done.
      await (results[1]!.ok && results[1]!.pending);
      draw('D');
      for (let i = 0; i < 5; i++) {
        finish[i]!();
        await wait();
      }
      assert.deepEqual(asked, ['A', 'D', 'F', 'E', 'C']);
      const again = draw('B');
      assert.ok(again.ok && again.pending);
      await wait();
      assert.deepEqual(asked.at(-1), 'B');
    });
  });
});
