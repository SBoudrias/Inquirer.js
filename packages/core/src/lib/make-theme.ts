import type { Prettify, PartialDeep } from '@inquirer/type';
import { ValidationError } from './errors.ts';
import { formatKey, getDefaultKeybindings } from './key.ts';
import { defaultTheme } from './theme.ts';
import type { Theme } from './theme.ts';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;

  const proto: unknown = Object.getPrototypeOf(value);
  return (
    proto === Object.prototype ||
    (proto !== null && Object.getPrototypeOf(proto) === null)
  );
}

// Copies an own key of the source into the merged theme, the way object spread
// does: `target[key] = value` would reach the inherited `__proto__` setter for
// that key and set the theme's prototype instead of defining the key.
function setOwnValue(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      value,
      writable: true,
    });
  } else {
    target[key] = value;
  }
}

// A theme's `shortcuts` field is a table of keys, not a nested theme: each
// entry is a value, so an override replaces the whole spec. Deep merging
// `{ name: 'r' }` over `{ name: 't', ctrl: true }` would keep `ctrl`.
function mergeShortcuts(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): void {
  for (const key in source) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    if (value === undefined) continue;
    setOwnValue(target, key, value);
  }
}

function mergeInto(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): void {
  for (const key in source) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    // A key explicitly set to `undefined` keeps the value from the previous theme.
    if (value === undefined) continue;

    // An own key of the theme only: an inherited property of `target` is not a
    // value this merge produced.
    const prevValue = Object.hasOwn(target, key) ? target[key] : undefined;
    if (isPlainObject(prevValue) && isPlainObject(value)) {
      const merged: Record<string, unknown> = { ...prevValue };
      if (key === 'shortcuts') {
        mergeShortcuts(merged, value);
      } else {
        mergeInto(merged, value);
      }
      setOwnValue(target, key, merged);
    } else {
      setOwnValue(target, key, value);
    }
  }
}

// What `formatKey` reads as a shortcut key: the object form (`{ name, ctrl?,
// shift? }`) or its string form. Anything else is not a shortcut key, and the
// prompt's own read reports it.
function shortcutSpec(
  value: unknown,
): string | { name: string; ctrl?: boolean; shift?: boolean } | undefined {
  if (typeof value === 'string') return value;
  if (!isPlainObject(value)) return undefined;
  const { name, ctrl, shift } = value;
  if (typeof name !== 'string') return undefined;
  return {
    name,
    ...(typeof ctrl === 'boolean' ? { ctrl } : {}),
    ...(typeof shift === 'boolean' ? { shift } : {}),
  };
}

// A theme's `shortcuts` record is a table of keys: `formatKey` prints one label
// per key, so two entries with the same label are the same key and one of them
// could never fire. `null` entries turn a shortcut off and are skipped.
function assertUniqueShortcuts(shortcuts: Record<string, unknown>): void {
  const claimed = new Map<string, string>();
  for (const [action, value] of Object.entries(shortcuts)) {
    const spec = shortcutSpec(value);
    if (spec === undefined) continue;
    const printed = formatKey(spec);
    const other = claimed.get(printed);
    if (other !== undefined) {
      throw new ValidationError(
        `[@inquirer/core] The "${other}" and "${action}" shortcuts are both "${printed}". Give each action its own key.`,
      );
    }
    claimed.set(printed, action);
  }
}

export function makeTheme<SpecificTheme extends object>(
  ...themes: ReadonlyArray<undefined | PartialDeep<Theme<SpecificTheme>>>
): Prettify<Theme<SpecificTheme>> {
  const output: Record<string, unknown> = {
    ...defaultTheme,
    keybindings: getDefaultKeybindings(),
  };

  for (const theme of themes) {
    if (theme != null) {
      mergeInto(output, theme);
    }
  }

  const shortcuts = output['shortcuts'];
  if (isPlainObject(shortcuts)) {
    assertUniqueShortcuts(shortcuts);
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return output as Prettify<Theme<SpecificTheme>>;
}
