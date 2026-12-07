import { depsEqual, getHookStore } from './hook-engine.ts';

type MemoSlot<Value> = {
  value: Value;
  dependencies: ReadonlyArray<unknown>;
};

export function useMemo<Value>(
  fn: () => Value,
  dependencies: ReadonlyArray<unknown>,
): Value {
  const store = getHookStore();
  const index = store.nextIndex();

  if (index < store.hooks.length) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const prev = store.hooks[index] as MemoSlot<Value>;
    if (depsEqual(prev.dependencies, dependencies)) {
      return prev.value;
    }
  }

  const value = fn();
  store.hooks[index] = { value, dependencies };
  return value;
}
