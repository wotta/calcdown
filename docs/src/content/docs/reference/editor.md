---
title: "Editor API: @calcdown/editor"
description: "Put a plain text field with highlighting and live results in any web page. No framework needed, with extra keys for phones."
sidebar:
  label: Editor
---

`@calcdown/editor` is the editor you see on these pages. It is a normal `<textarea>` with highlighting and results, so typing, selecting and undo work as people expect. It needs no framework, and has components for React, Vue and Svelte.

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

Using React, Vue or Svelte? There is [a component for each](/reference/install/).

The editor fills its parent, so give that element a height. Without one the editor is about 13 lines high, and scrolls.

## Options

| Option | Meaning |
|---|---|
| `engine` | From `createEngine`. By default one with the language of the browser. |
| `value` | The text to start with |
| `label` | Name for screen readers |
| `onChange` | Called at the start and after every change, when everything is calculated. Gets `value`, `document` and `timing`. |

## Members

| Member | Meaning |
|---|---|
| `value` | Read or replace the text |
| `engine` | Assign another engine to change settings |
| `document` | The current [document](/reference/core/#documents) |
| `textarea` | The text field itself, for example to focus it |
| `reveal()` | Scrolls until the cursor is on the screen, for after a change from code |
| `toggleComment()` | Puts `//` before the selected lines or takes it away |
| `destroy()` | Removes the editor |

Charts and diagrams are drawn next to the text when the engine has [their extension](/reference/extend/#charts-and-diagrams). They are left out on screens narrower than 760 pixels.

## Keys for phones

Signs such as `|` and `=` are hard to reach on a phone. This adds a bar above the keyboard:

```ts
import { createKeys } from '@calcdown/editor/keys';

const keys = createKeys(editor);
```

- **Signs**, and the names in the document while someone types a formula.
- **`+`** adds a table, chart, diagram or function.
- **Next** goes to the next part of a function or the next cell of a table. After the last cell it adds a row, with the formulas of the row above.

It shows on touch screens while the text has the focus. Use `createKeys(editor, { show: 'always' })` to have it on other screens too, and `keys.destroy()` to remove it.

## Styling

Set these variables on `.calcdown-editor`: `--calcdown-text`, `--calcdown-accent`, `--calcdown-name`, `--calcdown-number`, `--calcdown-string`, `--calcdown-result`, `--calcdown-background`.

Highlighting must not change the width of text. Use colors, not bold or another font size, or the results drift away from their line.

## Browsers

Tested in Chrome 111 or newer. Firefox and Safari have no automatic tests yet.

## Next

- [Engine API](/reference/core/): options and values
- [Extend the engine](/reference/extend/): your own functions in the editor
