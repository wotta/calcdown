---
title: "Install Calcdown in React, Vue or Svelte"
description: "Add a text field that calculates to a React, Next.js, Vue or Svelte app with one component, or use it without a framework."
sidebar:
  label: Install
---

There are two packages. Choose what you need:

| You want | Install |
|---|---|
| A text field that calculates | `npm install @calcdown/core @calcdown/editor` |
| Only the calculations, also on a server | `npm install @calcdown/core` |

Both have TypeScript types, and are ES modules: use `import`, not `require`. The engine works in Node 20 or newer.

## React

```tsx
import { useState } from 'react';
import { CalcEditor } from '@calcdown/editor/react';
import '@calcdown/editor/style.css';

export function Notes() {
  const [text, setText] = useState('price = €12.50\nprice * 3');
  return <CalcEditor value={text} onChange={setText} locale="en-US" />;
}
```

For React 18 or newer. In Next.js, put `'use client'` at the top of a file that uses state, as always.

## Vue

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { CalcEditor } from '@calcdown/editor/vue';
import '@calcdown/editor/style.css';

const text = ref('price = €12.50\nprice * 3');
</script>

<template>
  <CalcEditor v-model="text" locale="en-US" />
</template>
```

For Vue 3.3 or newer.

## Svelte

```svelte
<script lang="ts">
  import { CalcEditor } from '@calcdown/editor/svelte';
  import '@calcdown/editor/style.css';

  let text = $state('price = €12.50\nprice * 3');
</script>

<CalcEditor bind:value={text} locale="en-US" />
```

For Svelte 5 or newer.

## Options of the components

| Option | Meaning |
|---|---|
| `value` | The text. In Vue this is `v-model`. |
| `locale` | Notation of numbers and dates. Defaults to the language of the browser. |
| `engine` | Your own engine, instead of `locale`. |
| `height` | A number of pixels, or a size such as `'50vh'`. Without it the editor is about 13 lines high, and scrolls. |
| `label` | Name for screen readers |
| `keys` | A [bar with signs](/reference/editor/#keys-for-phones) above the keyboard: `true` on touch screens, `'always'` everywhere |

A class and style go to the element around the editor. A height in `style` goes before the `height` option.

Pages that are rendered on a server have an empty place until the editor is there. Give those a `height`, so the page does not jump.

## Use the results

Every component tells you when the text is calculated, at the start and after every change. You get the [document](/reference/core/#documents):

```tsx
<CalcEditor value={text} onChange={setText} onCalculate={document => {
  const total = document.get('total');
  setTotal(total?.ok ? total.text : '');
}} />
```

In Vue this is `@calculate`, and in Svelte `oncalculate`.

## Use your own engine

You need one for [your own functions, units and charts](/reference/extend/). Make it once, outside the component. A new engine calculates everything again.

```tsx
import { createEngine } from '@calcdown/core';
import { chart } from '@calcdown/core/chart';
import { CalcEditor } from '@calcdown/editor/react';

const engine = createEngine({ locale: 'en-US', extensions: [chart()] });

export const Budget = () => <CalcEditor engine={engine} value="total = €1,200 * 12" />;
```

## Reach the editor itself

For example to focus it, or to scroll to the cursor. All its members are in the [Editor API](/reference/editor/#members).

| Framework | Write |
|---|---|
| React | `ref={editor}`, and then `editor.current.textarea.focus()` |
| Vue | `ref="notes"`, and then `notes.value.editor.textarea.focus()` |
| Svelte | `bind:this={notes}`, and then `notes.getEditor().textarea.focus()` |

## Without a framework

```ts
import { createEngine } from '@calcdown/core';
import { createEditor } from '@calcdown/editor';
import '@calcdown/editor/style.css';

createEditor(document.querySelector<HTMLElement>('#notes')!, {
  engine: createEngine({ locale: 'en-US' }),
  value: 'price = €12.50\nprice * 3',
  label: 'Notes',
});
```

The editor fills its parent, so give `#notes` a height.

## On a server

The engine works the same on a server, for example to calculate a saved document again:

```ts
import { createEngine } from '@calcdown/core';
import { html } from '@calcdown/core/html';

const engine = createEngine({ locale: 'en-US' });
const page = engine.run('price = €12.50\nprice * 3').render(html);
```

The editor needs a browser. The components only make it when the page is on the screen, so they also work with server rendering.

## Next

- [Engine API](/reference/core/): read values and errors
- [Editor API](/reference/editor/): options, colors and keys for phones
- [Extend the engine](/reference/extend/): your own functions, charts and diagrams
