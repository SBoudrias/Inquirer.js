import { getHookStore } from './hook-engine.ts';

export function useRef<Value>(val: Value): { current: Value };
export function useRef<Value>(val?: Value): { current: Value | undefined };
export function useRef<Value>(val: Value): { current: Value } {
  const store = getHookStore();
  const index = store.nextIndex();

  if (index < store.hooks.length) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return store.hooks[index] as { current: Value };
  }

  const ref = { current: val };
  store.hooks[index] = ref;
  return ref;
}
