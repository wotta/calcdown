import { createEngine } from '../src/index.ts';

const stress = (n: number) => ['v0 = 1', ...Array.from({ length: n - 1 }, (_, i) => `v${i + 1} = (v${i} + ${i + 1} * 2) / 1.5 - v${(i + 1) >> 1} / 3`)].join('\n');
const invoice = (n: number) => [...Array.from({ length: n - 1 }, (_, i) => `€${i % 90}.${10 + (i % 89)} * ${1 + (i % 7)} + 21%`), 'sum'].join('\n');

for (const [name, make] of Object.entries({ stress, invoice })) {
  for (const n of [1000, 10000]) {
    for (const numbers of ['exact', 'fast'] as const) {
      const engine = createEngine({ numbers }), source = make(n), times: number[] = [];
      for (let i = 0; i < 25; i++) {
        const start = performance.now();
        engine.run(source);
        times.push(performance.now() - start);
      }
      const [first] = times;
      times.sort((a, b) => a - b);
      console.log(`${name.padEnd(8)} ${String(n).padStart(6)} formulas  ${numbers.padEnd(5)}  first ${first!.toFixed(1).padStart(6)} ms  median ${times[12]!.toFixed(1).padStart(6)} ms`);
    }
  }
}
