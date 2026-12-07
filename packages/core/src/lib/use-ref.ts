import { getPointer } from './hook-engine.ts';

export function useRef<Value>(val: Value): { current: Value };
export function useRef<Value>(val?: Value): { current: Value | undefined };
export function useRef<Value>(val: Value): { current: Value } {
  const pointer = getPointer<{ current: Value }>();
  return pointer.initialized ? pointer.get() : pointer.set({ current: val });
}
