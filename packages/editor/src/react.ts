'use client';
import type { CalcDocument } from '@calcdown/core';
import { createElement, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { mount, sizeOf } from './component.ts';
import type { ComponentOptions, Height, Mounted } from './component.ts';
import type { Editor } from './index.ts';

export interface CalcEditorProps extends ComponentOptions {
  /** Called with the new text on every key. */
  onChange?: ((value: string) => void) | undefined;
  /** Called at the start and after every change, when everything is calculated. */
  onCalculate?: ((document: CalcDocument) => void) | undefined;
  /** A number of pixels, or a size such as `'50vh'`. Without one the editor is about 13 lines high. */
  height?: Height | undefined;
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}

// On a server there is nothing to lay out, and React 18 warns about it.
const useBrowserEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** A text field that calculates. The `ref` gives the editor itself. */
export const CalcEditor = forwardRef<Editor, CalcEditorProps>(function CalcEditor(props, ref) {
  const { value, locale, engine, label, keys, height, id, className, style } = props;
  const place = useRef<HTMLDivElement>(null), mounted = useRef<Mounted | null>(null), latest = useRef(props);
  useBrowserEffect(() => {
    latest.current = props;
  });
  useBrowserEffect(() => {
    const made = mount(place.current!, latest.current, {
      change: value => latest.current.onChange?.(value),
      calculate: document => latest.current.onCalculate?.(document),
    });
    mounted.current = made;
    return () => {
      mounted.current = null;
      made.destroy();
    };
  }, []);
  useBrowserEffect(() => mounted.current?.update({ value, locale, engine, label, keys }), [value, locale, engine, label, keys]);
  useImperativeHandle(ref, () => mounted.current!.editor, []);
  return createElement('div', { ref: place, id, className, style: height === undefined ? style : { height: sizeOf(height), ...style } });
});
