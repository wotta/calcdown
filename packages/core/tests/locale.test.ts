import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createEngine } from '../src/index.ts';

it('takes the locale from the browser unless one is given', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
  t.after(() => Object.defineProperty(globalThis, 'navigator', original));
  const browser = (language: string | undefined) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language } });

  browser('nl-NL');
  const result = createEngine().evaluate('€12,50 * 2');
  assert.equal(result.ok && result.text, '€ 25,00');
  assert.equal(createEngine({ locale: 'en-US' }).run('1').locale, 'en-US');
  browser('en-US@posix');
  assert.equal(createEngine().locale, 'en-US');
  assert.throws(() => createEngine({ locale: 'not a locale' }), RangeError);
});
it('keeps result values the same in every locale', () => {
  const value = (locale: string, formula: string) => {
    const result = createEngine({ locale }).evaluate(formula);
    return result.ok && result.value;
  };
  assert.deepEqual(value('nl-NL', '€1.200,50 * 2'), { type: 'money', value: '2401.00', currency: 'EUR' });
  assert.deepEqual(value('nl-NL', '€1.200,50 * 2'), value('en-US', '€1,200.50 * 2'));
});
