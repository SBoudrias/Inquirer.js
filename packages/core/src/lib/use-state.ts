import { AsyncResource } from 'node:async_hooks';
import { getHookStore, handleChange } from './hook-engine.ts';

type NotFunction<T> = T extends (...args: never) => unknown ? never : T;

type Reducer<Value> = (currentValue: Value) => Value;

type SetState<Value> = (newValue: NotFunction<Value> | Reducer<Value>) => void;

type OptionalSetState<Value> = (newValue?: NotFunction<Value> | Reducer<Value>) => void;

type StateSlot<Value> = {
  value: Value;
  setState: SetState<Value>;
};

function isFactory<V>(value: NotFunction<V> | (() => V)): value is () => V {
  return typeof value === 'function';
}

function isReducer<Value>(
  value: NotFunction<Value> | Reducer<Value>,
): value is Reducer<Value> {
  return typeof value === 'function';
}

export function useState<Value>(
  defaultValue: NotFunction<Value> | (() => Value),
): [Value, SetState<Value>];
export function useState<Value>(
  defaultValue?: NotFunction<Value> | (() => Value),
): [Value | undefined, OptionalSetState<Value | undefined>];
export function useState<Value>(defaultValue: NotFunction<Value> | (() => Value)) {
  const store = getHookStore();
  const { index } = store;

  if (index < store.hooks.length) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const slot = store.hooks[index] as StateSlot<Value>;
    store.index++;
    return [slot.value, slot.setState];
  }

  const value = isFactory(defaultValue) ? defaultValue() : defaultValue;
  const slot: StateSlot<Value> = {
    value,
    setState: AsyncResource.bind(function setState(
      newValue: NotFunction<Value> | Reducer<Value>,
    ) {
      const currentValue = slot.value;
      const nextValue = isReducer(newValue) ? newValue(currentValue) : newValue;

      // Noop if the value is still the same.
      if (!Object.is(currentValue, nextValue)) {
        slot.value = nextValue;

        // Trigger re-render
        handleChange();
      }
    }),
  };

  store.hooks[index] = slot;
  store.index++;
  return [slot.value, slot.setState];
}
