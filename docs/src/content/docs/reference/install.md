---
title: "Install Calcdown in React, Vue or Svelte"
description: "Install the Calcdown packages from npm, and put the editor in a React, Next.js, Vue or Svelte app, or in a page without a framework."
sidebar:
  label: Install
---

There are two packages. Choose what you need:

| You want | Install |
|---|---|
| A text field that calculates | `npm install @calcdown/core @calcdown/editor` |
| Only the calculations, also on a server | `npm install @calcdown/core` |

Both have TypeScript types, and are ES modules: use `import`, not `require`. The engine works in Node 20 or newer.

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

## React

```tsx
'use client'; // for Next.js, other apps can leave this out

import { useEffect, useRef } from 'react';
import { createEngine } from '@calcdown/core';
import { createEditor } from '@calcdown/editor';
import '@calcdown/editor/style.css';

const engine = createEngine({ locale: 'en-US' });

export function CalcEditor({ start, onChange }: { start: string; onChange?: (text: string) => void }) {
  const place = useRef<HTMLDivElement>(null);
  const changed = useRef(onChange);

  useEffect(() => {
    changed.current = onChange;
  });

  useEffect(() => {
    const editor = createEditor(place.current!, {
      engine,
      value: start,
      label: 'Notes',
      onChange: ({ value }) => changed.current?.(value),
    });
    return () => editor.destroy();
  }, [start]);

  return <div ref={place} style={{ height: 320 }} />;
}
```

```tsx
<CalcEditor start={'price = €12.50\nprice * 3'} onChange={text => save(text)} />
```

## Vue

```vue
<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import { createEngine } from '@calcdown/core';
import { createEditor, type Editor } from '@calcdown/editor';
import '@calcdown/editor/style.css';

const props = defineProps<{ start: string }>();
const emit = defineEmits<{ change: [text: string] }>();
const place = useTemplateRef('place');
let editor: Editor | undefined;

onMounted(() => {
  editor = createEditor(place.value!, {
    engine: createEngine({ locale: 'en-US' }),
    value: props.start,
    label: 'Notes',
    onChange: ({ value }) => emit('change', value),
  });
});
watch(() => props.start, start => {
  if (editor) editor.value = start;
});
onBeforeUnmount(() => editor?.destroy());
</script>

<template>
  <div ref="place" style="height: 320px"></div>
</template>
```

```vue
<CalcEditor :start="'price = €12.50\nprice * 3'" @change="save" />
```

Keep the editor out of `ref()` and `reactive()`. Vue would wrap it in a proxy, and it does not need one.

## Svelte

For Svelte 5:

```svelte
<script lang="ts">
  import { createEngine } from '@calcdown/core';
  import { createEditor } from '@calcdown/editor';
  import '@calcdown/editor/style.css';
  import { untrack } from 'svelte';

  let { start, onchange }: { start: string; onchange?: (text: string) => void } = $props();
  let place: HTMLDivElement;

  $effect(() => {
    const value = start;
    const editor = untrack(() => createEditor(place, {
      engine: createEngine({ locale: 'en-US' }),
      value,
      label: 'Notes',
      onChange: change => onchange?.(change.value),
    }));
    return () => editor.destroy();
  });
</script>

<div bind:this={place} style="height: 320px"></div>
```

```svelte
<CalcEditor start={'price = €12.50\nprice * 3'} onchange={save} />
```

## The text belongs to the editor

In all three, `start` is the text to begin with. Save what `onChange` gives you, but do not pass it back as `start`: that can load the text again after every key, and then you lose your place. Only change `start` to open another document.

`onChange` also runs once at the start.

## On a server

The engine works the same on a server, for example to calculate a saved document again:

```ts
import { createEngine } from '@calcdown/core';
import { html } from '@calcdown/core/html';

const engine = createEngine({ locale: 'en-US' });
const page = engine.run('price = €12.50\nprice * 3').render(html);
```

The editor needs a browser. The components above only make it when the page is on the screen, so they also work with server rendering.

## Next

- [Engine API](/reference/core/): read values and errors
- [Editor API](/reference/editor/): options, colors and keys for phones
- [Extend the engine](/reference/extend/): your own functions, charts and diagrams
