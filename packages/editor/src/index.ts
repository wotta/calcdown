import { createEngine } from '@calcdown/core';
import type { CalcDocument, Engine, Token } from '@calcdown/core';

export interface EditorChange {
  value: string;
  document: CalcDocument;
  /** Milliseconds spent on calculating and on updating the page. */
  timing: { calculate: number; render: number };
}
export interface EditorOptions {
  engine?: Engine;
  value?: string;
  /** Name for screen readers. */
  label?: string;
  /** Called after every change, and once at the start. */
  onChange?: (change: EditorChange) => void;
}
export interface Editor {
  value: string;
  readonly document: CalcDocument;
  readonly textarea: HTMLTextAreaElement;
  destroy(): void;
}

const escape = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const span = (name: string, content: string) => `<span class="calcdown-${name}">${content}</span>`;

function lineHtml(document: CalcDocument, line: number): string {
  const text = document.lines[line]!;
  let html = '', at = 0;
  for (const { start, end, kind } of document.tokens(line)) {
    html += escape(text.slice(at, start)) + (kind === 'operator' ? escape(text.slice(start, end)) : span(kind satisfies Token['kind'], escape(text.slice(start, end))));
    at = end;
  }
  html += escape(text.slice(at));
  if (/^#{1,6}\s/.test(text)) html = span('heading', html);

  const results = document.formulasOnLine(line).map(({ literal, source, result }) => {
    if (!result.ok) return span('error', escape(`⚠ ${result.error.message}`));
    return literal || result.text === source ? '' : span('result', escape(result.text));
  }).join('');
  return html + (results && span('results', results));
}

/** A textarea with a second layer behind it that draws the text, highlighting and results. */
export function createEditor(parent: HTMLElement, options: EditorOptions = {}): Editor {
  const { engine = createEngine(), onChange } = options, page = parent.ownerDocument;
  const root = page.createElement('div'), mirror = page.createElement('div'), textarea = page.createElement('textarea');
  root.className = 'calcdown-editor';
  mirror.className = 'calcdown-mirror';
  textarea.className = 'calcdown-input';
  textarea.spellcheck = false;
  textarea.setAttribute('aria-label', options.label ?? 'Text with calculations');
  textarea.value = options.value ?? '';
  root.append(mirror, textarea);
  parent.append(root);

  let current: CalcDocument, lines: readonly string[] = [], drawn = new WeakMap<Element, string>();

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
      const html = lineHtml(current, line), row = rows[line]!;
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

  function update(): void {
    const start = performance.now();
    current = engine.run(textarea.value);
    const calculated = performance.now();
    updateLines(current.lines);
    decorate();
    onChange?.({ value: textarea.value, document: current, timing: { calculate: calculated - start, render: performance.now() - calculated } });
  }

  const resizing = new ResizeObserver(decorate);
  textarea.addEventListener('input', update);
  root.addEventListener('scroll', decorate);
  update();
  resizing.observe(root);

  return {
    get value() { return textarea.value; },
    set value(value: string) {
      textarea.value = value;
      root.scrollTop = 0;
      update();
    },
    get document() { return current; },
    textarea,
    destroy() {
      resizing.disconnect();
      root.remove();
    },
  };
}
