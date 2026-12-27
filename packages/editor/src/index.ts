import { createEngine } from '@calcdown/core';
import type { CalcDocument, Engine, Token } from '@calcdown/core';
import { replaceText } from './text.ts';

export interface EditorChange {
  value: string;
  document: CalcDocument;
  /** Milliseconds until the change was visible, and the total including calculations outside the screen. */
  timing: { visible: number; total: number };
}
export interface EditorOptions {
  engine?: Engine;
  value?: string;
  /** Name for screen readers. */
  label?: string;
  /** Called once at the start and after every change, when everything is calculated. */
  onChange?: (change: EditorChange) => void;
}
export interface Editor {
  value: string;
  /** Assign another engine to change settings, such as the locale or exchange rates. */
  engine: Engine;
  readonly document: CalcDocument;
  readonly textarea: HTMLTextAreaElement;
  /** Puts // before the selected lines, or takes it away. Also on Ctrl+/ and Cmd+/. */
  toggleComment(): void;
  /** Scrolls until the cursor is on the screen. Only needed after changing the text or size from code. */
  reveal(): void;
  destroy(): void;
}

const FIRST_SLICE = 2, SLICE = 8;

const escape = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const span = (name: string, content: string) => `<span class="calcdown-${name}">${content}</span>`;

function lineHtml(document: CalcDocument, line: number): string {
  const text = document.lines[line]!, comment = document.commentStart(line);
  if (comment === 0) return span('comment', escape(text));
  let html = '', at = 0;
  for (const { start, end, kind } of document.tokens(line)) {
    html += escape(text.slice(at, start)) + (kind === 'operator' ? escape(text.slice(start, end)) : span(kind satisfies Token['kind'], escape(text.slice(start, end))));
    at = end;
  }
  const commentAt = comment ?? text.length;
  html += escape(text.slice(at, commentAt)) + (commentAt < text.length ? span('comment', escape(text.slice(commentAt))) : '');
  if (/^#{1,6}\s/.test(text)) html = span('heading', html);

  const results = document.formulasOnLine(line).map(({ kind, literal, source, result, skipped }) => {
    if (!result.ok) return span('error', escape(`⚠ ${result.error.message}`));
    const warning = skipped.length ? span('warning', escape(`⚠ ${skipped.length > 1 ? 'Lines' : 'Line'} ${skipped.map(n => n + 1).join(', ')} not counted`)) : '';
    return (literal || kind === 'block' || result.text === source ? '' : span('result', escape(result.text))) + warning;
  }).join('');
  return html + (results && span('results', results));
}

/** The largest size that lets all of these fit in the room, when only the ones above it are made smaller. */
function shareRoom(sizes: readonly number[], room: number): number {
  let left = room;
  const sorted = [...sizes].sort((a, b) => a - b);
  for (const [i, size] of sorted.entries()) {
    const share = left / (sorted.length - i);
    if (size > share) return share;
    left -= size;
  }
  return Infinity;
}

const PLAIN = /^[ -\u024f\u2010-\u2026\u20ac\u2190-\u2193]*$/;

/** Finds out how many rows on screen a line takes, exactly as the browser wraps it, without a layout of all lines. */
function createLineHeights(mirror: HTMLElement, textarea: HTMLTextAreaElement) {
  const page = mirror.ownerDocument, ruler = page.createElement('div'), sample = page.createElement('span'), context = page.createElement('canvas').getContext('2d');
  ruler.className = 'calcdown-mirror calcdown-ruler';
  ruler.setAttribute('aria-hidden', 'true');
  sample.textContent = 'Mm0';
  const known = new Map<string, number>();
  let room = 0, em = 0, hasSpacing = false;
  const heights = {
    sample, line: 0, paddingTop: 0, paddingBottom: 0, paddingRight: 0,
    /** On a narrow screen, results are at the right edge instead of directly after the text. */
    isNarrow: false,
    attach(root: HTMLElement): void {
      root.append(ruler);
      ruler.append(sample);
    },
    reset(): void {
      const style = getComputedStyle(textarea), px = (value: string) => parseFloat(value) || 0, row = page.createElement('div');
      known.clear();
      ruler.append(row);
      heights.line = row.getBoundingClientRect().height;
      row.remove();
      heights.paddingTop = px(style.paddingTop);
      heights.paddingBottom = px(style.paddingBottom);
      left = px(style.paddingLeft);
      heights.paddingRight = px(style.paddingRight);
      heights.isNarrow = style.getPropertyValue('--calcdown-is-narrow').trim() === '1';
      room = textarea.clientWidth - left - heights.paddingRight;
      em = px(style.fontSize);
      hasSpacing = px(style.letterSpacing) !== 0 || px(style.wordSpacing) !== 0;
      if (context) context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    },
    /** About where the text of a line ends. */
    textEnd: (text: string) => left + Math.min(room, widthOf(text)),
    rowsOf(lines: readonly string[]): number[] {
      const rows = lines.map(line => (fits(line) ? 1 : known.get(line) ?? 0)), unknown = [...new Set(lines.filter((_, i) => !rows[i]))];
      if (!unknown.length) return rows;
      const made = unknown.map(line => {
        const row = page.createElement('div');
        row.textContent = line;
        return row;
      });
      ruler.append(...made);
      if (known.size > 50_000) known.clear();
      made.forEach((row, i) => known.set(unknown[i]!, Math.max(1, Math.round(row.getBoundingClientRect().height / heights.line)) || 1));
      for (const row of made) row.remove();
      return rows.map((n, i) => n || known.get(lines[i]!)!);
    },
  };
  let left = 0;
  // Digits all get the width of a 0, as they do in the text.
  const widthOf = (text: string) => context?.measureText(text.replace(/\d/g, '0')).width ?? Infinity;
  /** Only true when it certainly fits on one row. Nearly all lines do, and for these no layout is needed. */
  function fits(line: string): boolean {
    if (hasSpacing || !PLAIN.test(line)) return false;
    return line.length * em < room || widthOf(line) * 1.1 < room;
  }
  return heights;
}

/** A textarea with a second layer behind it that draws the text, highlighting and results. */
export function createEditor(parent: HTMLElement, options: EditorOptions = {}): Editor {
  const { onChange } = options, page = parent.ownerDocument;
  const root = page.createElement('div'), mirror = page.createElement('div'), textarea = page.createElement('textarea'), drawings = page.createElement('div');
  let engine = options.engine ?? createEngine();
  root.className = 'calcdown-editor';
  mirror.className = 'calcdown-mirror';
  drawings.className = 'calcdown-drawings';
  textarea.className = 'calcdown-input';
  textarea.spellcheck = false;
  textarea.setAttribute('aria-label', options.label ?? 'Text with calculations');
  textarea.value = options.value ?? '';
  root.append(mirror, textarea, drawings);
  parent.append(root);

  let current: CalcDocument | undefined, lines: readonly string[] = [];
  const drawn = new WeakMap<Element, string>();

  // Only the lines on screen and some around them exist in the mirror. So where a line is has to be known without it.
  const height = createLineHeights(mirror, textarea);
  height.attach(root);
  height.reset();
  let tops = new Float64Array(1), first = 0, last = 0;
  const topOf = (line: number) => height.paddingTop + tops[line]! * height.line;
  /** The last line that starts at or above this position. */
  function lineAt(y: number): number {
    let low = 0, high = lines.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (topOf(middle) <= y) low = middle;
      else high = middle - 1;
    }
    return low;
  }
  function place(rows: number[]): void {
    if (tops.length !== rows.length + 1) tops = new Float64Array(rows.length + 1);
    for (let i = 0; i < rows.length; i++) tops[i + 1] = tops[i]! + rows[i]!;
    textarea.style.height = `${topOf(rows.length) + height.paddingBottom}px`;
  }

  /** Makes the lines around the screen and removes the others. Returns whether anything can have changed. */
  function decorate(onlyMoved = false): boolean {
    // After removing lines near the end, the browser only scrolls back once the mirror is shorter too.
    const size = root.clientHeight, top = Math.min(root.scrollTop, Math.max(0, topOf(lines.length) + height.paddingBottom - size));
    const from = lineAt(top), to = lineAt(top + size) + 1;
    if (onlyMoved && from >= first && to <= last) return false;
    const start = lineAt(top - size / 2), end = Math.min(lines.length, lineAt(top + size * 1.5) + 1), old = [...mirror.children];
    const rows = Array.from({ length: end - start }, (_, i) => {
      const line = start + i, known = line >= first && line < last ? old[line - first] : undefined, row = known ?? page.createElement('div');
      if (known && onlyMoved) return row;
      const html = lineHtml(current!, line);
      if (drawn.get(row) !== html) {
        row.innerHTML = html;
        drawn.set(row, html);
      }
      return row;
    });
    const kept = new Set<Element>(rows);
    for (const row of old) if (!kept.has(row)) row.remove();
    // Lines that stay are not moved, so only new ones cost something.
    rows.forEach((row, i) => { if (mirror.children[i] !== row) mirror.insertBefore(row, mirror.children[i] ?? null); });
    mirror.style.paddingTop = `${topOf(start)}px`;
    first = start;
    last = end;
    if (height.isNarrow) placeResults();
    else for (const results of mirror.querySelectorAll('.calcdown-placed')) results.classList.remove('calcdown-placed');
    return true;
  }

  /**
   * On a narrow screen, results can be wider than the space that is always free. They then go where the text of their line
   * leaves room: the last ones on its last row, the others on the rows above. All sizes are read before anything moves.
   */
  function placeResults(): void {
    const GAP = 6, all = [...mirror.querySelectorAll<HTMLElement>('.calcdown-results')], range = page.createRange(), width = mirror.clientWidth;
    for (const results of all) results.classList.remove('calcdown-placed');
    const wide = all.filter(results => results.offsetWidth + GAP > height.paddingRight).map(results => {
      const row = results.parentElement!, box = row.getBoundingClientRect(), left = mirror.getBoundingClientRect().left;
      const ends = new Array<number>(Math.max(1, Math.round(box.height / height.line))).fill(0);
      range.setStart(row, 0);
      range.setEndBefore(results);
      for (const { top, bottom, right } of range.getClientRects()) {
        const i = Math.min(ends.length - 1, Math.max(0, Math.floor(((top + bottom) / 2 - box.top) / height.line)));
        ends[i] = Math.max(ends[i]!, right - left);
      }
      const items = [...results.children] as HTMLElement[];
      return { results, rooms: ends.map(end => width - end - GAP * 2), items: items.map(item => ({ item, size: item.getBoundingClientRect().width })) };
    });
    for (const { results, rooms, items } of wide) {
      results.classList.add('calcdown-placed');
      const put = (item: HTMLElement, row: number, right: number, widest: number, rows = 1) => {
        item.classList.toggle('calcdown-wrapped', rows > 1);
        item.style.cssText = `right: ${right}px; top: ${(row - rooms.length + 1) * height.line}px; max-width: ${widest}px; -webkit-line-clamp: ${rows}`;
      };
      let row = rooms.length - 1, used = 0, cap = Infinity;
      for (let i = items.length - 1; i >= 0; i--) {
        const { item, size } = items[i]!;
        if (row && used && used + size > rooms[row]!) {
          row--;
          used = 0;
        }
        if (row && size > rooms[row]!) {
          // Too long for one row, so it wraps, and ends on this row.
          const widest = Math.min(...rooms.slice(0, row + 1));
          put(item, row, GAP, widest, row + 1);
          row -= Math.min(row, Math.round(item.offsetHeight / height.line) - 1);
          put(item, row, GAP, widest, rooms.length);
          used = widest + GAP;
          continue;
        }
        // The first row is the last chance, so there the results that are left share the room.
        if (!row && cap === Infinity) cap = shareRoom(items.slice(0, i + 1).map(({ size }) => size + GAP), rooms[0]! - used + GAP) - GAP;
        const widest = Math.max(0, Math.min(size, cap)), isTight = size > cap, extra = isTight && !used ? 4 : 0, toText = isTight && !i ? 3 : 0;
        put(item, row, GAP + used - extra, Math.ceil(widest * 10) / 10 + extra + toText);
        item.classList.toggle('calcdown-tight', isTight);
        used += widest + GAP;
      }
    }
  }

  let rowCounts: number[] = [];
  function updateLines(next: readonly string[]): void {
    let head = 0, tail = 0;
    while (head < next.length && next[head] === lines[head]) head++;
    while (tail < Math.min(next.length, lines.length) - head && next[next.length - 1 - tail] === lines[lines.length - 1 - tail]) tail++;
    const added = height.rowsOf(next.slice(head, next.length - tail));
    const isSame = next.length === lines.length && added.every((n, i) => n === rowCounts[head + i]);
    if (!isSame) rowCounts = [...rowCounts.slice(0, head), ...added, ...rowCounts.slice(rowCounts.length - tail)];
    lines = next;
    if (!isSame) place(rowCounts);
  }
  /** After a change in width or font. */
  function measure(): void {
    height.reset();
    rowCounts = height.rowsOf(lines);
    place(rowCounts);
  }

  // Charts and other drawn blocks stand beside their source, to the right of all text they would otherwise cover.
  function draw(): void {
    const starts = current!.extensionLines;
    while (drawings.children.length > starts.length) drawings.lastChild!.remove();
    if (!starts.length) return; // Reading sizes makes the browser do its layout right away, which is slow.
    const margin = drawings.offsetWidth, space = root.clientWidth;
    if (!margin) return;
    const range = page.createRange(), left = mirror.getBoundingClientRect().left;
    const textEnd = (line: number, bottom: number) => {
      let end = 0;
      for (let i = line; i < lines.length && topOf(i) < bottom; i++) {
        const row = mirror.children[i - first];
        if (i < first || !row) {
          end = Math.max(end, height.textEnd(lines[i]!));
          continue;
        }
        range.selectNodeContents(row);
        end = Math.max(end, range.getBoundingClientRect().right - left);
      }
      return end;
    };
    let free = 0;
    starts.forEach((line, i) => {
      const top = Math.max(free, topOf(line)), box = (drawings.children[i] ?? drawings.appendChild(page.createElement('div'))) as HTMLElement;
      /** Draws it in the space beside the text over this height. */
      const fit = (size: number): number => {
        const beside = space - textEnd(line, top + size) - 56, width = Math.round(Math.max(margin, Math.min(440, beside)));
        const result = current!.drawExtension(line, width), isPending = result.ok && !!result.pending;
        if (result.ok && result.pending) follow(result.pending);
        // A drawing that is still being made keeps the one before it, so it does not flicker while someone types.
        const html = isPending ? drawn.get(box) ?? '' : result.ok ? result.html : span('error', escape(`⚠ ${result.error.message}`));
        if (drawn.get(box) !== html) {
          box.innerHTML = html;
          drawn.set(box, html);
        }
        Object.assign(box.style, { top: `${top}px`, width: `${width}px`, left: `${width > margin ? space - beside - 16 : space - margin - 16}px` });
        return box.offsetHeight;
      };
      // How high it is, is only known after drawing. A high one can reach more text, which can leave less space.
      const usual = 260, size = fit(usual);
      free = top + (size > usual ? fit(size) : size) + 8;
    });
  }

  const followed = new WeakSet<Promise<void>>();
  let isGone = false;
  /** Draws again when a drawing that took time is ready. */
  function follow(pending: Promise<void>): void {
    if (followed.has(pending)) return;
    followed.add(pending);
    void pending.then(() => { if (!isGone) draw(); });
  }

  // What is on screen comes first. The rest is calculated in slices, so typing never has to wait for it.
  let timer: ReturnType<typeof setTimeout> | undefined, frame = 0;
  function stop(): void {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
  function update(): void {
    stop();
    const start = performance.now(), value = textarea.value, document = (current = engine.run(value, current));
    updateLines(document.lines);
    decorate();
    draw();
    const visible = performance.now() - start;
    let total = visible;
    const finish = (slice: number) => {
      const sliceStart = performance.now(), done = document.calculate(slice);
      total += performance.now() - sliceStart;
      if (done) onChange?.({ value, document, timing: { visible, total } });
      else if (slice === FIRST_SLICE) frame = requestAnimationFrame(() => { timer = setTimeout(finish, 0, SLICE); });
      else timer = setTimeout(finish, 0, SLICE);
    };
    finish(FIRST_SLICE);
  }

  // The sample changes size with the font, also when one has just been loaded.
  const sizes = () => `${root.clientWidth} ${height.sample.offsetWidth} ${height.sample.offsetHeight}`;
  let measured = '';
  const resizing = new ResizeObserver(() => {
    if (measured !== sizes()) measure();
    measured = sizes();
    decorate();
    draw();
  });
  function toggleComment(): void {
    const { value, selectionStart, selectionEnd } = textarea, from = selectionStart ? value.lastIndexOf('\n', selectionStart - 1) + 1 : 0;
    // A selection that ends at the start of a line does not include that line.
    const last = selectionEnd > selectionStart && value[selectionEnd - 1] === '\n' ? selectionEnd - 1 : selectionEnd;
    const end = value.indexOf('\n', last), to = end < 0 ? value.length : end;
    const lines = value.slice(from, to).split('\n'), used = lines.filter(line => line.trim()), isOff = used.length > 0 && used.every(line => /^\s*\/\//.test(line));
    const changed = lines.map(line => (isOff ? line.replace(/^(\s*)\/\/ ?/, '$1') : line.trim() || lines.length === 1 ? line.replace(/^\s*/, '$&// ') : line));
    const text = changed.join('\n'), moved = changed[0]!.length - lines[0]!.length;
    if (text === value.slice(from, to)) return;
    replaceText(textarea, from, to, text);
    if (selectionStart === selectionEnd) textarea.setSelectionRange(Math.max(from, selectionStart + moved), Math.max(from, selectionStart + moved));
    else textarea.setSelectionRange(from, from + text.length);
  }
  function reveal(): void {
    const { value, selectionEnd } = textarea, start = selectionEnd ? value.lastIndexOf('\n', selectionEnd - 1) + 1 : 0;
    let line = 0;
    for (let at = value.indexOf('\n'); at >= 0 && at < start; at = value.indexOf('\n', at + 1)) line++;
    // The text up to the cursor wraps like the whole line does.
    const y = topOf(line) + (height.rowsOf([value.slice(start, selectionEnd)])[0]! - 1) * height.line, size = root.clientHeight;
    if (y < root.scrollTop) root.scrollTop = y - height.line / 2;
    else if (y + height.line > root.scrollTop + size) root.scrollTop = y + height.line * 1.5 - size;
  }
  textarea.addEventListener('keydown', event => {
    if (event.key !== '/' || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    event.preventDefault();
    toggleComment();
  });
  textarea.addEventListener('input', update);
  root.addEventListener('scroll', () => {
    if (decorate(true) && drawings.firstChild) draw(); // Results that just appeared can need the space of a chart.
  });
  update();
  measured = sizes();
  resizing.observe(root);
  resizing.observe(height.sample);

  return {
    get value() { return textarea.value; },
    set value(value: string) {
      textarea.value = value;
      root.scrollTop = 0;
      update();
    },
    get engine() { return engine; },
    set engine(next: Engine) {
      engine = next;
      update();
    },
    get document() { return current!; },
    textarea,
    toggleComment,
    reveal,
    destroy() {
      isGone = true;
      stop();
      resizing.disconnect();
      root.remove();
    },
  };
}
