import { Separator } from '../Separator.ts';
import { useMemo } from '../use-memo.ts';
import { useRef } from '../use-ref.ts';
import { useState } from '../use-state.ts';
import { usePagination } from './use-pagination.ts';

const choiceSlotKey = Symbol('inquirer.choiceSlot');

export type Choice<Value> = {
  value: Value;
  name?: string;
  short?: string;
  description?: string;
  disabled?: boolean | string;
  type?: never;
};

/**
 * Pure normalized choice data with no Proxy wrapper or list-mutation methods.
 * Extend with intersection types (`NormalizedChoice<Value> & { ... }`), matching
 * `Choice<Value> & { ... }`. Returned by `choice.toData()` for passing safely
 * to user callbacks such as `validate()` and `renderSelectedChoices()`.
 */
export type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  short: string;
  disabled: boolean | string;
  description?: string;
};

type ChoiceData<Value, Extra extends object = object> = NormalizedChoice<Value> & Extra;

/**
 * Read-only Proxy handle around a `NormalizedChoice` owned by `useListPrompt`.
 * Enumeration (`Object.keys`, `JSON.stringify`, `toEqual`) exposes only the
 * underlying plain data; property reads also serve fluent navigation and
 * update methods.
 */
export type ListChoice<Value, Extra extends object = object> = ChoiceData<
  Value,
  Extra
> & {
  /** Whether this choice may be selected (not disabled). */
  isSelectable: () => boolean;
  /** Next navigable choice in the owning list, respecting `loop`. */
  next: () => ListChoice<Value, Extra>;
  /** Previous navigable choice in the owning list, respecting `loop`. */
  prev: () => ListChoice<Value, Extra>;
  /** Make this choice the active item in the owning list; a disabled choice stays inactive. */
  setActive: () => void;
  /** Immutably merge `patch` into this choice inside the owning list. */
  update: (patch: Partial<ChoiceData<Value, Extra>>) => void;
  /** Return a fresh plain data copy without Proxy wrappers or methods. */
  toData: () => ChoiceData<Value, Extra>;
};

export type RenderItemLayout<Value, Extra extends object = object> = {
  item: ListChoice<Value, Extra> | Separator;
  /** 0-based index in the full display list (including separators). */
  index: number;
  /** 0-based index among non-separator choices, or `-1` for a separator. */
  choiceIndex: number;
  isActive: boolean;
};

type BaseOptions<Value, Extra extends object> = {
  pageSize?: number;
  loop?: boolean;
  /**
   * Pick the initial active choice on mount and whenever `choices` changes
   * reference. Falls back to the first selectable choice if `undefined` or
   * disabled.
   */
  initialActive?: (
    choices: ReadonlyArray<ListChoice<Value, Extra>>,
  ) => ListChoice<Value, Extra> | undefined;
  renderItem: (layout: RenderItemLayout<Value, Extra>) => string;
};

type ExtendOptions<
  InputChoice extends Choice<unknown>,
  Extra extends object,
> = BaseOptions<InputChoice['value'], Extra> & {
  choices: ReadonlyArray<
    NoInfer<InputChoice['value']> | NoInfer<InputChoice> | Separator
  >;
  extend: (
    choice: NormalizedChoice<InputChoice['value']>,
    raw: InputChoice | undefined,
    index: number,
  ) => Extra;
};

type PlainOptions<Value> = BaseOptions<Value, object> & {
  choices: ReadonlyArray<Value | Choice<Value> | Separator>;
};

type ListPromptHandle<Value, Extra extends object> = {
  /** Non-separator choices only, supporting `.forEach()`, `.filter()`, `.find()`, and digit lookup. */
  choices: ReadonlyArray<ListChoice<Value, Extra>>;
  /** Live active choice Proxy, or `undefined` if no navigable choice exists. */
  active: ListChoice<Value, Extra> | undefined;
  /** Paginated page string rendered around the active choice. */
  page: string;
};

