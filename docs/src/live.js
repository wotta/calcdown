import { embed } from './embed.js';

// Turns the examples on a page into editors. The code for that is only loaded when an example comes close to the screen.
let loading, mermaidLoading, count = 0;
// The width of the text has to be right before the editor measures it. The font of the headings can come later.
// Always load it with a text: every file of the font has a space in it, so without one all languages are loaded.
const FONT = '17px "Source Sans 3 Variable"';

function loadMermaid() {
  return (mermaidLoading ??= new Promise((done, failed) => {
    const script = Object.assign(document.createElement('script'), { src: '/demo/mermaid.min.js', onerror: () => failed(new Error('Mermaid could not be loaded')) });
    script.onload = () => {
      const style = getComputedStyle(document.documentElement), color = name => style.getPropertyValue(`--wada-${name}`).trim();
      globalThis.mermaid.initialize({
        startOnLoad: false, suppressErrorRendering: true, theme: 'base', flowchart: { wrappingWidth: 240 }, gantt: { useWidth: 640 },
        themeVariables: {
          fontFamily: style.getPropertyValue('--calcdown-font'), primaryColor: color('soft'), primaryTextColor: color('slate'), primaryBorderColor: color('sienna'), lineColor: color('slate'),
          secondaryColor: color('turquoise-soft'), tertiaryColor: color('cinnamon-soft'), pie1: color('cinnamon'), pie2: color('turquoise'), pie3: color('slate-soft'), pie4: color('cinnamon-soft'), pieOpacity: '1', pieStrokeColor: '#fff', pieOuterStrokeColor: '#fff',
        },
      });
      done();
    };
    document.head.append(script);
  }));
}

function load() {
  return (loading ??= Promise.all([import('@calcdown/editor'), import('@calcdown/editor/keys'), import('@calcdown/core/html'), import('./engine.js'), document.fonts.load(FONT, 'a')])
    .then(([{ createEditor }, { createKeys }, { html }, { engineWith }]) => ({ createEditor, createKeys, html, engineWith })));
}

const screen = new IntersectionObserver(entries => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) {
    screen.unobserve(target);
    target.start();
  }
}, { rootMargin: '400px' });

customElements.define('calc-example', class extends HTMLElement {
  connectedCallback() { screen.observe(this); }
  async start() {
    const { createEditor, createKeys, html, engineWith } = await load();
    const place = this.querySelector('.example-editor'), output = this.querySelector('.example-output');
    let editor;
    const showOutput = () => { if (output && editor) output.innerHTML = embed(editor.document.render(html)); };
    const engine = engineWith({
      render: source => loadMermaid().then(() => globalThis.mermaid.render(`example-diagram-${count++}`, source)).then(({ svg }) => { setTimeout(showOutput, 50); return svg; }),
    });
    const holder = document.createElement('div');
    // The editor needs a height. Here that is all of its text, so it never scrolls by itself.
    holder.style.height = `${place.offsetHeight}px`;
    place.replaceChildren(holder);
    editor = createEditor(holder, { engine, value: this.dataset.code, label: 'Example', onChange: ({ value }) => { showOutput(); this.dispatchEvent(new CustomEvent('calculated', { detail: { value, document: editor?.document } })); } });
    const fit = () => { holder.style.height = editor.textarea.style.height; };
    new MutationObserver(fit).observe(editor.textarea, { attributes: true, attributeFilter: ['style'] });
    fit();
    showOutput();
    createKeys(editor);
    this.editor = editor;
    this.dispatchEvent(new CustomEvent('calculated', { detail: { value: editor.value, document: editor.document } }));
  }
});
