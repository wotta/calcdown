import type { CalcDocument, Engine } from '@calcdown/core';
import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch } from 'vue';
import type { PropType } from 'vue';
import { mount } from './component.ts';
import type { ComponentOptions, Mounted } from './component.ts';
import type { Editor } from './index.ts';

/** A text field that calculates. Use `v-model` for the text. A template ref has the editor itself as `editor`. */
export const CalcEditor = defineComponent({
  name: 'CalcEditor',
  props: {
    modelValue: String,
    locale: String,
    engine: Object as PropType<Engine>,
    label: String,
    keys: [Boolean, String] as PropType<boolean | 'always'>,
  },
  emits: {
    'update:modelValue': (_value: string) => true,
    calculate: (_document: CalcDocument) => true,
  },
  setup(props, { emit }) {
    const place = shallowRef<HTMLElement>(), editor = shallowRef<Editor>();
    let mounted: Mounted | undefined;
    const options = (): ComponentOptions => ({ value: props.modelValue, locale: props.locale, engine: toRaw(props.engine), label: props.label, keys: props.keys });
    onMounted(() => {
      mounted = mount(place.value!, options(), {
        change: value => emit('update:modelValue', value),
        calculate: document => emit('calculate', document),
      });
      editor.value = mounted.editor;
    });
    watch(options, next => mounted?.update(next), { flush: 'post' });
    onBeforeUnmount(() => {
      mounted?.destroy();
      mounted = editor.value = undefined;
    });
    return { place, editor };
  },
  render: () => h('div', { ref: 'place' }),
});
