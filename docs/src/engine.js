import { createEngine } from '@calcdown/core';
import { chart } from '@calcdown/core/chart';
import { mermaid } from '@calcdown/core/mermaid';

/** The same settings for the build and the browser, so both show the same results. */
export const engineWith = mermaidOptions => createEngine({ locale: 'en-US', extensions: [chart(), mermaid(mermaidOptions)] });
