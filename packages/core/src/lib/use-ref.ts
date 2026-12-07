import { getHookStore } from './hook-engine.ts';

export function useRef<Value>(val: Value): { current: Value };
export function useRef<Value>(val?: Value): { current: Value | undefined };
export function useRef<Value>(val: Value): { current: Value } {
  const store = getHookStore();
  const { index } = store;

  if (index < store.hooks.length) {
    store.index++;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return store.hooks[index] as { current: Value };
  }

  const ref = { current: val };
  store.hooks[index] = ref;
  store.index++;
  return ref;
}
