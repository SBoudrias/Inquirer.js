import { Separator } from './Separator.ts';

/**
 * A choice as written in a prompt config: an object wrapping the answer
 * value with display metadata. Bare answer values are accepted too (see
 * {@link normalizeChoices}).
 */
export type Choice<Value> = {
  value: Value;
  name?: string;
  short?: string;
  description?: string;
  disabled?: boolean | string;
  type?: never;
};

/**
 * A choice after normalization: every optional display field resolved to a
 * concrete value, ready to render.
 */
export type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  short: string;
  disabled: boolean | string;
  description?: string;
};

function isChoiceObject<Value, C extends { value: Value }>(
  choice: Value | C,
): choice is C {
  return typeof choice === 'object' && choice !== null && 'value' in choice;
}

function normalizeChoice<Value, C extends Choice<Value>>(
  input: Value | C,
): { choice: NormalizedChoice<Value>; raw: C | undefined } {
  if (!isChoiceObject<Value, C>(input)) {
    const name = String(input);
    return {
      choice: {
        value: input,
        name,
        short: name,
        disabled: false,
      },
      raw: undefined,
    };
  }

  const name = input.name ?? String(input.value);
  const choice: NormalizedChoice<Value> = {
    value: input.value,
    name,
    short: input.short ?? name,
    disabled: input.disabled ?? false,
  };

  if (input.description) {
    choice.description = input.description;
  }

  return { choice, raw: input };
}

/** Whether an item is a choice the user may select (defined, not a separator, not disabled). */
export function isSelectable<C extends { value: unknown; disabled?: boolean | string }>(
  item: C | Separator | undefined,
): item is C {
  return item != null && !Separator.isSeparator(item) && !item.disabled;
}

/**
 * Map a prompt config's `choices` list into normalized choices, passing
 * separators through unchanged.
 *
 * Pass an `extend` callback to derive prompt-specific fields; `index` is the
 * 0-based count of non-separator choices seen so far and `raw` is the original
 * choice object (or `undefined` for bare values).
 */
export function normalizeChoices<Value>(
  choices: ReadonlyArray<Value | Choice<Value> | Separator>,
): Array<NormalizedChoice<Value> | Separator>;
export function normalizeChoices<InputChoice extends Choice<unknown>, OutputChoice>(
  choices: ReadonlyArray<
    NoInfer<InputChoice['value']> | NoInfer<InputChoice> | Separator
  >,
  extend: (
    choice: NormalizedChoice<InputChoice['value']>,
    raw: InputChoice | undefined,
    index: number,
  ) => OutputChoice,
): Array<OutputChoice | Separator>;
export function normalizeChoices<
  InputChoice extends Choice<unknown>,
  OutputChoice = NormalizedChoice<InputChoice['value']>,
>(
  choices: ReadonlyArray<InputChoice['value'] | InputChoice | Separator>,
  extend?: (
    choice: NormalizedChoice<InputChoice['value']>,
    raw: InputChoice | undefined,
    index: number,
  ) => OutputChoice,
): Array<OutputChoice | NormalizedChoice<InputChoice['value']> | Separator> {
  let index = 0;
  return choices.map((item) => {
    if (Separator.isSeparator(item)) return item;

    const { choice, raw } = normalizeChoice<InputChoice['value'], InputChoice>(item);
    const currentIndex = index++;
    return extend ? extend(choice, raw, currentIndex) : choice;
  });
}

/**
 * Find the next selectable (non-separator, non-disabled) index from `active`
 * moving by `direction` (`-1` or `1`).
 *
 * Defaults to `loop = true`. Always terminates in O(items.length) steps:
 * returns `-1` when `items` is empty or no item is selectable while looping;
 * returns `active` when `loop` is `false` and no selectable item exists
 * before the edge.
 */
export function findNextIndex(
  items: ReadonlyArray<{ value: unknown; disabled?: boolean | string } | Separator>,
  active: number,
  direction: -1 | 1,
  options?: {
    loop?: boolean;
  },
): number {
  const { loop = true } = options ?? {};
  const { length } = items;
  if (length === 0) return -1;

  if (loop) {
    let next =
      active < 0 || active >= length
        ? direction === 1
          ? 0
          : length - 1
        : (((active + direction) % length) + length) % length;

    for (let step = 0; step < length; step++) {
      if (isSelectable(items[next])) return next;
      next = (((next + direction) % length) + length) % length;
    }

    return -1;
  }

  for (let next = active + direction; next >= 0 && next < length; next += direction) {
    if (isSelectable(items[next])) return next;
  }

  return active;
}
