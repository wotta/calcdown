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
| `toggleComment()` | Puts `//` before the selected lines or takes it away. Also on Ctrl+/ and Cmd+/. |
| `destroy()` | Removes the editor |

Charts and diagrams are drawn next to the text when the engine has their extension. See [`@calcdown/core`](https://www.npmjs.com/package/@calcdown/core) for both. They are left out on screens narrower than 760 pixels.

## Styling

Set these variables on `.calcdown-editor`: `--calcdown-text`, `--calcdown-accent`, `--calcdown-name`, `--calcdown-number`, `--calcdown-string`, `--calcdown-result`, `--calcdown-background`.

Highlighting must not change the width of text. Use colors, not bold or another font size, or the results drift away from their line.

## Support

Chrome 111 or newer. Firefox, Safari and phones have not been tested yet.

[Changes per version](https://github.com/wotta/calcdown/blob/main/CHANGELOG.md) · MIT license
