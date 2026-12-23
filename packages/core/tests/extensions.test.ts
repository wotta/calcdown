import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chart } from '../src/extensions/chart.ts';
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
