import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEngine } from '../src/index.ts';
import { csv } from '../src/outputs/csv.ts';
import { html } from '../src/outputs/html.ts';
import { xlsx } from '../src/outputs/xlsx.ts';

const engine = createEngine({ locale: 'en-US' }), dutch = createEngine({ locale: 'nl-NL' });
const TABLE = '[costs]\n| Item | Price | N | Total |\n|:--|--:|---|---|\n| Tea, green | €1,200.50 | 2 | =B2 * C2 |\n| =1+1 | €3 | 10% | =B3 / 0 |\n| @cmd "x" | 2027-04-16 | 3 km | {{ 1 + 1 }} pcs |\n| -5 | -5 | true | |';

describe('HTML', () => {
  const render = (source: string, options = {}) => engine.run(source).render(html, options);
  it('renders the structure', () => {
    assert.equal(render('# A *b*\n\nx = 2 * 3\nTotal: x + 1\n\nHi **{{ x }}** and `{{ x }}`\nline 2\n\n> 1 + 1\n\n---'),
      '<h1>A <em>b</em></h1>\n<table class="calcdown-calculation"><tbody><tr><th scope="row">x</th><td><span class="calcdown-result">6</span></td></tr><tr><th scope="row">Total</th><td><span class="calcdown-result">7</span></td></tr></tbody></table>\n<p>Hi <strong><span class="calcdown-result">6</span></strong> and <code>{{ x }}</code><br>line 2</p>\n<blockquote>1 + 1 = <span class="calcdown-result">2</span></blockquote>\n<hr>');
  });
  it('nests lists', () => {
    assert.equal(render('- a\n  - b\n  - c\n- [x] d\n\n3. e\n4. f'), '<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>☑ d</li></ul>\n<ol start="3"><li>e</li><li>f</li></ol>');
  });
  it('aligns table cells', () => {
    const out = render(TABLE);
    assert.ok(out.includes('<caption>costs</caption>') && out.includes('<td style="text-align:left">Tea, green</td><td style="text-align:right">€1,200.50</td>') && out.includes('<span class="calcdown-result">€2,401.00</span>'));
  });
  it('never lets a document add HTML', () => {
    const out = render('# <img src=x onerror=a>\n\n<script>a</script> [a](javascript:alert(1)) [b](https://x.y/"onclick="z) {{ "<i>" & "&" }} **<u>** \u00000\u0000\n\n```\n<b>\n```\n\n| <s> |\n|---|\n| <s> |', { page: true, title: '<x>' });
    assert.ok(!/<(img|script|i|u|b|s|x)[\s>]/.test(out), out);
    assert.ok(!/href="javascript|"onclick/.test(out));
  });
  it('handles errors like Markdown does', () => {
    const source = 'x = 1 / 0\n1 + 1\n\nCosts {{ x }}\n\n- 1 / 0\n- ok\n\nRent: €12,50';
    assert.equal(render(source), '<table class="calcdown-calculation"><tbody><tr><th scope="row">1 + 1</th><td><span class="calcdown-result">2</span></td></tr></tbody></table>\n<p>Costs …</p>\n<ul><li>ok</li></ul>\n<table class="calcdown-calculation"><tbody><tr><th scope="row">Rent</th><td>€12,50</td></tr></tbody></table>');
    assert.match(render(source, { errors: 'note' }), /3 formulas left out because of errors \(lines 1, 4, 6 of the original\)/);
    assert.match(render(source, { errors: 'show' }), /⚠ Division by zero/);
  });
  it('makes a complete page', () => {
    const out = dutch.run('# Reis & zo\n\n1 + 1').render(html, { page: true });
    assert.ok(out.startsWith('<!DOCTYPE html>\n<html lang="nl-NL">') && out.includes('<title>Reis &#38; zo</title>') && out.includes('@media print'));
  });
});

