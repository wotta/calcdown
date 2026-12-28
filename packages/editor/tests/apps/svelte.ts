import { mount } from 'svelte';
// @ts-ignore: only esbuild knows this file.
import App from './App.svelte';

export const start = (target: HTMLElement, start: object): void => { mount(App, { target, props: { start } }); };
