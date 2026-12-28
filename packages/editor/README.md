# @calcdown/editor

A text field for [Calcdown](https://www.npmjs.com/package/@calcdown/core) documents, with highlighting and live results. It is a normal `<textarea>`, so typing, selecting and undo work as people expect.

```sh
npm install @calcdown/core @calcdown/editor
```

```ts
import { createEngine } from '@calcdown/core';
import { createEditor } from '@calcdown/editor';
import '@calcdown/editor/style.css';

const editor = createEditor(document.querySelector('#notes')!, {
  engine: createEngine({ locale: 'nl-NL' }),
  value: 'price = €12,50\nprice * 3',
  label: 'Notes',
  onChange({ value, document }) {
    console.log(value, document.get('price'));
  },
});
```

The editor fills its parent, so give that element a height. Without one the editor is about 13 lines high, and scrolls.

## React, Vue and Svelte

There is a component for each. The text goes in and out like in any other field:

```tsx
import { CalcEditor } from '@calcdown/editor/react';
import '@calcdown/editor/style.css';

<CalcEditor value={text} onChange={setText} locale="en-US" />
```

```vue
<!-- import { CalcEditor } from '@calcdown/editor/vue' -->
<CalcEditor v-model="text" locale="en-US" />
```

```svelte
<!-- import { CalcEditor } from '@calcdown/editor/svelte' -->
<CalcEditor bind:value={text} locale="en-US" />
```

They work with React 18, Vue 3.3 and Svelte 5 or newer, and with server rendering. [All options](https://calcdown.woutervm.com/reference/install/)

## Without a framework: options and members

| Option | Meaning |
|---|---|
| `engine` | From `createEngine`. By default one with the language of the browser. |
| `value` | The text to start with |
| `label` | Name for screen readers |
| `onChange` | Called at the start and after every change, when everything is calculated. Gets `value`, `document` and `timing`. |

| Member | Meaning |
|---|---|
| `value` | Read or replace the text |
| `engine` | Assign another engine to change settings |
| `document` | The current document |
| `textarea` | The text field itself, for example to focus it |
| `reveal()` | Scrolls until the cursor is on the screen, for after a change from code |
| `toggleComment()` | Puts `//` before the selected lines or takes it away. Also on Ctrl+/ and Cmd+/. |
| `destroy()` | Removes the editor |

Charts and diagrams are drawn next to the text when the engine has their extension. See [`@calcdown/core`](https://www.npmjs.com/package/@calcdown/core) for both. They are left out on screens narrower than 760 pixels.

## Keys for phones

Signs such as `|` and `=` are hard to reach on a phone. This adds a bar above the keyboard, and is optional:

```ts
import { createKeys } from '@calcdown/editor/keys';

const keys = createKeys(editor);
```

- **Signs**, and the names in the document while someone types a formula.
- **`+`** adds a table, chart, diagram or function. Charts and diagrams are only there when the engine has their extension.
- **Next** goes to the next part of a function or the next cell of a table. After the last cell it adds a row, with the formulas of the row above.

It shows on touch screens while the text has the focus. Use `createKeys(editor, { show: 'always' })` to have it on other screens too, and `keys.destroy()` to remove it.

## Styling

Set these variables on `.calcdown-editor`: `--calcdown-text`, `--calcdown-accent`, `--calcdown-name`, `--calcdown-number`, `--calcdown-string`, `--calcdown-result`, `--calcdown-background`.

Highlighting must not change the width of text. Use colors, not bold or another font size, or the results drift away from their line.

## Support

Chrome 111 or newer. Firefox, Safari and phones have not been tested yet.

[Changes per version](https://github.com/wotta/calcdown/blob/main/CHANGELOG.md) · MIT license
