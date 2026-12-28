<script>
  import { untrack } from 'svelte';
  import { mount, sizeOf } from '../dist/component.js';

  let { value = $bindable(), locale, engine, label, keys, height, style, oncalculate, ...rest } = $props();
  let place, mounted;

  $effect(() => {
    mounted = untrack(() => mount(place, { value, locale, engine, label, keys }, {
      change: text => { value = text; },
      calculate: document => oncalculate?.(document),
    }));
    return () => {
      mounted.destroy();
      mounted = undefined;
    };
  });
  $effect(() => {
    const next = { value, locale, engine, label, keys };
    untrack(() => mounted.update(next));
  });

  /** The editor itself, once the component is on the page. */
  export function getEditor() {
    return mounted?.editor;
  }
</script>

<div {...rest} style={[height && `height: ${sizeOf(height)}`, style].filter(Boolean).join('; ') || undefined} bind:this={place}></div>
