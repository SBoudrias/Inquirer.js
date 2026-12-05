import { Separator } from './Separator.ts';
import { useRef } from './use-ref.ts';
import { useState } from './use-state.ts';

const choiceKey = Symbol('inquirer.choiceKey');

export type Choice<Value> = {
  value: Value;
  name?: string;
  short?: string;
  description?: string;
  disabled?: boolean | string;
  type?: never;
};

type BaseChoiceData<Value> = {
  value: Value;
  name: string;
  short: string;
  disabled: boolean | string;
  description?: string;
};

export type NormalizedChoice<
  Value,
  Extra extends object = object,
> = BaseChoiceData<Value> &
  Extra & {
    /** Current positional index in the owning choice list (for pagination), or `-1`. */
    readonly index: number;
    /** Whether this choice may be selected (not disabled). */
    isSelectable: () => boolean;
    /** Next navigable choice in the owning list, respecting `loop`. */
    next: () => NormalizedChoice<Value, Extra>;
    /** Previous navigable choice in the owning list, respecting `loop`. */
    prev: () => NormalizedChoice<Value, Extra>;
    /** Make this choice the active item in the owning list. */
    setActive: () => void;
    /** Immutably merge `patch` into this choice inside the owning list. */
    update: (patch: Partial<BaseChoiceData<Value> & Extra>) => void;
  };

type BaseOptions<Value, Extra extends object> = {
  loop?: boolean;
  skipDisabled?: boolean;
  initialActive?: (
    choices: ReadonlyArray<NormalizedChoice<Value, Extra>>,
  ) => NormalizedChoice<Value, Extra> | undefined;
};

type ExtendOptions<
  InputChoice extends Choice<unknown>,
  Extra extends object,
> = BaseOptions<InputChoice['value'], Extra> & {
  extend: (
    choice: BaseChoiceData<InputChoice['value']>,
    raw: InputChoice | undefined,
    index: number,
  ) => Extra;
};

type ChoiceListHandle<Value, Extra extends object> = {
  /** Full display list (choices + separators), ready for `usePagination`. */
  items: ReadonlyArray<NormalizedChoice<Value, Extra> | Separator>;
  /** Non-separator choices only, iterable for loops (`for (const choice of choices)`) and digit lookup. */
  choices: ReadonlyArray<NormalizedChoice<Value, Extra>>;
  /** Live active choice Proxy, or `undefined` if no navigable choice exists. */
  active: NormalizedChoice<Value, Extra> | undefined;
};

type ListContext<Value, Extra extends object> = {
  items: ReadonlyArray<NormalizedChoice<Value, Extra> | Separator>;
  indexByKey: Map<symbol, number>;
  targetByKey: Map<symbol, BaseChoiceData<Value> & Extra>;
  proxyByKey: Map<symbol, NormalizedChoice<Value, Extra>>;
  loop: boolean;
  skipDisabled: boolean;
  setActiveByKey: (key: symbol) => void;
  updateByKey: (key: symbol, patch: Partial<BaseChoiceData<Value> & Extra>) => void;
};

function isChoiceObject<Value, C extends { value: Value }>(
  choice: Value | C,
): choice is C {
  return typeof choice === 'object' && choice !== null && 'value' in choice;
}

function toBaseData<Value, C extends Choice<Value>>(
  input: Value | C,
): { data: BaseChoiceData<Value>; raw: C | undefined } {
  if (!isChoiceObject<Value, C>(input)) {
    const name = String(input);
    return {
      data: {
        value: input,
        name,
        short: name,
        disabled: false,
      },
      raw: undefined,
    };
  }

  const name = input.name ?? String(input.value);
  const data: BaseChoiceData<Value> = {
    value: input.value,
    name,
    short: input.short ?? name,
    disabled: input.disabled ?? false,
  };

  if (input.description) {
    data.description = input.description;
  }

  return { data, raw: input };
}

function getChoiceKey(item: object): symbol | undefined {
  const value: unknown = Reflect.get(item, choiceKey);
  return typeof value === 'symbol' ? value : undefined;
}

