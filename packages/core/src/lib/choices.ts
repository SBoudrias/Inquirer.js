import { Separator } from './Separator.ts';
import { useMemo } from './use-memo.ts';
import { ValidationError } from './errors.ts';

/**
 * A choice as written in a prompt config: an object wrapping the answer
 * value with display metadata. Bare answer values are accepted too (see
 * {@link normalizeChoices}).
 */
type Choice<Value> = {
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
type NormalizedChoice<Value> = {
  value: Value;
  name: string;
  short: string;
  disabled: boolean | string;
  description?: string;
};

export type { Choice, NormalizedChoice };

/** Whether an item is a choice the user may submit (not a separator, not disabled). */
export function isSelectable<C extends NormalizedChoice<unknown>>(
  item: C | Separator,
): item is C {
  return !Separator.isSeparator(item) && !item.disabled;
}

/** Whether an item takes part in arrow-key navigation (any non-separator choice). */
export function isNavigable<C extends NormalizedChoice<unknown>>(
  item: C | Separator,
): item is C {
  return !Separator.isSeparator(item);
}

/**
 * Normalize one entry of a prompt config's `choices` list: a bare value
 * becomes a choice named by its string form, a separator passes through
 * untouched. `Extra` is the prompt's own per-choice fields (checkbox's
 * `checked`, rawlist's `key`): they survive on the normalized choice for
 * the prompt to default.
 */
export function normalizeChoice<Value, Extra extends object = object>(
  choice: Value | (Choice<Value> & Extra) | Separator,
): (NormalizedChoice<Value> & Partial<Extra>) | Separator {
  if (Separator.isSeparator(choice)) return choice;

  if (typeof choice !== 'object' || choice === null || !('value' in choice)) {
    // It's a raw value (string, number, etc.) — it carries no per-prompt
    // fields, so the assertion only widens to `Partial<Extra>`, whose keys
    // all stay undefined.
    const name = String(choice);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return {
      value: choice,
      name,
      short: name,
      disabled: false,
    } as NormalizedChoice<Value> & Partial<Extra>;
  }

  const name = choice.name ?? String(choice.value);
  const normalizedChoice: NormalizedChoice<Value> & Partial<Extra> = {
    ...choice,
    name,
    short: choice.short ?? name,
    disabled: choice.disabled ?? false,
  };

  if (choice.description) {
    normalizedChoice.description = choice.description;
  }

  return normalizedChoice;
}

/**
 * Map a prompt config's `choices` list into normalized choices: bare values
 * become choices named by their string form, separators pass through
 * untouched. Prompts with extra per-choice fields (checkbox's `checked`,
 * rawlist's `key`) wrap {@link normalizeChoice} instead.
 */
export function normalizeChoices<Value>(
  choices: ReadonlyArray<Value | Choice<Value> | Separator>,
): Array<NormalizedChoice<Value> | Separator> {
  return choices.map((choice) =>
    Separator.isSeparator(choice) ? choice : normalizeChoice<Value>(choice),
  );
}

/**
 * The index range of items that take part in arrow-key navigation: the first
 * and last item `isNavigableItem` accepts. Throws when no item qualifies —
 * a prompt with nothing to navigate cannot render a cursor.
 */
export function useChoiceBounds<Item>(
  items: ReadonlyArray<Item>,
  isNavigableItem: (item: Item) => boolean,
  promptName: string,
): { first: number; last: number } {
  return useMemo(() => {
    const first = items.findIndex(isNavigableItem);
    const last = items.findLastIndex(isNavigableItem);

    if (first === -1) {
      throw new ValidationError(
        `[${promptName} prompt] No selectable choices. All choices are disabled.`,
      );
    }

    return { first, last };
  }, [items]);
}

/**
 * The position of the nth non-separator item, skipping separators without
 * counting them (a digit shortcut picks the nth visible choice).
 */
export function nthChoiceIndex(items: ReadonlyArray<unknown>, n: number): number {
  let seen = -1;
  return items.findIndex((item) => {
    if (Separator.isSeparator(item)) return false;

    seen++;
    return seen === n;
  });
}

/**
 * The index reached by moving `offset` steps from `active` in a list that
 * wraps around at both ends, never landing on an item `canLand` rejects.
 */
export function nextCyclicIndex<Item>(
  items: ReadonlyArray<Item>,
  active: number,
  offset: -1 | 1,
  canLand: (item: Item) => boolean,
): number {
  let next = active;
  do {
    next = (next + offset + items.length) % items.length;
  } while (!canLand(items[next]!));
  return next;
}
