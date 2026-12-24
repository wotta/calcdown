import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createEngine } from '../src/index.ts';
import type { Result } from '../src/index.ts';

interface Cases {
  locale: string;
  formulas: ({ formula: string; result: string } | { formula: string; error: string; message: string })[];
  /** Results per line. An error is written as "! code". */
  documents: { name: string; source: string; shows?: Record<string, string[]>; errors?: Record<string, string>; evaluate?: Record<string, string>;
    /** Lines that the total on a line warns about. */
    skipped?: Record<string, number[]> }[];
}
const all: Cases[] = JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8'));
const short = (result: Result) => (result.ok ? result.text : `! ${result.error.code}`);

for (const cases of all) for (const numbers of ['exact', 'fast'] as const) {
  const { locale } = cases, engine = createEngine({ numbers, locale });
  describe(`${locale}, ${numbers} numbers`, () => {
    for (const test of cases.formulas) {
      it(test.formula, () => {
        const result = engine.evaluate(test.formula);
        if ('result' in test) return assert.equal(short(result), test.result);
        assert.equal(short(result), `! ${test.error}`);
        assert.ok(!result.ok && result.error.message.includes(test.message), JSON.stringify(result));
      });
    }
    for (const test of cases.documents) {
      it(test.name, () => {
        const document = engine.run(test.source);
        const shown = (line: string) => document.formulasOnLine(+line).filter(f => !f.literal || !f.result.ok).map(f => short(f.result));
        for (const line in test.shows) assert.deepEqual(shown(line), test.shows[line], `line ${line}`);
        for (const line in test.errors) assert.deepEqual(shown(line), [`! ${test.errors[line]}`], `line ${line}`);
        for (const line in test.shows) assert.deepEqual(document.formulasOnLine(+line).flatMap(f => f.skipped), test.skipped?.[line] ?? [], `skipped on line ${line}`);
        for (const formula in test.evaluate) assert.equal(short(document.evaluate(formula)), test.evaluate[formula], formula);
      });
    }
  });
}
