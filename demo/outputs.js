// Loaded after the editor, so the first results do not have to wait for this.
import { chart } from '@calcdown/core/chart';
import { mermaid } from '@calcdown/core/mermaid';
import { csv } from '@calcdown/core/csv';
import { html } from '@calcdown/core/html';
import { json } from '@calcdown/core/json';
import { markdown } from '@calcdown/core/markdown';
import { xlsx } from '@calcdown/core/xlsx';

globalThis.calcdownOutputs = { chart, csv, html, json, markdown, mermaid, xlsx };
dispatchEvent(new Event('calcdown-outputs'));
