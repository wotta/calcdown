import { createEngine } from '@calcdown/core';
import type { CalcDocument, Engine, Token } from '@calcdown/core';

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

  let current: CalcDocument | undefined, lines: readonly string[] = [], drawn = new WeakMap<Element, string>();

  // The mirror holds plain text for every line. Only lines on screen get highlighting and results.
  function decorate(): void {
    const rows = mirror.children as HTMLCollectionOf<HTMLElement>, top = root.scrollTop, bottom = top + root.clientHeight, visible: number[] = [];
    let i = 0, high = rows.length;
    while (i < high) {
      const middle = (i + high) >> 1, row = rows[middle]!;
      if (row.offsetTop + row.offsetHeight < top) i = middle + 1;
      else high = middle;
    }
    for (; i < rows.length && rows[i]!.offsetTop < bottom; i++) visible.push(i);
    for (const line of visible) {
      const html = lineHtml(current!, line), row = rows[line]!;
      if (drawn.get(row) === html) continue;
      row.innerHTML = html;
      drawn.set(row, html);
    }
  }

  function updateLines(next: readonly string[]): void {
    let head = 0, tail = 0;
    while (head < next.length && next[head] === lines[head]) head++;
    while (tail < Math.min(next.length, lines.length) - head && next[next.length - 1 - tail] === lines[lines.length - 1 - tail]) tail++;
    for (let i = lines.length - tail; i-- > head;) mirror.children[i]!.remove();
    const added = page.createDocumentFragment();
    for (const line of next.slice(head, next.length - tail)) {
      const row = page.createElement('div');
      row.textContent = line;
      added.append(row);
    }
    mirror.insertBefore(added, mirror.children[head] ?? null);
    lines = next;
  }

  // Charts and other drawn blocks stand beside their source, to the right of all text they would otherwise cover.
  function draw(): void {
    const starts = current!.extensionLines;
    while (drawings.children.length > starts.length) drawings.lastChild!.remove();
    if (!starts.length) return; // Reading sizes makes the browser do its layout right away, which is slow.
    const margin = drawings.offsetWidth, space = root.clientWidth, rows = mirror.children as HTMLCollectionOf<HTMLElement>;
    if (!margin) return;
    const range = page.createRange(), left = mirror.getBoundingClientRect().left;
    const textEnd = (line: number, bottom: number) => {
      let end = 0;
      for (let i = line; i < rows.length && rows[i]!.offsetTop < bottom; i++) {
        range.selectNodeContents(rows[i]!);
        end = Math.max(end, range.getBoundingClientRect().right - left);
      }
      return end;
    };
    let free = 0;
    starts.forEach((line, i) => {
      const top = Math.max(free, rows[line]!.offsetTop), beside = space - textEnd(line, top + 260) - 56, width = Math.round(Math.max(margin, Math.min(440, beside)));
      const result = current!.drawExtension(line, width), html = result.ok ? result.html : span('error', escape(`⚠ ${result.error.message}`));
      const box = (drawings.children[i] ?? drawings.appendChild(page.createElement('div'))) as HTMLElement;
      if (drawn.get(box) !== html) {
        box.innerHTML = html;
        drawn.set(box, html);
      }
      Object.assign(box.style, { top: `${top}px`, width: `${width}px`, left: `${width > margin ? space - beside - 16 : space - margin - 16}px` });
      free = top + box.offsetHeight + 8;
    });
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

  const resizing = new ResizeObserver(() => {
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
    textarea.focus();
    textarea.setSelectionRange(from, to);
    // Unlike changing the value, this can be undone with Ctrl+Z.
    if (!page.execCommand('insertText', false, text)) {
      textarea.setRangeText(text, from, to);
      update();
    }
    if (selectionStart === selectionEnd) textarea.setSelectionRange(Math.max(from, selectionStart + moved), Math.max(from, selectionStart + moved));
    else textarea.setSelectionRange(from, from + text.length);
  }
  textarea.addEventListener('keydown', event => {
    if (event.key !== '/' || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    event.preventDefault();
    toggleComment();
  });
  textarea.addEventListener('input', update);
  root.addEventListener('scroll', () => {
    decorate();
    if (drawings.firstChild) draw(); // Results that just appeared can need the space of a chart.
  });
  update();
  resizing.observe(root);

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
    destroy() {
      stop();
      resizing.disconnect();
      root.remove();
    },
  };
}