function stepFrom<Value, Extra extends object>(
  ctx: ListContext<Value, Extra>,
  id: symbol,
  direction: -1 | 1,
): NormalizedChoice<Value, Extra> {
  const { items, indexByKey, proxyByKey, loop, skipDisabled } = ctx;
  const current = indexByKey.get(id) ?? -1;
  const fallback = proxyByKey.get(id)!;
  const { length } = items;
  if (length === 0 || current === -1) return fallback;

  const canLand = (
    item: NormalizedChoice<Value, Extra> | Separator | undefined,
  ): item is NormalizedChoice<Value, Extra> =>
    item != null &&
    !Separator.isSeparator(item) &&
    (!skipDisabled || item.isSelectable());

  if (loop) {
    let next = (((current + direction) % length) + length) % length;
    for (let i = 0; i < length; i++) {
      const candidate = items[next];
      if (canLand(candidate)) return candidate;
      next = (((next + direction) % length) + length) % length;
    }
    return fallback;
  }

  for (let next = current + direction; next >= 0 && next < length; next += direction) {
    const candidate = items[next];
    if (canLand(candidate)) return candidate;
  }

  return fallback;
}

/**
 * Wrap a plain normalized choice data object in a read-only Proxy.
 *
 * - `Object.keys`, `Object.getOwnPropertySymbols`, `JSON.stringify`, and
 *   Vitest `toEqual` see only the plain underlying data target.
 * - `get` serves virtual members (`index`, `isSelectable`, `next`, `prev`,
 *   `setActive`, `update`) and reads live data from the registry.
 * - `set`, `defineProperty`, and `deleteProperty` reject direct mutation.
 */
