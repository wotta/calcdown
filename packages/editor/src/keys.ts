import type { CalcDocument } from '@calcdown/core';
import { LISTS, callOf, chartText, diagrams, functions, tables } from './catalog.ts';
import type { ChartChoice, FunctionInfo, Template } from './catalog.ts';
import { fenceAt, isColumnName, isTable, lineAt, nextCell, placeAt, suggest } from './cursor.ts';
import type { Step, Suggestion } from './cursor.ts';
import type { Editor } from './index.ts';
import { replaceText } from './text.ts';

export interface KeysOptions {
  /** `touch` (default) shows the keys on phones and tablets. */
  show?: 'touch' | 'always';
}
export interface Keys { destroy(): void }

/** A field of a template that still has to be filled in. The text after it does not change, so it is found from the end. */
interface Field { name: string; fromEnd: number }

const numbers = new Set(['number', 'money', 'percent', 'quantity']);

/** A bar with keys above the keyboard of a phone, and a menu to add tables, charts, diagrams and functions. */
export function createKeys(editor: Editor, { show = 'touch' }: KeysOptions = {}): Keys {
  const { textarea } = editor, root = textarea.parentElement!, page = textarea.ownerDocument, window = page.defaultView!, view = window.visualViewport;
  const touch = window.matchMedia('(pointer: coarse)');
  const stopping = new AbortController(), { signal } = stopping;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
    const element = page.createElement(tag);
    if (className) element.className = `calcdown-${className}`;
    if (text) element.textContent = text;
    return element;
  };
  const button = (className: string, text: string, label: string, act: () => void) => {
    const element = make('button', className, text);
    element.type = 'button';
    if (label) element.setAttribute('aria-label', label);
    element.addEventListener('click', act);
    return element;
  };

  const box = make('div', 'keys'), names = make('div', 'keys-names'), bar = make('div', 'keys-bar'), signs = make('div', 'keys-signs');
  box.hidden = true;
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Keys for formulas');
  names.setAttribute('role', 'group');
  names.setAttribute('aria-label', 'Names');
  const next = button('keys-next', 'Next', '', goNext);
  bar.append(button('keys-add', '+', 'Add a table, chart, diagram or function', () => openPanel('Add', home)), signs, next);
  box.append(names, bar);
  page.body.append(box);
  // Without this a tap takes the focus from the text, and the keyboard goes away.
  box.addEventListener('mousedown', event => { if (!panel) event.preventDefault(); });

  // The text and cursor

  const cursor = () => {
    const { value, selectionStart, selectionEnd } = textarea, { line, start } = lineAt(value, selectionStart);
    return { value, from: selectionStart, to: selectionEnd, line, start, column: selectionStart - start };
  };
  const separator = () => (editor.engine.evaluate('1,5').ok ? ';' : ',');
  let fields: Field[] = [], active = '';

  function changed(): void {
    editor.reveal();
    refresh();
  }
  /** Inserts a template and selects its first field. */
  function insertTemplate(template: string, from: number, to: number): void {
    const parts = template.split(/[«»]/), text = parts.join(''), after = textarea.value.length - to;
    const added: Field[] = [], rest = fields.filter(field => field.fromEnd <= after);
    let at = 0;
    parts.forEach((part, i) => {
      if (i % 2) added.push({ name: part, fromEnd: after + text.length - at - part.length });
      at += part.length;
    });
    replaceText(textarea, from, to, text);
    // After the last field the cursor goes to the end of a formula. After a block, the text goes on below it.
    if (added.length && !text.includes('\n')) added.push({ name: '', fromEnd: after });
    fields = [...added, ...rest];
    if (!added.length || !nextField()) changed();
  }
  function nextField(): boolean {
    const { value } = textarea;
    for (let field = fields.shift(); field; field = fields.shift()) {
      const end = value.length - field.fromEnd, start = end - field.name.length;
      if (start < 0 || value.slice(start, end) !== field.name) continue; // Changed in another way.
      active = field.name;
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(start, end);
      changed();
      return true;
    }
    active = '';
    return false;
  }
  const stepInTable = (): Step | null => {
    const { value, line, start, to } = cursor();
    return value.startsWith('|', start) || value.startsWith('[', start) ? nextCell(editor.document, line, to - start) : null;
  };
  function goNext(): void {
    if (nextField()) return;
    const step = stepInTable();
    if (step?.type === 'select') {
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(step.start, step.end);
    } else if (step) {
      replaceText(textarea, step.at, step.at, step.text);
      textarea.setSelectionRange(step.at + step.cursor, step.at + step.cursor);
    }
    changed();
  }
  function insertSign(sign: string): void {
    const { from, to, value } = cursor();
    if (sign === '{{ }}') {
      const selected = value.slice(from, to);
      replaceText(textarea, from, to, `{{ ${selected} }}`);
      if (!selected) textarea.setSelectionRange(from + 3, from + 3);
    } else replaceText(textarea, from, to, sign);
    changed();
  }
  function useSuggestion({ text, isFunction }: Suggestion): void {
    const { from, to, line, column } = cursor(), { word } = placeAt(editor.document, line, column), start = from === to ? from - word.length : from;
    const info = isFunction && functions.find(f => f.name === text);
    if (info) return insertTemplate(callOf(info, separator()), start, to);
    replaceText(textarea, start, to, text);
    changed();
  }
  function insertFunction(info: FunctionInfo): void {
    const { from, to, line, start, column, value } = cursor(), { kind, word } = placeAt(editor.document, line, column), call = callOf(info, separator());
    const isEmptyCell = kind === 'cell' && /\|\s*$/.test(value.slice(start, from));
    // Between words a formula needs {{ }}, and in an empty cell it starts with =.
    if (kind === 'text' && value.slice(start, from).trim()) insertTemplate(`{{ ${call} }}`, from, to);
    else insertTemplate(isEmptyCell ? `=${call}` : call, kind === 'formula' && from === to ? from - word.length : from, to);
  }
  /** Inserts a block on lines of its own, below the table or block that the cursor is in. */
  function insertBlock(template: string): void {
    const { line } = cursor(), { lines } = editor.document;
    let last = line;
    if (fenceAt(lines, line) !== null || lines[line]!.startsWith('```')) {
      const isOpen = fenceAt(lines, line) === null;
      last = lines.findIndex((text, i) => i >= line + Number(isOpen) && text.startsWith('```'));
      if (last < 0) last = lines.length - 1;
    } else while (lines[last + 1]?.startsWith('|')) last++;
    const at = lines.slice(0, last + 1).reduce((n, text) => n + text.length + 1, -1), isBlank = !lines[last]!.trim();
    const before = isBlank ? (lines[last - 1]?.trim() ? '\n' : '') : '\n\n', after = lines[last + 1]?.trim() ? '\n' : '';
    insertTemplate(before + template + after, at, at);
  }

  // The bar

  let shownSigns = '';
  function refresh(): void {
    if (box.hidden || panel) return;
    const { line, column, from, to } = cursor(), { document } = editor;
    const wanted = ['=', '€', '%', '*', '/', '+', '-', '(', ')', '|', '"', separator(), '{{ }}', '<', '>', '[', ']', '#'];
    if (shownSigns !== wanted.join()) {
      shownSigns = wanted.join();
      signs.replaceChildren(...wanted.map(sign => button('keys-sign', sign, sign === '{{ }}' ? 'Formula in a sentence' : '', () => insertSign(sign))));
    }
    const place = placeAt(document, line, column), isField = from !== to && !!active;
    const found = suggest(document, line, isField ? { ...place, word: '' } : place, LISTS.has(active));
    names.replaceChildren(...found.map(suggestion => button('keys-name', suggestion.label, '', () => useSuggestion(suggestion))));
    const failed = found.length ? undefined : document.formulasOnLine(line).find(f => !f.result.ok)?.result;
    if (failed && !failed.ok) names.append(make('span', 'keys-message', `⚠ ${failed.error.message}`));
    names.scrollLeft = 0;
    names.hidden = !names.firstChild;
    const step = fields.length ? null : stepInTable();
    next.hidden = !fields.length && !step;
    next.textContent = step?.type === 'row' ? '+ Row' : 'Next';
    layout();
  }

  // A phone puts its keyboard over the page without telling how high it is. Only the part of the page that is left is known.
  // Safari only tells that the keyboard is gone when it has moved away. Until then the menu uses the room there was before.
  const CLOSING = 600;
  let size = '', free = view?.height ?? window.innerHeight, openedAt = -Infinity;
  function layout(): void {
    const height = view?.height ?? window.innerHeight, isClosing = !!panel && performance.now() - openedAt < CLOSING;
    if (page.activeElement !== textarea && !isClosing) free = height;
    if (box.hidden) return;
    const bottom = isClosing ? Math.max(free, height) : (view?.offsetTop ?? 0) + height;
    // First what decides the size of the box, and then its place.
    box.style.setProperty('--calcdown-room', `${isClosing ? bottom : height}px`);
    box.style.width = `${view?.width ?? window.innerWidth}px`;
    const list = panel?.querySelector<HTMLElement>('.calcdown-keys-body');
    list?.classList.toggle('calcdown-can-scroll', list.scrollHeight > list.clientHeight);
    const own = box.offsetHeight;
    box.style.transform = `translate(${view?.offsetLeft ?? 0}px, ${bottom - own}px)`;
    const room = panel ? '' : `${Math.max(80, Math.round(bottom - own - root.getBoundingClientRect().top))}px`;
    if (size === room) return;
    size = root.style.maxHeight = room;
    if (room) editor.reveal();
  }
  let hiding: ReturnType<typeof setTimeout> | undefined, frame = 0;
  function appear(): void {
    clearTimeout(hiding);
    if (show === 'touch' && !touch.matches) return;
    // The text was tapped while the menu was open.
    panel?.remove();
    panel = null;
    box.hidden = bar.hidden = false;
    root.classList.add('calcdown-has-keys');
    refresh();
  }
  function disappear(): void {
    clearTimeout(hiding);
    // Tapping a key can take the focus for a moment.
    hiding = setTimeout(() => {
      if (panel || page.activeElement === textarea || box.contains(page.activeElement)) return;
      box.hidden = true;
      size = root.style.maxHeight = '';
      fields = [];
      active = '';
    }, 100);
  }
  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refresh);
  };
  textarea.addEventListener('focus', appear, { signal });
  textarea.addEventListener('blur', disappear, { signal });
  textarea.addEventListener('input', soon, { signal });
  page.addEventListener('selectionchange', () => { if (page.activeElement === textarea) soon(); }, { signal });
  for (const event of ['resize', 'scroll']) {
    view?.addEventListener(event, layout, { signal });
    window.addEventListener(event, layout, { signal });
  }

  // The menu. It takes the place of the keyboard, so there is room for it.

  let settling: ReturnType<typeof setTimeout> | undefined, panel: HTMLElement | null = null, kept = [0, 0] as [number, number];
  function openPanel(title: string, fill: (body: HTMLElement) => void, isSub = false): void {
    if (!panel) {
      kept = [textarea.selectionStart, textarea.selectionEnd];
      fields = [];
      active = '';
      openedAt = performance.now();
      settling = setTimeout(layout, CLOSING + 20);
    }
    panel?.remove();
    const opened = panel = make('div', 'keys-panel'), head = make('div', 'keys-head'), body = make('div', 'keys-body'), heading = make('strong', '', title);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', title);
    panel.tabIndex = -1;
    head.append(...(isSub ? [button('keys-back', '‹', 'Back', () => openPanel('Add', home))] : []), heading, button('keys-close', '×', 'Close', () => closePanel()));
    fill(body);
    panel.append(head, body);
    bar.hidden = names.hidden = true;
    box.append(panel);
    opened.focus({ preventScroll: true });
    layout();
  }
  /** Goes back to the text, and does something there. */
  function closePanel(act?: () => void): void {
    panel?.remove();
    panel = null;
    bar.hidden = false;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(...kept);
    if (act) act();
    else changed();
  }
  box.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel) closePanel();
  });
  const option = (label: string, description: string, act: () => void) => {
    const element = button('keys-option', '', '', act);
    element.append(make('b', '', label), make('span', '', description));
    return element;
  };
  /** Whether the engine draws a kind of block. */
  const draws = (name: string) => editor.engine.run(`\`\`\`${name}\n\`\`\``).extensionLines.length > 0;

  function home(body: HTMLElement): void {
    const sub = (label: string, description: string, fill: (body: HTMLElement) => void) => option(label, description, () => openPanel(label, fill, true));
    const templates = (from: () => Template[]) => (inner: HTMLElement) => inner.append(...from().map(({ label, description, text }) => option(label, description, () => closePanel(() => insertBlock(text)))));
    body.append(sub('Table', 'Rows and columns to calculate with', templates(() => tables(editor.document))));
    if (draws('chart')) body.append(sub('Chart', 'Drawn from a table', chartForm));
    if (draws('mermaid')) body.append(sub('Diagram', 'Steps, a planning or a mind map', templates(() => diagrams(localDate()))));
    body.append(sub('Function', 'Totals, finding values, dates and more', functionList));
    body.append(option('Comment', 'Turns the line with the cursor off or on', () => closePanel(() => {
      editor.toggleComment();
      changed();
    })));
  }
  function functionList(body: HTMLElement): void {
    let group = '';
    for (const info of functions) {
      if (info.group !== group) body.append(make('h3', '', group = info.group));
      body.append(option(info.name, info.description, () => closePanel(() => insertFunction(info))));
    }
  }

  function chartForm(body: HTMLElement): void {
    const found = columnsOf(editor.document);
    if (!found.length) {
      body.append(make('p', '', 'A chart needs a table with a name and a column of numbers.'), option('Add a table', 'You can make the chart after that', () => openPanel('Table', inner => {
        inner.append(...tables(editor.document).map(({ label, description, text }) => option(label, description, () => closePanel(() => insertBlock(text)))));
      }, true)));
      return;
    }
    const select = (label: string, choices: [value: string, text: string][]) => {
      const wrapper = make('label', 'keys-field', label), element = make('select');
      element.append(...choices.map(([value, text]) => new window.Option(text, value)));
      element.addEventListener('change', preview);
      wrapper.append(element);
      return { wrapper, element };
    };
    const same = (names: string[]) => names.map((name): [string, string] => [name, name]);
    const type = select('Kind', [['bar', 'Bars'], ['line', 'Line'], ['pie', 'Pie']]), table = select('Table', same(found.map(t => t.name)));
    const labels = select('Names from', []), values = select('Numbers from', []), other = select('Compare with', []), drawing = make('div', 'keys-preview');
    const fillColumns = () => {
      const { all, numeric } = found.find(t => t.name === table.element.value)!, options = (items: [string, string][]) => items.map(([value, text]) => new window.Option(text, value));
      const words = all.filter(name => !numeric.includes(name));
      labels.element.replaceChildren(...options(same([...words, ...numeric])));
      values.element.replaceChildren(...options(same(numeric)));
      // The last column is most often the result of the others.
      values.element.value = numeric.at(-1)!;
      other.element.replaceChildren(...options([['', 'Nothing'], ...same(numeric)]));
    };
    const choice = (): ChartChoice => ({
      type: type.element.value, table: table.element.value, labels: labels.element.value,
      values: [...new Set([values.element.value, type.element.value === 'pie' ? '' : other.element.value])].filter(Boolean),
    });
    function preview(event?: Event): void {
      if (event?.target === table.element) fillColumns();
      other.wrapper.hidden = type.element.value === 'pie';
      const document = editor.engine.run(`${editor.value}\n\n${chartText(choice()).replace(/[«»]/g, '')}`), result = document.drawExtension(document.extensionLines.at(-1)!, 320);
      if (result.ok) drawing.innerHTML = result.html;
      else drawing.textContent = `⚠ ${result.error.message}`;
      layout();
    }
    fillColumns();
    body.append(type.wrapper, table.wrapper, labels.wrapper, values.wrapper, other.wrapper, drawing, button('keys-done', 'Add chart', '', () => {
      const text = chartText(choice());
      closePanel(() => insertBlock(text));
    }));
    preview();
  }

  return {
    destroy() {
      stopping.abort();
      clearTimeout(hiding);
      clearTimeout(settling);
      cancelAnimationFrame(frame);
      root.style.maxHeight = '';
      root.classList.remove('calcdown-has-keys');
      box.remove();
    },
  };
}

function localDate(): string {
  const now = new Date(), two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The tables that a chart can be made from, with the columns that have a usable name. */
function columnsOf(document: CalcDocument): { name: string; all: string[]; numeric: string[] }[] {
  const { formulas } = document;
  return document.blocks.flatMap(block => {
    if (!isTable(block) || !block.named) return [];
    const [header = [], ...rows] = block.rows, all: string[] = [], numeric: string[] = [];
    header.forEach(({ text }, i) => {
      if (!isColumnName(text)) return;
      all.push(text);
      const isNumeric = rows.some(row => {
        const id = row[i]?.formula, result = id === null || id === undefined ? undefined : formulas[id]?.result;
        return result?.ok && numbers.has(result.value.type);
      });
      if (isNumeric) numeric.push(text);
    });
    return numeric.length ? [{ name: block.name, all, numeric }] : [];
  });
}
