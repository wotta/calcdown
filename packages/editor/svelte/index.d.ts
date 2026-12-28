import type { CalcDocument } from '@calcdown/core';
import type { Component } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { ComponentOptions } from '../dist/component.js';
import type { Editor } from '../dist/index.js';

export interface CalcEditorProps extends ComponentOptions, Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Called at the start and after every change, when everything is calculated. */
  oncalculate?: ((document: CalcDocument) => void) | undefined;
}
/** A text field that calculates. Use `bind:value` for the text. `getEditor()` gives the editor itself. */
export declare const CalcEditor: Component<CalcEditorProps, { getEditor(): Editor | undefined }, 'value'>;
