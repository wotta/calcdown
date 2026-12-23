// Run with: node test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('index.html', import.meta.url), 'utf8');
const Calc = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + ';return Calc')();
const cases = [
  ['0.1 + 0.2', '0.3'], ['1000.1 - 1000', '0.1'], ['0.1 + 0.2 = 0.3', 'true'], ['2 + 3 * 4', '14'], ['-2^2', '-4'], ['2^3^2', '512'], ['2^-1', '0.5'], ['10 - 3 - 2', '5'],
  ['€12.50 * 3', '€37.50'], ['€1.005 * 1', '€1.01'], ['€5 - €8', '-€3.00'], ['200 + 10%', '220'], ['€250 + 21%', '€302.50'], ['20% of 50', '10'], ['12 / 48 to %', '25%'], ['5% + 5%', '10%'],
  ['80 EUR/h * 90 min', '€120.00'], ['100 km / 2 h', '50 km/h'], ['5 km to mi', '3.106856 mi'], ['3 m * 2 m', '6 m²'], ['10 m^2 / 2 m', '5 m'], ['90 km/h to m/s', '25 m/s'], ['1 day + 12 h', '1.5 days'],
  ['50 EUR/month * 1 year', '€600.00'], ['10 USD * 0.92 EUR/USD', '€9.20'], ['SQRT(9 m^2)', '3 m'],
  ['2027-01-31 + 1 month', 'Sun 2027-02-28'], ['2024-02-29 + 1 year', 'Fri 2025-02-28'], ['2026-12-25 - 2026-12-23', '2 days'], ['2027-01-01 + 36 h', 'Sat 2027-01-02 12:00'], ['WORKDAYS(2026-12-21, 2027-01-03)', '10'],
  ['SUM([1, 2, 3])', '6'], ['[1, 2] * 2', '[2, 4]'], ['MEDIAN(3, 1, 2, 10)', '2.5'], ['ROUND(2.345, 2)', '2.35'], ['ROUND(12.4%)', '12%'], ['MOD(10, 3)', '1'], ['"a" & 1 + 1', 'a2'], ['IF(1 < 2 and not false, "y", 1/0)', 'y'],
  ['20% off €50', '€40.00'], ['21% on €100', '€121.00'], ['20% off 50 + 10', '50'], ['12 as % of 48', '25%'], ['25 as a % of 50 + 50', '25%'], ['€30 as % of €120', '25%'], ['0.5 as %', '50%'], ['5 km as mi', '3.106856 mi'],
  ['CHANGE(€50, €60)', '20%'], ['CHANGE(80, 60)', '-25%'], ['10k + 1', '10,001'], ['€1.5k', '€1,500.00'], ['2 million', '2,000,000'], ['2 h 30 min', '2.5 h'], ['5 ft 6 inch', '5.5 ft'], ['90 km / 1 h 30 min', '60 km/h'], ['ROUND(pi, 2)', '3.14'],
  ['20 off 50', /percentage before/], ['€5 as % of 3 km', /convert/], ['CHANGE(0, 5)', /zero/], ['2 min 3 h', /Unexpected/],
  ['1 / 0', /zero/], ['1 km + 1 h', /combine/], ['€1 + $1', /combine/], ['constructor', /Unknown name/], ['constructor(1)', /Unknown function/], ['1 +', /not finished/], ['2026-02-30', /valid date/], ['9^9^9', /finite/], ['ROUND()', /Expected/], ['12,50', /point/],
];
for (const [formula, want] of cases) {
  const got = Calc.evaluate(formula);
  if (want instanceof RegExp) assert.match(got, /^⚠/, formula), assert.match(got, want, formula); else assert.equal(got, want, formula);
}
const table = '[c]\n| Unit price | N | Sum |\n|---|---|---|\n| €2.50 | 2 | =A2*B2 |\n| €1,000 | | =A3*B3 |\n| n/a | 3 | =SUM(C2:C3) |\n';
const inDoc = (f, doc) => Calc.evaluate(f, doc);
assert.equal(inDoc('c.C4', table), '€5.00');
assert.equal(inDoc('SUM(c.unit_price)', table), '€1,002.50');
assert.equal(inDoc('SUM(c.A2:B3)', table).startsWith('⚠'), true);
assert.equal(inDoc('a', 'a = b * 2\nb = 4'), '8');
assert.match(inDoc('a', 'a = b\nb = a'), /Depends on a/);
const at = (doc, i) => Calc.run(doc).html(i);
assert.match(at('a = b\nb = a', 0), /Circular/);
assert.match(at('a = b\nb = a', 1), /Circular/);
assert.match(at('a = 1\na = 2', 1), /already defined on line 1/);
assert.match(at('| a | b |\n|---|---|\n| 12,50 | x |', 2), /Decimals use a point/);
assert.match(at('| a |\n|---|\n| 2026-02-30 |', 2), /not a valid date/);
assert.equal(at('people = 4', 0).includes('results'), false);
assert.match(at('n = 2\ntext {{ n }} and {{ n + 1 }}', 1), /result">2<.*result">3</);
assert.equal(at('```\nx = 1 + 1\n```', 1), 'x = 1 + 1');
assert.equal(at('t = SUM(x, 2 km) & "a"', 0).replace(/<span class="results.*/, '').replace(/<span class="(\w+)">([^<]*)<\/span>/g, '$1:$2'), 'var:t = fn:SUM(var:x, num:2 num:km) &#38; text:&#34;a&#34;');
assert.equal(inDoc('on * off + k + pi', 'on = 2\noff = 3\nk = 4\npi = 1'), '11');
const shows = (doc, i = 0) => /class="results">.*?>([^<]*)</.exec(at(doc, i))?.[1];
for (const [line, want] of [['20% of 50', '10'], ['x = 20% of 50', '10'], ['{{ 20% of 50 }}', '10'], ['50 as % of 80', '62.5%'], ['{{ 5 km to mi }}', '3.106856 mi'], ['- 20% of 50', '10'], ['1. 2 + 3', '5'], ['20% of 50 =', '10'], ['1 / 0', '⚠ Division by zero'],
  ['2 h 30 min', undefined], ['20%', undefined], ['- 5', undefined], ['---', undefined], ['day', undefined], ['today', undefined], ['Call mom', undefined], ['yes or no', undefined], ['3 apples and 2 pears', undefined], ['', undefined]]) assert.equal(shows(line), want, line);
assert.equal(shows('price * 2\nprice = 4'), '8');
assert.equal(shows('price\nprice = 4'), '4');
const notes = 'Rent: €1200\n- Energy: €150\ntext\nsum\navg\nextra = €50\n\nsum\n\n# Next\nsum\nprev + 1 EUR\n10% off prev';
assert.deepEqual([3, 4, 7, 10, 11, 12].map(i => shows(notes, i)), ['€1,350.00', '€675.00', '€1,400.00', '⚠ No values above this line for sum', '⚠ Depends on line 11, which has an error', '⚠ Depends on line 12, which has an error']);
assert.equal(shows('€100\n21%\nsum', 2), '€121.00');
assert.equal(shows('5\n\nprev * 2\nprev * 2', 3), '20');
assert.equal(shows('5\n7\n\nTogether {{ sum }}', 3), '12');
assert.equal(shows('5\nx = sum + 1\nsum', 2), '5');
assert.equal(shows('sum = 3\n9\nsum * 2', 2), '6');
assert.equal(shows('Rent: €1,200\n- €1,000,000\n5 EUR\nsum', 3), '€1,001,205.00');
assert.match(shows('€12,50'), /Decimals use a point/);
assert.match(shows('€12,50\n€1\nsum', 2), /Depends on line 1/);
assert.equal(shows('1,5 is a number in Dutch'), undefined);
assert.match(shows('prev'), /No result above/);
assert.match(shows('€5\n3 km\nsum', 2), /combine/);
assert.match(shows('1\nx = 1/0\nsum', 2), /Depends on x/);
assert.equal(shows('| a |\n|---|\n| 20% of 50 |', 2), undefined);
const chain = Array.from({ length: 20000 }, (_, i) => i === 19999 ? `v${i} = 1` : `v${i} = v${i + 1} + 1`).join('\n');
assert.equal(inDoc('v0', chain), '20,000');
const evil = '<img src=x onerror=alert(1)> {{ "<script>" }} `<b>`';
assert.ok(!/<(?!\/?span)/.test(at(evil, 0)) && !/<(?!\/?span)/.test(at('x = <img', 0)));
console.log('All checks passed');
