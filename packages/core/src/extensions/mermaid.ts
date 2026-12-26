import type { BlockInput, BlockOutput, Extension } from '../extensions.ts';
import type { ResultValue } from '../values.ts';

export interface MermaidOptions {
  /**
   * Draws a diagram with Mermaid itself: `source => mermaid.render('diagram' + n++, source).then(r => r.svg)`.
   * Without it, HTML output has the text of the diagram in `<pre class="mermaid">`, which `mermaid.run()` draws.
   */
  render?: (source: string) => Promise<string>;
}

/** Diagrams that are made of numbers. Outside quotes a value is written there as Mermaid reads it: 1234.5 instead of €1,234.50. */
const DATA = new Set(['pie', 'xychart', 'sankey', 'quadrantchart', 'radar', 'treemap']);
/** Diagrams that have a row of values in their own syntax. A list becomes that, instead of repeating its line. A radar has its own brackets. */
const ARRAYS = new Set(['xychart', 'radar']);
/** Values that stay on one line, so that € 900,00 is not broken after the sign. Mermaid 13 only does this when its boxes are wide enough. */
const AMOUNTS = new Set<ResultValue['type']>(['number', 'percent', 'money', 'quantity']);
const MOST_LINES = 500, MOST_KEPT = 100, MOST_WAITING = 4;

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** Mermaid reads `#35;` in text as the character with that number. Between quotes, fewer characters have a meaning of their own. */
const SPECIAL = /["#&'()*:;<=>?@[\\\]^`{|}~]|%(?=%)|(?<=%)%/g, SPECIAL_IN_QUOTES = /["#&;<>`]|%(?=%)|(?<=%)%/g;
const escapeText = (s: string, quoted = false) => s.replace(quoted ? SPECIAL_IN_QUOTES : SPECIAL, c => `#${c.charCodeAt(0)};`);

function plainNumber(digits: string): string {
  const short = String(+Number(digits).toPrecision(12));
  return /^-?\d+(\.\d+)?$/.test(short) ? short : digits;
}
/** A value as Mermaid reads it. In a Sankey diagram text follows the rules of CSV, and `#35;` is not read. */
function plain(value: ResultValue, kind: string, quoted: boolean): string {
  switch (value.type) {
    case 'number': case 'percent': case 'quantity': return plainNumber(value.value);
    case 'money': return plainNumber(value.value);
    case 'date': return value.value.slice(0, 10);
    case 'boolean': return String(value.value);
    case 'empty': return quoted ? '""' : '0';
    case 'text':
      if (kind === 'sankey') return /[",]/.test(value.value) ? `"${value.value.replaceAll('"', '""')}"` : value.value;
      return quoted ? `"${escapeText(value.value, true)}"` : escapeText(value.value).replaceAll(',', '#44;');
    case 'list': {
      const items = value.value.map(item => plain(item, kind, true)).join(', ');
      return kind === 'radar' ? items : `[${items}]`;
    }
  }
}

/** The kind of diagram, and the line it is on: the first word that is not a comment or in the block with settings above it. */
function kindOf(lines: string[]): { kind: string; line: number } {
  let inSettings = false;
  for (const [i, line] of lines.entries()) {
    const text = line.trim();
    if (text === '---' && (inSettings || !lines.slice(0, i).some(l => l.trim()))) inSettings = !inSettings;
    else if (!inSettings && text && !text.startsWith('%%')) return { kind: /^[A-Za-z]+/.exec(text)?.[0].toLowerCase() ?? '', line: i };
  }
  return { kind: '', line: 0 };
}

/** The text of the diagram, with every formula replaced by its value. */
function fill({ lines, format }: BlockInput): string {
  const { kind, line: first } = kindOf(lines.map(line => line.text)), out: string[] = [];
  if (!kind) throw new Error('A diagram needs Mermaid text, such as "flowchart LR"');
  for (const [i, { text, formulas }] of lines.entries()) {
    const parts = formulas.map(({ start, end, result }) => {
      const value = result.ok ? result.value : { type: 'empty' as const }, before = text.slice(0, start);
      const quoted = (before.match(/"/g)?.length ?? 0) % 2 === 1;
      // A title is text, also in a diagram of numbers.
      const isData = !quoted && i >= first && (kind === 'gantt' ? before.includes(':') : DATA.has(kind) && !/(^|\s)title\s/.test(before));
      const show = (v: ResultValue) => (isData ? plain(v, kind, false) : escapeText(AMOUNTS.has(v.type) ? format(v).replaceAll(' ', '\u00a0') : format(v), quoted));
      return value.type === 'list' && !(isData && ARRAYS.has(kind)) ? { start, end, items: value.value.map(show) } : { start, end, text: show(value) };
    });
    const sizes = [...new Set(parts.flatMap(part => part.items?.length ?? []))];
    if (sizes.length > 1) throw new Error('The lists on one line of a diagram have different lengths');
    // A line with a list is written once for every item in it.
    for (let item = 0; item < (sizes[0] ?? 1); item++) {
      let line = '', at = 0;
      for (const { start, end, text: value, items } of parts) {
        line += text.slice(at, start) + (items ? items[item]! : value);
        at = end;
      }
      out.push(line + text.slice(at));
      if (out.length > MOST_LINES) throw new Error(`A diagram can have at most ${MOST_LINES} lines`);
    }
  }
  return out.join('\n').replace(/^\s*\n|\s+$/g, '');
}

/**
 * Reads ```` ```mermaid ```` blocks, in which `{{ total }}` is a value of the document. In Markdown output they are
 * a Mermaid block with the values filled in, which GitHub and others draw.
 */
export function mermaid({ render }: MermaidOptions = {}): Extension {
  type Drawing = { svg?: string; error?: string; ready?: Promise<void>; start?: () => void; done?: () => void };
  const drawings = new Map<string, Drawing>(), waiting: string[] = [];
  let busy = false;

  // While someone types, every key gives another diagram. The newest goes first, and old ones that still wait are dropped.
  function next(): void {
    if (busy || !waiting.length) return;
    const source = waiting.pop()!;
    busy = true;
    drawings.get(source)!.start!();
  }
  function request(source: string): Drawing {
    let drawing = drawings.get(source);
    if (drawing) {
      if (drawing.start && waiting.includes(source)) waiting.push(...waiting.splice(waiting.indexOf(source), 1));
      return drawing;
    }
    if (drawings.size >= MOST_KEPT) for (const [key, old] of drawings) if (!old.ready && drawings.size >= MOST_KEPT) drawings.delete(key);
    drawings.set(source, drawing = {});
    const made = drawing;
    made.ready = new Promise<void>(done => {
      made.done = done;
      made.start = () => {
        delete made.start;
        const finish = (result: Drawing) => {
          Object.assign(made, result);
          delete made.ready;
          busy = false;
          done();
          next();
        };
        Promise.resolve().then(() => render!(source)).then(svg => finish({ svg }), (e: unknown) => finish({ error: firstLine(e) }));
      };
    });
    waiting.push(source);
    // The one that has waited longest is probably no longer on screen. If it is, it is asked for again.
    if (waiting.length > MOST_WAITING) {
      const dropped = waiting.shift()!;
      drawings.get(dropped)!.done!();
      drawings.delete(dropped);
    }
    next();
    return made;
  }

  function draw(input: BlockInput): BlockOutput {
    const source = fill(input), markdown = `\`\`\`mermaid\n${source}\n\`\`\``, text = `<pre class="mermaid">${escapeHtml(source)}</pre>`;
    if (!render) return { html: text, markdown };
    const { svg, error, ready } = request(source);
    if (error !== undefined) throw new Error(error);
    return svg !== undefined ? { html: `<div class="calcdown-mermaid"${minimumWidth(svg, source)}>${svg}</div>`, markdown } : { html: text, markdown, pending: ready! };
  }
  return { blocks: { mermaid: { inline: true, render: draw } } };
}

/** Below this width the text gets too small to read, so on a small screen the diagram scrolls instead. The text of a Gantt chart is small already. */
function minimumWidth(svg: string, source: string): string {
  const width = Number(/^[^>]*\sviewBox="\S+ \S+ ([\d.]+) /.exec(svg)?.[1]);
  return width ? ` style="--calcdown-min-width:${Math.ceil(width * (kindOf(source.split('\n')).kind === 'gantt' ? 0.85 : 0.5))}px"` : '';
}
function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.split('\n').find(line => line.trim())?.trim().slice(0, 200) || 'Mermaid could not draw this';
}
