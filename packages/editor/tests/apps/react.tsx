import { StrictMode, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CalcEditor } from '../../src/react.ts';
import type { Editor } from '../../src/index.ts';

function App({ start }: { start: any }) {
  const [state, setState] = useState(start), [total, setTotal] = useState(''), editor = useRef<Editor>(null);
  Object.assign(window, { app: { set: (next: object) => flushSync(() => setState((state: any) => ({ ...state, ...next }))), editor: () => editor.current } });
  const { isShown, text, ...rest } = state;
  return <>
    <output id="text">{text}</output><output id="total">{total}</output>
    {isShown && <CalcEditor {...rest} ref={editor} className="mine" value={text} onChange={text => setState((state: any) => ({ ...state, text }))}
      onCalculate={document => { const total = document.get('total'); setTotal(total?.ok ? total.text : '?'); }} />}
  </>;
}
export const start = (place: HTMLElement, state: object) => createRoot(place).render(<StrictMode><App start={state} /></StrictMode>);
