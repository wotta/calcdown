import { createEngine } from '@calcdown/core';
import type { CalcDocument, Engine } from '@calcdown/core';
import { createEditor } from './index.ts';
import type { Editor } from './index.ts';
import type { Keys } from './keys.ts';

/** What the components for React, Vue and Svelte have in common. */
export interface ComponentOptions {
  /** The text. Another text from outside is loaded, the text that somebody just typed is not. */
  value?: string | undefined;
  /** Notation of numbers and dates. Defaults to the language of the browser. */
  locale?: string | undefined;
  /** Your own engine, for functions, units, rates and charts. It is used instead of `locale`. Make it once, outside the component. */
  engine?: Engine | undefined;
  /** Name for screen readers. */
  label?: string | undefined;
  /** The bar with signs above the keyboard: `true` on touch screens, `'always'` everywhere. */
  keys?: boolean | 'always' | undefined;
}
/** A number is in pixels, a text is any size in CSS. */
export type Height = number | string;
export const sizeOf = (height: Height | undefined): string | undefined => typeof height === 'number' ? `${height}px` : height || undefined;

export interface ComponentEvents {
  /** On every key. */
  change(value: string): void;
  /** At the start and after every change, when everything is calculated. */
  calculate(document: CalcDocument): void;
}
export interface Mounted {
  readonly editor: Editor;
  update(options: ComponentOptions): void;
  destroy(): void;
}

const LABEL = 'Text with calculations';

export function mount(place: HTMLElement, options: ComponentOptions, events: ComponentEvents): Mounted {
  const engineOf = ({ engine, locale }: ComponentOptions) => engine ?? createEngine(locale ? { locale } : {});
  const editor = createEditor(place, {
    engine: engineOf(options),
    value: options.value ?? '',
    label: options.label ?? LABEL,
    onChange: ({ document }) => events.calculate(document),
  });
  let last = options, isGone = false, bar: Keys | undefined, wanted = 0;
  editor.textarea.addEventListener('input', () => events.change(editor.value));

  /** The bar is only downloaded by apps that use it. */
  function showKeys(keys: ComponentOptions['keys']): void {
    const turn = ++wanted;
    bar?.destroy();
    bar = undefined;
    if (keys) void import('./keys.ts').then(({ createKeys }) => {
      if (!isGone && turn === wanted) bar = createKeys(editor, { show: keys === 'always' ? 'always' : 'touch' });
    });
  }
  showKeys(options.keys);

  return {
    editor,
    update(next) {
      const before = last;
      last = next;
      if (next.label !== before.label) editor.textarea.setAttribute('aria-label', next.label ?? LABEL);
      if ((next.keys || false) !== (before.keys || false)) showKeys(next.keys);
      if (next.engine !== before.engine || (!next.engine && next.locale !== before.locale)) editor.engine = engineOf(next);
      // An app gives back what somebody typed. Loading that again would move the cursor.
      if (next.value !== undefined && next.value !== before.value && next.value !== editor.value) editor.value = next.value;
    },
    destroy() {
      isGone = true;
      bar?.destroy();
      editor.destroy();
    },
  };
}