type ListContext<Value, Extra extends object> = {
  store: ListStoreBase<Value, Extra> | undefined;
  loop: boolean;
  setActiveSlot: (slot: ChoiceSlot<Value, Extra>) => void;
  updateSlot: (
    slot: ChoiceSlot<Value, Extra>,
    patch: Partial<ChoiceData<Value, Extra>>,
  ) => void;
};

type ListStoreBase<Value, Extra extends object> = {
  ctx: ListContext<Value, Extra>;
  items: Array<ListChoice<Value, Extra> | Separator>;
  slots: Array<ChoiceSlot<Value, Extra> | undefined>;
  choices: Array<ListChoice<Value, Extra>>;
  choiceIndexByItemIndex: number[];
};

type ChoiceMethods<Value, Extra extends object> = {
  isSelectable: () => boolean;
  next: () => ListChoice<Value, Extra>;
  prev: () => ListChoice<Value, Extra>;
  setActive: () => void;
  update: (patch: Partial<ChoiceData<Value, Extra>>) => void;
  toData: () => ChoiceData<Value, Extra>;
};

type ChoiceSlot<Value, Extra extends object> = {
  store: ListStoreBase<Value, Extra>;
  index: number;
  data: ChoiceData<Value, Extra>;
  proxy: ListChoice<Value, Extra> | undefined;
  methods: ChoiceMethods<Value, Extra> | undefined;
};

type ChoiceProxyTarget = {
  [choiceSlotKey]: ChoiceSlot<unknown, object>;
};

function isChoiceObject<Value, C extends { value: Value }>(
  choice: Value | C,
): choice is C {
  return typeof choice === 'object' && choice !== null && 'value' in choice;
}

function toBaseData<Value>(input: Value | Choice<Value>): NormalizedChoice<Value> {
  if (!isChoiceObject<Value, Choice<Value>>(input)) {
    const name = String(input);
    return {
      value: input,
      name,
      short: name,
      disabled: false,
    };
  }

  const name = input.name ?? String(input.value);
  const data: NormalizedChoice<Value> = {
    value: input.value,
    name,
    short: input.short ?? name,
    disabled: input.disabled ?? false,
  };

  if (input.description) {
    data.description = input.description;
  }

  return data;
}

function getChoiceSlot<Value, Extra extends object>(
  item: ListChoice<Value, Extra>,
): ChoiceSlot<Value, Extra> | undefined {
  const value: unknown = Reflect.get(item, choiceSlotKey);
  if (typeof value === 'object' && value !== null) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return value as ChoiceSlot<Value, Extra>;
  }
  return undefined;
}

function sameElements(
  prev: ReadonlyArray<unknown>,
  next: ReadonlyArray<unknown>,
): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return false;
  }
  return true;
}

function findFirstSelectableSlot<Value, Extra extends object>(
  slots: ReadonlyArray<ChoiceSlot<Value, Extra> | undefined>,
): ChoiceSlot<Value, Extra> | undefined {
  for (const slot of slots) {
    if (slot !== undefined && !slot.data.disabled) {
      return slot;
    }
  }
  return undefined;
}

/**
 * The slot the cursor shows: the active one, or, when `update(patch)` has
 * disabled it in place, the next selectable choice after it, else the one
 * before it (`undefined` when none is left). It resolves once per render, so a
 * bulk `choices.forEach(...)` update lands on the settled list, and it leaves
 * `activeSlotRef` alone, so a choice enabled again gets the cursor back until
 * the user moves.
 */
function resolveActiveSlot<Value, Extra extends object>(
  slot: ChoiceSlot<Value, Extra> | undefined,
  store: ListStoreBase<Value, Extra>,
): ChoiceSlot<Value, Extra> | undefined {
  const { slots } = store;
  if (slot?.store !== store) return findFirstSelectableSlot(slots);
  if (!slot.data.disabled) return slot;
  return (
    findFirstSelectableSlot(slots.slice(slot.index + 1)) ??
    findFirstSelectableSlot(slots.slice(0, slot.index).toReversed())
  );
}

