import type { Prettify, PartialDeep } from '@inquirer/type';
import { getDefaultKeybindings } from './key.ts';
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
      mergeInto(merged, value);
      setOwnValue(target, key, merged);
    } else {
      setOwnValue(target, key, value);
    }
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

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return output as Prettify<Theme<SpecificTheme>>;
}
