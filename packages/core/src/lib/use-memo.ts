import { getHookStore } from './hook-engine.ts';

type MemoSlot<Value> = {
  value: Value;
  dependencies: ReadonlyArray<unknown>;
};

export function useMemo<Value>(
  fn: () => Value,
  dependencies: ReadonlyArray<unknown>,
): Value {
  const store = getHookStore();
  const { index } = store;

  if (index < store.hooks.length) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const prev = store.hooks[index] as MemoSlot<Value>;
    if (prev.dependencies.length === dependencies.length) {
      let unchanged = true;
      for (let i = 0; i < dependencies.length; i++) {
        if (prev.dependencies[i] !== dependencies[i]) {
          unchanged = false;
          break;
        }
      }
      if (unchanged) {
        store.index++;
        return prev.value;
      }
    }
  }

  const value = fn();
  store.hooks[index] = { value, dependencies };
  store.index++;
  return value;
}