function stepFrom<Value, Extra extends object>(
  slot: ChoiceSlot<Value, Extra>,
  direction: -1 | 1,
): ListChoice<Value, Extra> {
  const { store, index: current } = slot;
  const fallback = slot.proxy!;
  const { slots, ctx } = store;
  if (ctx.store !== store) return fallback;

  const { length } = slots;
  if (length === 0) return fallback;

  if (ctx.loop) {
    let next = current + direction;
    if (next < 0) next = length - 1;
    else if (next >= length) next = 0;

    for (let i = 0; i < length; i++) {
      const candidate = slots[next];
      if (candidate !== undefined && !candidate.data.disabled) {
        return candidate.proxy!;
      }
      next += direction;
      if (next < 0) next = length - 1;
      else if (next >= length) next = 0;
    }
    return fallback;
  }

  for (let next = current + direction; next >= 0 && next < length; next += direction) {
    const candidate = slots[next];
    if (candidate !== undefined && !candidate.data.disabled) {
      return candidate.proxy!;
    }
  }

  return fallback;
}

function getChoiceMethods<Value, Extra extends object>(
  slot: ChoiceSlot<Value, Extra>,
): ChoiceMethods<Value, Extra> {
  let { methods } = slot;
  if (methods === undefined) {
    methods = {
      isSelectable: () => !slot.data.disabled,
      next: () => stepFrom(slot, 1),
      prev: () => stepFrom(slot, -1),
      setActive: () => {
        slot.store.ctx.setActiveSlot(slot);
      },
      update: (patch) => {
        slot.store.ctx.updateSlot(slot, patch);
      },
      toData: () => ({ ...slot.data }),
    };
    slot.methods = methods;
  }
  return methods;
}

const READONLY_ERROR =
  'Choices are read-only; use choice.update(patch) to modify a choice.';

/**
 * Shared read-only Proxy handler for all choice handles.
 *
 * - `Object.keys`, `Object.getOwnPropertySymbols`, `JSON.stringify`, and
 *   Vitest `toEqual` see only the plain underlying `slot.data`.
 * - `get` serves virtual members (`isSelectable`, `next`, `prev`,
 *   `setActive`, `update`, `toData`) lazily and reads live data from `slot.data`.
 * - `set`, `defineProperty`, and `deleteProperty` reject direct mutation.
 */
const choiceProxyHandler: ProxyHandler<ChoiceProxyTarget> = {
  get(target, prop, receiver): unknown {
    const slot = target[choiceSlotKey];
    if (prop === choiceSlotKey) return slot;
    if (
      prop === 'isSelectable' ||
      prop === 'next' ||
      prop === 'prev' ||
      prop === 'setActive' ||
      prop === 'update' ||
      prop === 'toData'
    ) {
      return getChoiceMethods(slot)[prop];
    }
    const value: unknown = Reflect.get(slot.data, prop, receiver);
    return value;
  },
  has(target, prop) {
    return prop in target[choiceSlotKey].data;
  },
  ownKeys(target) {
    return Reflect.ownKeys(target[choiceSlotKey].data);
  },
  getOwnPropertyDescriptor(target, prop) {
    return Reflect.getOwnPropertyDescriptor(target[choiceSlotKey].data, prop);
  },
  set() {
    throw new TypeError(READONLY_ERROR);
  },
  defineProperty() {
    throw new TypeError(READONLY_ERROR);
  },
  deleteProperty() {
    throw new TypeError(READONLY_ERROR);
  },
};

