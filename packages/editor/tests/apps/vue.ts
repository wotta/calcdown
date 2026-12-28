import { createApp, defineComponent, h, reactive, ref } from 'vue';
import { CalcEditor } from '../../src/vue.ts';

export function start(place: HTMLElement, state: object): void {
  const all = reactive<any>({ ...state }), total = ref(''), editor = ref<InstanceType<typeof CalcEditor>>();
  Object.assign(window, { app: { set: (next: object) => Object.assign(all, next), editor: () => editor.value?.editor } });
  createApp(defineComponent(() => () => {
    const { isShown, text, ...rest } = all;
    return [h('output', { id: 'text' }, text), h('output', { id: 'total' }, total.value), isShown && h(CalcEditor, {
      ...rest, ref: editor, class: 'mine', modelValue: text, 'onUpdate:modelValue': (text: string) => { all.text = text; },
      onCalculate: document => { const result = document.get('total'); total.value = result?.ok ? result.text : '?'; },
    })];
  })).mount(place);
}