describe('CSV', () => {
  it('writes values to calculate with', () => {
    assert.equal(engine.run(TABLE).render(csv), 'Item,Price,N,Total\r\n"Tea, green",1200.50,2,2401.00\r\n2,3.00,10%,\r\n"\'@cmd ""x""",2027-04-16,3,2 pcs\r\n-5,-5,true,\r\n');
  });
  it('uses the notation of the locale', () => {
    assert.equal(dutch.run('| a | b |\n|---|---|\n| €1.200,50 | x;y |').render(csv), 'a;b\r\n1200,50;"x;y"\r\n');
    assert.equal(dutch.run('| a |\n|---|\n| €1.200,50 |').render(csv, { numbers: 'text', bom: true }), '\ufeffa\r\n€ 1.200,50\r\n');
  });
  it('picks a table by name', () => {
    assert.equal(engine.run(`${TABLE}\n\n[b]\n| z |\n|---|\n| 1 |`).render(csv, { table: 'B' }), 'z\r\n1\r\n');
    assert.throws(() => engine.run('text').render(csv), /no table/);
    assert.throws(() => engine.run(TABLE).render(csv, { table: 'x' }), /called "x"/);
  });
});

describe('Excel', () => {
  // The files are stored without compression, so their content can be read as text.
  const content = (source: string, from = engine) => new TextDecoder().decode(from.run(source).render(xlsx));
  it('keeps simple formulas and writes other results as values', () => {
    const out = content(`people = 4\nprice = €12.50\ntotal = price * people\nplus = price + 21%\nsquare = people ^ 2\ntime = 90 min\n\n${TABLE}\n\n[k]\n| Item | Total |\n|---|---|\n| Tea, green | €2 |\n| Tea | €3 |\n\nall = SUM(k.Total) + total\nif = SUMIF(k.Item, "Tea, green", k.Total)`);
    assert.ok(out.includes('<f>B3*B2</f><v>50</v>'), 'variables');
    assert.ok(out.includes('<f>B2*C2</f><v>2401</v>'), 'cells');
    assert.ok(out.includes('<f>B3*(1+21%)</f><v>15.125</v>'), 'percentages');
    assert.ok(out.includes('<v>16</v>') && !/<f>[^<]*\^/.test(out), 'powers are values');
    assert.ok(out.includes('formatCode="General &#34;min&#34;"'), 'units are formats');
    assert.ok(out.includes("<f>SUMIF('k'!A2:A3,&#34;Tea, green&#34;,'k'!B2:B3)</f>") && out.includes("<f>SUM('k'!B2:B3)+B4</f><v>55</v>"), 'other sheets');
    assert.ok(!out.includes('<f>B3/0</f>'), 'errors are left out');
  });
  it('shows no loose decimal point', () => {
    const out = content('a = 45 min\nb = 2.5 h\nc = 10%\nd = 12.5%');
    assert.deepEqual([...out.matchAll(/formatCode="([^"]*)"/g)].map(m => m[1]), ['General', 'General &#34;min&#34;', 'General &#34;h&#34;', '0%', '0.00%']);
  });
  it('names a calculation after the line of text above it', () => {
    const names = (source: string) => [...content(source).matchAll(/r="A(\d+)" t="inlineStr"><is><t[^>]*>([^<]*)/g)].map(m => `${m[1]} ${m[2]}`);
    assert.deepEqual(names('Rent: €5\n\nNew laptop\n€1,100\n15% off prev\n\n**Desk**:\n€200'), ['2 Rent', '3 New laptop', '5 Desk']);
    assert.deepEqual(names('Text\n\n€1\n\nThis is a sentence.\n€2\n\nTitle\nRent: €3\n\nTitle\nx = 4'), ['4 Rent', '5 x']);
  });
  const formulas = (source: string) => [...content(source).matchAll(/<f>([^<]*)<\/f>/g)].map(m => m[1]);
  it('keeps sum, avg and prev', () => {
    assert.deepEqual(formulas('5\n6\nsum\navg\nprev * 2'), ['SUM(B2:B3)', 'AVERAGE(B2:B3)', 'B5*2']);
    assert.deepEqual(formulas('1\n2\nsum\n4\nsum\n\n# New\n8\nsum + 1'), ['SUM(B2:B3)', 'SUM(B2:B3,B5)', 'SUM(B7)+1']);
  });
  it('writes conditions and LOOKUP as values', () => {
    const table = '[k]\n| Item | Total |\n|---|---|\n| Tea | €2 |\n| Milk | €3 |\n\n';
    assert.deepEqual(formulas(`${table}a = SUMIF(k.Total, ">€2", k.Total)\nb = LOOKUP("tea", k.Item, k.Total)`), []);
    assert.deepEqual(formulas(`${table}a = SUMIF(k.Item, "tea", k.Total)`), ["SUMIF('k'!A2:A3,&#34;tea&#34;,'k'!B2:B3)"]);
  });
  it('keeps percentages', () => {
    assert.deepEqual(formulas('a = 200\nb = 10%\na - b\n15% off a\n5% on a\n20% of a\na + b + 5\n(a + 1) * 2\na - (a - 1)\na / (a * 2)'),
      ['B2*(1-B3)', 'B2*(1-15%)', 'B2*(1+5%)', '20%*B2', 'B2*(1+B3)+5', '(B2+1)*2', 'B2-(B2-1)', 'B2/(B2*2)']);
  });
  it('converts units', () => {
    assert.deepEqual(formulas('- 2 h 30 min\n- 45 min\n- 1 h\n\ntime = sum\ntime * 85 EUR/h\ntime in min\ntime + 15 min\nd = 90 km\nd / time\n30 min * 85 EUR/h'),
      ['SUM(B2,B3/60,B4)', 'B5*85', 'B5*60', 'B5+15/60', 'B9/B5', '30*85/60']);
  });
  it('converts to rates and percentages', () => {
    assert.deepEqual(formulas('d = 90 km\nt = 45 min\nd / t to km/h\nd / t to mi/h\nt to %\n€20 / €80 to %\n€20 as % of €80\n€20 as a % of €80'),
      ['B2/B3*60', 'B2/B3*37.28227153424004', '20/80', '20/80', '20/80']);
    assert.deepEqual(formulas('€40/week * 1 year\n2 nights * €90/night\n1 year to days'), ['40*1*52.142857142857146', '2*90', '1*365']);
  });
  it('keeps the total of the lines below, and words after amounts', () => {
    assert.deepEqual(formulas('income =\njob = 1100 +\nside job = 300\n\nincome * 12'), ['SUM(B3:B4)', 'B2*12']);
    assert.deepEqual(formulas('a = €500 + 21% vat\na - €5 coupon\n3 beds at €95\n850 km / 95 km/h'), ['500*(1+21%)', 'B2-5', '3*95', '850/95']);
  });
  it('subtracts lines in a total, and converts amounts per period', () => {
    assert.deepEqual(formulas('left =\njob = 1100 +\nside job = 300 -\nrent = 850 -\nphone = 30'), ['SUM(B3:B4)-B5-B6']);
    assert.deepEqual(formulas('left per month =\njob = €1100 -\ncar tax = €43/quarter'), ['B3-B4/3']);
  });
  it('reads on and off like the document does', () => {
    assert.deepEqual(formulas('on = 200\noff = 10% off on\n10% on off\non * off'), ['B2*(1-10%)', 'B3*(1+10%)', 'B2*B3']);
  });
  it('leaves out words for what is counted', () => {
    assert.deepEqual(formulas('€90 * 2 nights\nprev / 4 people'), ['90*2', 'B2/4']);
    assert.deepEqual(formulas('€90/night * 2 nights\n3 days * €12\nstay = 2 nights\n€90 * stay\n€90 * 2 beds'), ['90*2', '3*12', '90*B4', '90*2']);
    const custom = createEngine({ locale: 'en-US', units: { 'box, boxes': null } });
    assert.ok(!content('a = 6 boxes\na / 2 boxes', custom).includes('<f>'), 'own units are not words');
  });
  it('writes what Excel would calculate differently as values', () => {
    assert.deepEqual(formulas('a = 3\na ^ 2\na > 2\nd = 2027-04-16\nd + 3 days\nROUND(a / 2, 0)\nx = "a" & "b"\nIF(a > 2, 1, 2)\nrate = 85 EUR/h'), []);
  });
  it('writes dates and texts', () => {
    const out = content('d = 2027-04-16\nt = "a <b> & " & "c"\nl = [1, 2]\nn = -5 * 1');
    assert.ok(out.includes('<v>46493</v>') && out.includes('a &#60;b&#62; &#38; c') && out.includes('[&#34;1&#34;,&#34;2&#34;]'));
  });
  it('makes unique sheet names', () => {
    const out = content('x = 1\n\n[Calculations]\n| a |\n|---|\n| 1 |\n\n| b |\n|---|\n| 2 |');
    assert.ok(out.includes('name="Calculations"') && out.includes('name="Calculations_2"') && out.includes('name="T2"'));
  });
});
