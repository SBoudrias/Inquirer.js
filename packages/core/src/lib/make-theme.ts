import type { Prettify, PartialDeep } from '@inquirer/type';
import { getDefaultKeybindings } from './key.ts';
import { defaultTheme, type Theme } from './theme.ts';

const resolvedThemes = new WeakSet<object>();

export function isResolvedTheme(theme: object): boolean {
  return resolvedThemes.has(theme);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;

  const proto: unknown = Object.getPrototypeOf(value);
  return (
    proto === Object.prototype ||
    (proto !== null && Object.getPrototypeOf(proto) === null)
  );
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

    const prevValue = target[key];
    if (isPlainObject(prevValue) && isPlainObject(value)) {
      const merged: Record<string, unknown> = { ...prevValue };
      mergeInto(merged, value);
      target[key] = merged;
    } else {
      target[key] = value;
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

  for (let i = 0; i < themes.length; i++) {
    const theme = themes[i];
    if (theme != null) {
      mergeInto(output, theme);
    }
  }

  resolvedThemes.add(output);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return output as Prettify<Theme<SpecificTheme>>;
}
