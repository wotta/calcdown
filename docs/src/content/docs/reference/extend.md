---
title: "Add your own functions, units and charts"
description: "Give the Calcdown engine your own functions, units, exchange rates and variables, turn on charts and diagrams, or draw your own blocks."
sidebar:
  label: Extend the engine
---

## Charts and diagrams

Both are extensions, and off by default.

```ts
import { createEngine } from '@calcdown/core';
import { chart } from '@calcdown/core/chart';
import { mermaid } from '@calcdown/core/mermaid';

const engine = createEngine({ extensions: [chart(), mermaid()] });
```

`chart({ colors: ['#0055aa'] })` changes the colors.

Mermaid is not part of Calcdown, and is about 1 MB to download. Without it, HTML output has the text of a diagram in `<pre class="mermaid">`, for a page that loads Mermaid itself. The editor needs a function that draws:

```ts
import mermaidLibrary from 'mermaid';

mermaidLibrary.initialize({ startOnLoad: false, suppressErrorRendering: true });
let count = 0;
const diagrams = mermaid({
  render: source => mermaidLibrary.render(`diagram-${count++}`, source).then(drawing => drawing.svg),
});
const engine = createEngine({ extensions: [diagrams] });
```

Mermaid breaks long labels after 200 pixels. Pass `flowchart: { wrappingWidth: 240 }` to `initialize` for more room.

## Functions

```ts
const engine = createEngine({
  locale: 'en-US',
  functions: {
    SHIPPING: weight => {
      if (weight?.type !== 'quantity' || weight.unit !== 'kg') throw new Error('give a weight in kg');
      return { type: 'money', value: Number(weight.value) > 2 ? 6.95 : 3.95, currency: 'EUR' };
    },
    SOM: 'SUM', // another name for an existing function
  },
});

engine.evaluate('SHIPPING(3 kg)'); // €6.95
```

- Functions get and return plain data. Return a number, text, boolean, or an object with a `type`.
- An error you throw is shown to the user.
- Functions must always give the same result for the same arguments, because results are reused.

## Units

```ts
createEngine({ units: { 'piece, pieces': null, 'box, boxes': '24 piece' } });
```

`null` starts a new kind of unit. The others say how much they are.

## Rates

The same value in each currency. With these, amounts in euros and dollars can be added up.

```ts
createEngine({ rates: { EUR: 1, USD: '1.08' } });
```

## Variables

```ts
createEngine({ variables: { vat: '21%', price: '€12.50' } });
```

Formulas in settings always use a decimal point, whatever the `locale`.

## Your own blocks

A block draws a code block with a name that you choose:

```ts
import { createEngine, type Extension } from '@calcdown/core';

const progress: Extension = {
  blocks: {
    progress: {
      render({ entries }) {
        const [first] = entries, value = first?.result?.ok ? first.result.value : null;
        if (value?.type !== 'percent') throw new Error('Give a percentage');
        return { html: `<progress max="100" value="${Number(value.value)}"></progress>`, markdown: `${value.value}%` };
      },
    },
  },
};

const engine = createEngine({ extensions: [progress] });
```

:::caution
The HTML is used as it is, so escape any text that comes from the document.
:::

For text in another language, set `inline: true`. Formulas are then only between `{{ }}`, and `render` gets `lines`, each with its `text` and `formulas`. Return a promise as `pending` when a drawing takes time. The editor draws again when it is done.

## Next

- [Engine API](/reference/core/): run documents and read their values
- [Outputs](/reference/outputs/): what your additions become in a file
