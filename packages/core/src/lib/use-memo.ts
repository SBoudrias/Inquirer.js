import { depsEqual, getPointer } from './hook-engine.ts';

type MemoSlot<Value> = {
  value: Value;
  dependencies: ReadonlyArray<unknown>;
};

export function useMemo<Value>(
  fn: () => Value,
  dependencies: ReadonlyArray<unknown>,
): Value {
  const pointer = getPointer<MemoSlot<Value>>();

  if (pointer.initialized) {
    const prev = pointer.get();
    if (depsEqual(prev.dependencies, dependencies)) {
      return prev.value;
    }
  }

  const value = fn();
  pointer.set({ value, dependencies });
  return value;
}
