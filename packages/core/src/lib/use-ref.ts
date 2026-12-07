import { getPointer } from './hook-engine.ts';

export function useRef<Value>(val: Value): { current: Value };
export function useRef<Value>(val?: Value): { current: Value | undefined };
export function useRef<Value>(val: Value): { current: Value } {
  const pointer = getPointer<{ current: Value }>();

  if (pointer.initialized) {
    return pointer.get();
  }

  const ref = { current: val };
  pointer.set(ref);
  return ref;
}
