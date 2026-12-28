import type { CalcDocument } from '@calcdown/core';

// The amounts of the first example as streams: hotel and train run into the text, and come out as one.
// The width of a stream is its amount, so it moves along when somebody changes a number.
const NAMES = ['hotel', 'train'] as const;
const still = matchMedia('(prefers-reduced-motion: reduce)');

export function createFlow(svg: SVGSVGElement, words: HTMLElement, sheet: HTMLElement) {
  const main = svg.parentElement!, streams = NAMES.map(name => svg.querySelector<SVGPathElement>(`#flow-${name}`)!), out = svg.querySelector<SVGPathElement>('.together')!;
  const labels = NAMES.map(name => svg.querySelector<SVGTextPathElement>(`[href="#flow-${name}"]`)!);
  const seen = NAMES.map(name => svg.querySelector<SVGRectElement>(`#seen-${name} rect`)!);
  let shown = [237, 136.8], goal = shown, frame = 0;
  // How much of the streams is drawn, from 0 to 1.
  let arrived = 0, left = 0;

  // A label only shows where its stream already is.
  function reveal() {
    streams.forEach((stream, i) => {
      stream.style.strokeDashoffset = String(1 - arrived);
      const front = arrived < 1 ? stream.getPointAtLength(stream.getTotalLength() * arrived).x : main.clientWidth;
      seen[i]!.setAttribute('width', String(Math.max(0, front + 20)));
    });
    out.style.strokeDashoffset = String(1 - left);
  }

  function draw() {
    const width = main.clientWidth, origin = main.getBoundingClientRect(), box = sheet.getBoundingClientRect(), text = words.getBoundingClientRect();
    const start = box.left - origin.left, right = box.right - origin.left, top = box.top - origin.top, bottom = box.bottom - origin.top;
    const beside = text.right <= box.left, sum = shown[0]! + shown[1]!;
    const scale = Math.min(beside ? .24 : .17, (beside ? 108 : 74) / (sum || 1));
    const [hotel, train] = shown.map(amount => Math.max(2, amount * scale)) as [number, number], total = hotel + train, gap = beside ? 16 : 8;
    let ys: number[], xs: number[];
    if (beside) {
      // From the left, under the words, and up into the sheet.
      const y = Math.max(text.bottom - origin.top, bottom) + 44, x = start + 84;
      ys = [y + hotel / 2, y + hotel + gap + train / 2];
      xs = [x + hotel / 2, x + hotel + train / 2];
      streams.forEach((stream, i) => stream.setAttribute('d', `M-20 ${ys[i]! + 6} C${width * .12} ${ys[i]! - 16} ${width * .2} ${ys[i]! + 40} ${width * .32} ${ys[i]! + 34} C${x - 70} ${ys[i]! + 26} ${xs[i]} ${bottom + 110} ${xs[i]} ${bottom - 20}`));
      out.setAttribute('d', `M${right - 90} ${top + 150} C${right + 70} ${top + 150} ${right - 10} ${top + 12} ${width + 30} ${top + 4}`);
    } else {
      // From the left, between the words and the sheet, and down into it.
      const y = text.bottom - origin.top + 22, x = start + (right - start) * .62;
      ys = [y + hotel / 2, y + hotel + gap + train / 2];
      xs = [x + train + hotel / 2, x + train / 2];
      streams.forEach((stream, i) => stream.setAttribute('d', `M-20 ${ys[i]! + 22} C${width * .16} ${ys[i]! + 26} ${width * .22} ${ys[i]! - 4} ${width * .4} ${ys[i]} C${width * .54} ${ys[i]! + 4} ${xs[i]} ${top - 46} ${xs[i]} ${top + 20}`));
      const down = bottom + 28 + total / 2;
      out.setAttribute('d', `M${start + 40 + total / 2} ${bottom - 20} C${start + 40 + total / 2} ${down + 8} ${width * .42} ${down + 14} ${width * .6} ${down + 4} S${width * .9} ${down - 22} ${width + 30} ${down - 8}`);
    }
    [hotel, train].forEach((size, i) => {
      streams[i]!.style.strokeWidth = `${size}px`;
      labels[i]!.parentElement!.style.opacity = size < 17 ? '0' : '1';
      // The length of a path counts as 1 (see the styles), so the start of the label is a part of that.
      labels[i]!.setAttribute('startOffset', String((text.left - origin.left + 20) / streams[i]!.getTotalLength()));
    });
    out.style.strokeWidth = `${total}px`;
    reveal();
  }

  function moveTo(amounts: number[]) {
    cancelAnimationFrame(frame);
    const from = shown, start = performance.now();
    goal = amounts;
    const step = (now: number) => {
      const part = still.matches ? 1 : Math.min(1, Math.max(0, now - start) / 380), eased = 1 - (1 - part) ** 3;
      shown = goal.map((amount, i) => from[i]! + (amount - from[i]!) * eased);
      draw();
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  const size = new ResizeObserver(draw);
  for (const element of [main, words, sheet]) size.observe(element);
  draw();

  // The streams come in once, and the total goes out when they have reached the sheet.
  const ease = (part: number) => { const p = Math.min(1, Math.max(0, part)); return p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; };
  const opened = performance.now();
  const enter = (now: number) => {
    const passed = still.matches ? Infinity : now - opened;
    arrived = ease(passed / 1000);
    left = ease((passed - 650) / 900);
    reveal();
    if (left < 1) requestAnimationFrame(enter);
  };
  requestAnimationFrame(enter);

  return (calculated: CalcDocument) => {
    const { formulas } = calculated.toJSON();
    // While somebody is typing an amount can be missing for a moment. Then the stream stays as it was.
    const amounts = NAMES.map((name, i) => {
      const result = formulas.find(formula => formula.name === name)?.result;
      if (!result?.ok || typeof result.value !== 'object' || !('value' in result.value)) return goal[i]!;
      const amount = Number(result.value.value);
      if (!(amount >= 0 && amount < Infinity)) return goal[i]!;
      labels[i]!.textContent = `${name} ${result.text}`;
      return amount;
    });
    if (amounts.some((amount, i) => amount !== goal[i])) moveTo(amounts);
  };
}
