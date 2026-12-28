import type { CalcDocument, Engine } from '@calcdown/core';
import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch } from 'vue';
import type { PropType } from 'vue';
import { mount, sizeOf } from './component.ts';
import type { ComponentOptions, Height, Mounted } from './component.ts';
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
    /** A number of pixels, or a size such as `50vh`. Without one the editor is about 13 lines high. */
    height: [Number, String] as PropType<Height>,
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
    return { place, editor, size: () => sizeOf(props.height) };
  },
  render() {
    return h('div', { ref: 'place', style: { height: this.size() } });
  },
});