function createChoiceProxy<Value, Extra extends object>(
  store: ListStoreBase<Value, Extra>,
  index: number,
  data: ChoiceData<Value, Extra>,
): ChoiceSlot<Value, Extra> {
  const slot: ChoiceSlot<Value, Extra> = {
    store,
    index,
    data,
    proxy: undefined,
    methods: undefined,
  };
  // Plain object literal keeps `Object.getPrototypeOf(proxy) === Object.prototype`,
  // while storing internal metadata under a non-colliding configurable symbol.
  const target: ChoiceProxyTarget = {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    [choiceSlotKey]: slot as unknown as ChoiceSlot<unknown, object>,
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  slot.proxy = new Proxy(target, choiceProxyHandler) as unknown as ListChoice<
    Value,
    Extra
  >;
  return slot;
}

type ListStore<InputChoice extends Choice<unknown>, Extra extends object> = ListStoreBase<
  InputChoice['value'],
  Extra
> & {
  source: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>;
};

type BuildChoiceData<InputChoice extends Choice<unknown>, Extra extends object> = (
  base: NormalizedChoice<InputChoice['value']>,
  raw: InputChoice | undefined,
  index: number,
) => ChoiceData<InputChoice['value'], Extra>;

function identityChoiceData<Value>(base: NormalizedChoice<Value>): ChoiceData<Value> {
  return base;
}

function buildListStore<InputChoice extends Choice<unknown>, Extra extends object>(
  input: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>,
  ctx: ListContext<InputChoice['value'], Extra>,
  buildData: BuildChoiceData<InputChoice, Extra>,
): ListStore<InputChoice, Extra> {
  type Value = InputChoice['value'];

  const items: Array<ListChoice<Value, Extra> | Separator> = [];
  const slots: Array<ChoiceSlot<Value, Extra> | undefined> = [];
  const choices: Array<ListChoice<Value, Extra>> = [];
  const choiceIndexByItemIndex: number[] = [];

  const store: ListStore<InputChoice, Extra> = {
    source: input,
    ctx,
    items,
    slots,
    choices,
    choiceIndexByItemIndex,
  };

  for (let i = 0; i < input.length; i++) {
    const rawItem = input[i]!;
    if (Separator.isSeparator(rawItem)) {
      items.push(rawItem);
      slots.push(undefined);
      choiceIndexByItemIndex.push(-1);
    } else {
      const base = toBaseData<Value>(rawItem);
      const raw = isChoiceObject<Value, InputChoice>(rawItem) ? rawItem : undefined;
      const choiceIndex = choices.length;
      const data = buildData(base, raw, choiceIndex);
      const slot = createChoiceProxy(store, i, data);
      const proxy = slot.proxy!;
      items.push(proxy);
      slots.push(slot);
      choiceIndexByItemIndex.push(choiceIndex);
      choices.push(proxy);
    }
  }

  return store;
}

/**
 * Pick the store for this render: reuse it for the same `choices` reference,
 * refresh it in place for an element-equal batch, or rebuild it.
 */
function resolveStore<InputChoice extends Choice<unknown>, Extra extends object>(
  prevStore: ListStore<InputChoice, Extra> | undefined,
  rawChoices: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>,
  ctx: ListContext<InputChoice['value'], Extra>,
  buildData: BuildChoiceData<InputChoice, Extra>,
): ListStore<InputChoice, Extra> {
  type Value = InputChoice['value'];

  if (prevStore?.source === rawChoices) {
    return prevStore;
  }
  if (prevStore === undefined || !sameElements(prevStore.source, rawChoices)) {
    return buildListStore(rawChoices, ctx, buildData);
  }

  // Element-equal batch: keep the built store (no proxy rebuild) but
  // track the new reference, so later re-renders of the same batch do
  // not mistake themselves for a new batch.
  prevStore.source = rawChoices;
  // The same choice object may have been mutated since the last batch
  // (e.g. a search source that reuses its choices and flips `disabled`),
  // so re-read every slot's data like a rebuild would.
  for (const slot of prevStore.slots) {
    if (slot === undefined) continue;
    const rawItem = rawChoices[slot.index];
    if (Separator.isSeparator(rawItem)) continue;
    slot.data = buildData(
      toBaseData<Value>(rawItem),
      isChoiceObject<Value, InputChoice>(rawItem) ? rawItem : undefined,
      prevStore.choiceIndexByItemIndex[slot.index]!,
    );
  }
  return prevStore;
}

function useListPromptInternal<InputChoice extends Choice<unknown>, Extra extends object>(
  options: BaseOptions<InputChoice['value'], Extra> & {
    choices: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>;
  },
  buildData: BuildChoiceData<InputChoice, Extra>,
): ListPromptHandle<InputChoice['value'], Extra> {
  type Value = InputChoice['value'];
  type Data = ChoiceData<Value, Extra>;

  const { choices: rawChoices, pageSize = 7, loop = true, renderItem } = options;

  const [, setRevision] = useState(0);
  const storeRef = useRef<ListStore<InputChoice, Extra>>();
  const activeSlotRef = useRef<ChoiceSlot<Value, Extra> | undefined>();
  const ctx = useMemo<ListContext<Value, Extra>>(() => {
    const context: ListContext<Value, Extra> = {
      store: undefined,
      loop,
      setActiveSlot: (slot) => {
        if (slot.store !== context.store || slot.data.disabled) return;
        if (activeSlotRef.current !== slot) {
          activeSlotRef.current = slot;
          setRevision((r) => r + 1);
        }
      },
      updateSlot: (slot, patch: Partial<Data>) => {
        if (slot.store !== context.store) return;

        // Replace `slot.data` in O(1); the shared Proxy traps read live state
        // from `slot.data`, so bulk `choices.forEach(...)` updates allocate zero
        // new Proxies or arrays and observe the latest state synchronously.
        slot.data = { ...slot.data, ...patch };
        setRevision((r) => r + 1);
      },
    };
    return context;
  }, []);

  const prevStore = storeRef.current;
  const isNewBatch = prevStore === undefined || prevStore.source !== rawChoices;
  const store = resolveStore(prevStore, rawChoices, ctx, buildData);
  storeRef.current = store;
  ctx.store = store;
  ctx.loop = loop;

  const { items, choices, choiceIndexByItemIndex } = store;

  // A new choices reference is a new batch even when its elements are
  // equal: the list store is reused, but `initialActive` still runs so
  // a fresh batch resets the cursor.
  if (isNewBatch) {
    const picked = options.initialActive?.(store.choices);
    activeSlotRef.current = picked?.isSelectable()
      ? getChoiceSlot(picked)
      : findFirstSelectableSlot(store.slots);
  }

  const resolvedSlot = resolveActiveSlot(activeSlotRef.current, store);
  const active = resolvedSlot?.proxy;
  const activeIndex = resolvedSlot ? resolvedSlot.index : -1;

  const page = usePagination({
    items,
    active: activeIndex,
    pageSize,
    loop,
    renderItem({ item, index, isActive }) {
      return renderItem({
        item,
        index,
        choiceIndex: choiceIndexByItemIndex[index] ?? -1,
        isActive,
      });
    },
  });

  return { choices, active, page };
}

/**
 * Unified list-prompt hook combining choice normalization, identity-based
 * navigation, read-only Proxy handles, and viewport pagination.
 *
 * Normalizes raw config choices behind the hook, exposes fluent navigation
 * (`active.next().setActive()`, `active.prev().setActive()`,
 * `active.isSelectable()`, `choice.update(patch)`, `choice.toData()`), renders
 * the paginated window via `renderItem`, and returns `{ choices, active, page }`.
 *
 * Hook ordering note: `renderItem` runs synchronously inside `useListPrompt`
 * while computing `page`, so any state (`useState`, `makeTheme`, etc.) read by
 * `renderItem` must be declared before calling `useListPrompt`.
 */
export function useListPrompt<InputChoice extends Choice<unknown>, Extra extends object>(
  options: ExtendOptions<InputChoice, Extra>,
): ListPromptHandle<InputChoice['value'], Extra>;
export function useListPrompt<Value>(
  options: PlainOptions<Value>,
): ListPromptHandle<Value, object>;
export function useListPrompt<
  InputChoice extends Choice<unknown>,
  Extra extends object = object,
>(
  options: ExtendOptions<InputChoice, Extra> | PlainOptions<InputChoice['value']>,
):
  | ListPromptHandle<InputChoice['value'], Extra>
  | ListPromptHandle<InputChoice['value'], object> {
  if ('extend' in options) {
    const { extend } = options;
    return useListPromptInternal(options, (base, raw, index) => ({
      ...base,
      ...extend(base, raw, index),
    }));
  }

  return useListPromptInternal<Choice<InputChoice['value']>, object>(
    options,
    identityChoiceData,
  );
}
