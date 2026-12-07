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
    const slot = pointer.get();
    if (depsEqual(slot.dependencies, dependencies)) {
      return slot.value;
    }
    const value = fn();
    slot.value = value;
    slot.dependencies = dependencies;
    return value;
  }

  const value = fn();
  pointer.set({ value, dependencies });
  return value;
}
