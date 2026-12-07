import { Separator } from '../Separator.ts';
import { useMemo } from '../use-memo.ts';
import { useRef } from '../use-ref.ts';
import { useState } from '../use-state.ts';
import { usePagination } from './use-pagination.ts';

const choiceKey = Symbol('inquirer.choiceKey');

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
  /** Make this choice the active item in the owning list. */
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
   * reference. Falls back to the first selectable choice if `undefined`.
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
  items: ReadonlyArray<ListChoice<Value, Extra> | Separator>;
  indexByKey: Map<symbol, number>;
  targetByKey: Map<symbol, ChoiceData<Value, Extra>>;
  proxyByKey: Map<symbol, ListChoice<Value, Extra>>;
  loop: boolean;
  setActiveByKey: (key: symbol) => void;
  updateByKey: (key: symbol, patch: Partial<ChoiceData<Value, Extra>>) => void;
};

function isChoiceObject<Value, C extends { value: Value }>(
  choice: Value | C,
): choice is C {
  return typeof choice === 'object' && choice !== null && 'value' in choice;
}

function toBaseData<Value, C extends Choice<Value>>(
  input: Value | C,
): { data: NormalizedChoice<Value>; raw: C | undefined } {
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
  const data: NormalizedChoice<Value> = {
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
): ListChoice<Value, Extra> {
  const { items, indexByKey, proxyByKey, loop } = ctx;
  const current = indexByKey.get(id) ?? -1;
  const fallback = proxyByKey.get(id)!;
  const { length } = items;
  if (length === 0 || current === -1) return fallback;

  const isNavigable = (
    item: ListChoice<Value, Extra> | Separator | undefined,
  ): item is ListChoice<Value, Extra> =>
    item != null && !Separator.isSeparator(item) && item.isSelectable();

  if (loop) {
    let next = (((current + direction) % length) + length) % length;
    for (let i = 0; i < length; i++) {
      const candidate = items[next];
      if (isNavigable(candidate)) return candidate;
      next = (((next + direction) % length) + length) % length;
    }
    return fallback;
  }

  for (let next = current + direction; next >= 0 && next < length; next += direction) {
    const candidate = items[next];
    if (isNavigable(candidate)) return candidate;
  }

  return fallback;
}

/**
 * Wrap a plain normalized choice data object in a read-only Proxy.
 *
 * - `Object.keys`, `Object.getOwnPropertySymbols`, `JSON.stringify`, and
 *   Vitest `toEqual` see only the plain underlying data target.
 * - `get` serves virtual members (`isSelectable`, `next`, `prev`,
 *   `setActive`, `update`, `toData`) and reads live data from the registry.
 * - `set`, `defineProperty`, and `deleteProperty` reject direct mutation.
 */
function createChoiceProxy<Value, Extra extends object>(
  id: symbol,
  target: ChoiceData<Value, Extra>,
  ctx: ListContext<Value, Extra>,
): ListChoice<Value, Extra> {
  const liveTarget = (): ChoiceData<Value, Extra> => ctx.targetByKey.get(id) ?? target;

  const isSelectable = (): boolean => !liveTarget().disabled;
  const next = (): ListChoice<Value, Extra> => stepFrom(ctx, id, 1);
  const prev = (): ListChoice<Value, Extra> => stepFrom(ctx, id, -1);
  const setActive = (): void => {
    ctx.setActiveByKey(id);
  };
  const update = (patch: Partial<ChoiceData<Value, Extra>>): void => {
    ctx.updateByKey(id, patch);
  };
  const toData = (): ChoiceData<Value, Extra> => ({ ...liveTarget() });

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return new Proxy(target, {
    get(_t, prop, receiver) {
      if (prop === choiceKey) return id;
      if (prop === 'isSelectable') return isSelectable;
      if (prop === 'next') return next;
      if (prop === 'prev') return prev;
      if (prop === 'setActive') return setActive;
      if (prop === 'update') return update;
      if (prop === 'toData') return toData;
      return Reflect.get(liveTarget(), prop, receiver);
    },
    ownKeys() {
      return Reflect.ownKeys(liveTarget());
    },
    getOwnPropertyDescriptor(_t, prop) {
      return Reflect.getOwnPropertyDescriptor(liveTarget(), prop);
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
  }) as unknown as ListChoice<Value, Extra>;
}

type ListStore<InputChoice extends Choice<unknown>, Extra extends object> = {
  source: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>;
  items: Array<ListChoice<InputChoice['value'], Extra> | Separator>;
  choices: Array<ListChoice<InputChoice['value'], Extra>>;
  choiceIndexByItemIndex: number[];
  indexByKey: Map<symbol, number>;
  targetByKey: Map<symbol, ChoiceData<InputChoice['value'], Extra>>;
  proxyByKey: Map<symbol, ListChoice<InputChoice['value'], Extra>>;
};

function isSelectableChoice<Value, Extra extends object>(
  item: ListChoice<Value, Extra>,
): boolean {
  return item.isSelectable();
}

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
  type Data = ChoiceData<Value, Extra>;

  const items: Array<ListChoice<Value, Extra> | Separator> = [];
  const choices: Array<ListChoice<Value, Extra>> = [];
  const choiceIndexByItemIndex: number[] = [];
  const indexByKey = new Map<symbol, number>();
  const targetByKey = new Map<symbol, Data>();
  const proxyByKey = new Map<symbol, ListChoice<Value, Extra>>();

  let i = 0;
  for (const rawItem of input) {
    if (Separator.isSeparator(rawItem)) {
      items.push(rawItem);
      choiceIndexByItemIndex.push(-1);
    } else {
      const { data: base, raw } = toBaseData<Value, InputChoice>(rawItem);
      const choiceIndex = choices.length;
      const data = buildData(base, raw, choiceIndex);
      const id = Symbol('choice');
      const proxy = createChoiceProxy(id, data, ctx);
      items.push(proxy);
      choiceIndexByItemIndex.push(choiceIndex);
      choices.push(proxy);
      indexByKey.set(id, i);
      targetByKey.set(id, data);
      proxyByKey.set(id, proxy);
    }
    i++;
  }

  return {
    source: input,
    items,
    choices,
    choiceIndexByItemIndex,
    indexByKey,
    targetByKey,
    proxyByKey,
  };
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
  const activeKeyRef = useRef<symbol | undefined>();
  const ctx = useMemo<ListContext<Value, Extra>>(() => {
    const context: ListContext<Value, Extra> = {
      items: [],
      indexByKey: new Map(),
      targetByKey: new Map(),
      proxyByKey: new Map(),
      loop,
      setActiveByKey: (key: symbol) => {
        if (activeKeyRef.current !== key) {
          activeKeyRef.current = key;
          setRevision((r) => r + 1);
        }
      },
      updateByKey: (key: symbol, patch: Partial<Data>) => {
        const currentData = context.targetByKey.get(key);
        if (!currentData) return;

        // Update the live target map in O(1); the Proxy's traps delegate to
        // `targetByKey`, so bulk `choices.forEach(...)` updates allocate zero
        // new Proxies or arrays and observe the latest state synchronously.
        context.targetByKey.set(key, { ...currentData, ...patch });
        setRevision((r) => r + 1);
      },
    };
    return context;
  }, []);

  let store = storeRef.current;
  let sourceChanged = false;
  if (!store || store.source !== rawChoices) {
    sourceChanged = true;
    store = buildListStore(rawChoices, ctx, buildData);
    storeRef.current = store;
    ctx.items = store.items;
    ctx.indexByKey = store.indexByKey;
    ctx.targetByKey = store.targetByKey;
    ctx.proxyByKey = store.proxyByKey;
  }
  ctx.loop = loop;

  const { items, choices, choiceIndexByItemIndex, indexByKey, proxyByKey } = store;

  if (sourceChanged) {
    const picked = options.initialActive?.(choices);
    const initial = picked ?? choices.find(isSelectableChoice);
    activeKeyRef.current = initial ? getChoiceKey(initial) : undefined;
  }

  const activeKey = activeKeyRef.current;
  const active =
    (activeKey ? proxyByKey.get(activeKey) : undefined) ??
    choices.find(isSelectableChoice);
  const resolvedActiveKey = active ? getChoiceKey(active) : undefined;
  const activeIndex =
    resolvedActiveKey === undefined ? -1 : (indexByKey.get(resolvedActiveKey) ?? -1);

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