function createChoiceProxy<Value, Extra extends object>(
  id: symbol,
  target: BaseChoiceData<Value> & Extra,
  ctxRef: { current: ListContext<Value, Extra> },
): NormalizedChoice<Value, Extra> {
  const liveTarget = (): BaseChoiceData<Value> & Extra =>
    ctxRef.current.targetByKey.get(id) ?? target;

  const isSelectable = (): boolean => !liveTarget().disabled;
  const next = (): NormalizedChoice<Value, Extra> => stepFrom(ctxRef.current, id, 1);
  const prev = (): NormalizedChoice<Value, Extra> => stepFrom(ctxRef.current, id, -1);
  const setActive = (): void => {
    ctxRef.current.setActiveByKey(id);
  };
  const update = (patch: Partial<BaseChoiceData<Value> & Extra>): void => {
    ctxRef.current.updateByKey(id, patch);
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return new Proxy(target, {
    get(_t, prop, receiver) {
      if (prop === choiceKey) return id;
      if (prop === 'index') return ctxRef.current.indexByKey.get(id) ?? -1;
      if (prop === 'isSelectable') return isSelectable;
      if (prop === 'next') return next;
      if (prop === 'prev') return prev;
      if (prop === 'setActive') return setActive;
      if (prop === 'update') return update;
      return Reflect.get(liveTarget(), prop, receiver);
    },
    set() {
      throw new TypeError(
        'Choices are read-only; use choice.update(patch) to modify a choice.',
      );
    },
    defineProperty() {
      throw new TypeError(
        'Choices are read-only; use choice.update(patch) to modify a choice.',
      );
    },
    deleteProperty() {
      throw new TypeError(
        'Choices are read-only; use choice.update(patch) to modify a choice.',
      );
    },
  }) as unknown as NormalizedChoice<Value, Extra>;
}

/**
 * Single entry point for list prompts: normalizes raw config choices behind
 * the hook, wraps each choice in a read-only Proxy exposing fluent navigation
 * (`active.next().setActive()`, `active.prev().setActive()`, `active.index`,
 * `active.isSelectable()`, `choice.update(patch)`), and returns only
 * `{ items, choices, active }`.
 */
export function useChoiceList<InputChoice extends Choice<unknown>, Extra extends object>(
  choices: ReadonlyArray<
    NoInfer<InputChoice['value']> | NoInfer<InputChoice> | Separator
  >,
  options: ExtendOptions<InputChoice, Extra>,
): ChoiceListHandle<InputChoice['value'], Extra>;
export function useChoiceList<Value>(
  choices: ReadonlyArray<Value | Choice<Value> | Separator>,
  options?: BaseOptions<Value, object>,
): ChoiceListHandle<Value, object>;
export function useChoiceList<
  InputChoice extends Choice<unknown>,
  Extra extends object = object,
>(
  rawChoices: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>,
  options?: BaseOptions<InputChoice['value'], Extra> & {
    extend?: (
      choice: BaseChoiceData<InputChoice['value']>,
      raw: InputChoice | undefined,
      index: number,
    ) => Extra;
  },
): ChoiceListHandle<InputChoice['value'], Extra> {
  type Value = InputChoice['value'];
  type Data = BaseChoiceData<Value> & Extra;
  type Entry = { id: symbol; data: Data; proxy: NormalizedChoice<Value, Extra> };

  const loop = options?.loop ?? true;
  const skipDisabled = options?.skipDisabled ?? false;
  const extend = options?.extend;

  const ctxRef = useRef<ListContext<Value, Extra>>({
    items: [],
    indexByKey: new Map(),
    targetByKey: new Map(),
    proxyByKey: new Map(),
    loop,
    skipDisabled,
    setActiveByKey: () => {},
    updateByKey: () => {},
  });

  const normalizeAll = (
    input: ReadonlyArray<Value | InputChoice | Separator>,
  ): Array<Entry | Separator> => {
    let index = 0;
    return input.map((item) => {
      if (Separator.isSeparator(item)) return item;
      const { data: base, raw } = toBaseData<Value, InputChoice>(item);
      const currentIndex = index++;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const data = (
        extend ? { ...base, ...extend(base, raw, currentIndex) } : base
      ) as Data;
      const id = Symbol('choice');
      const proxy = createChoiceProxy(id, data, ctxRef);
      return { id, data, proxy };
    });
  };

  const [state, setState] = useState<{
    source: ReadonlyArray<Value | InputChoice | Separator>;
    entries: ReadonlyArray<Entry | Separator>;
  }>(() => ({
    source: rawChoices,
    entries: normalizeAll(rawChoices),
  }));

  let entries = state.entries;
  if (state.source !== rawChoices) {
    entries = normalizeAll(rawChoices);
    setState({ source: rawChoices, entries });
  }

  const items: Array<NormalizedChoice<Value, Extra> | Separator> = [];
  const choices: Array<NormalizedChoice<Value, Extra>> = [];
  const indexByKey = new Map<symbol, number>();
  const targetByKey = new Map<symbol, Data>();
  const proxyByKey = new Map<symbol, NormalizedChoice<Value, Extra>>();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (Separator.isSeparator(entry)) {
      items.push(entry);
    } else {
      items.push(entry.proxy);
      choices.push(entry.proxy);
      indexByKey.set(entry.id, i);
      targetByKey.set(entry.id, entry.data);
      proxyByKey.set(entry.id, entry.proxy);
    }
  }

  const canLand = (item: NormalizedChoice<Value, Extra>): boolean =>
    !skipDisabled || item.isSelectable();

  const [activeKey, setActiveKey] = useState<symbol | undefined>(() => {
    const picked = options?.initialActive?.(choices);
    const initial = picked ?? choices.find(canLand);
    return initial ? getChoiceKey(initial) : undefined;
  });

  ctxRef.current = {
    items,
    indexByKey,
    targetByKey,
    proxyByKey,
    loop,
    skipDisabled,
    setActiveByKey: (key: symbol) => {
      setActiveKey(key);
    },
    updateByKey: (key: symbol, patch: Partial<Data>) => {
      const currentData = ctxRef.current.targetByKey.get(key);
      if (!currentData) return;

      const nextData: Data = { ...currentData, ...patch };
      const nextProxy = createChoiceProxy(key, nextData, ctxRef);
      // Update registry maps synchronously so subsequent reads/updates within
      // the same loop or keypress handler observe the latest state immediately.
      ctxRef.current.targetByKey.set(key, nextData);
      ctxRef.current.proxyByKey.set(key, nextProxy);

      setState((prev) => ({
        source: prev.source,
        entries: prev.entries.map((entry) =>
          !Separator.isSeparator(entry) && entry.id === key
            ? { id: key, data: nextData, proxy: nextProxy }
            : entry,
        ),
      }));
    },
  };

  const active =
    (activeKey ? proxyByKey.get(activeKey) : undefined) ?? choices.find(canLand);

  return { items, choices, active };
}
