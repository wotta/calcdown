<script>
  import { CalcEditor } from '../../svelte/index.js';
  let { start } = $props();
  // svelte-ignore state_referenced_locally
  let state = $state.raw(start), text = $state(state.text), total = $state(''), component = $state();
  window.app = {
    set({ text: next = text, ...rest }) { text = next; state = { ...state, ...rest }; },
    editor: () => component?.getEditor(),
  };
</script>

<output id="text">{text}</output><output id="total">{total}</output>
{#if state.isShown}
  <CalcEditor bind:this={component} bind:value={text} class="mine" locale={state.locale} engine={state.engine} label={state.label} keys={state.keys} height={state.height} style={state.style}
    oncalculate={document => { const result = document.get('total'); total = result?.ok ? result.text : '?'; }} />
{/if}
