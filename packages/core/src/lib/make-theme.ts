import type { Prettify, PartialDeep } from '@inquirer/type';
import { ValidationError } from './errors.ts';
import {
  claimsNavigationKey,
  formatKey,
  getDefaultKeybindings,
  normalizeSpec,
} from './key.ts';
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
  deep = true,
): void {
  for (const key in source) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    // A key explicitly set to `undefined` keeps the value from the previous theme.
    if (value === undefined) continue;

    // An own key of the theme only: an inherited property of `target` is not a
    // value this merge produced.
    const prevValue = Object.hasOwn(target, key) ? target[key] : undefined;
    if (deep && isPlainObject(prevValue) && isPlainObject(value)) {
      const merged: Record<string, unknown> = { ...prevValue };
      // A `shortcuts` entry is a key, replaced whole: merging `{ name: 'r' }`
      // over `{ name: 't', ctrl: true }` would keep the `ctrl`.
      mergeInto(merged, value, key !== 'shortcuts');
      setOwnValue(target, key, merged);
    } else {
      setOwnValue(target, key, value);
    }
  }
}

// What `formatKey` reads as a key. Any other value (`null` turns a shortcut
// off) is left for the prompt to read.
function isShortcutKey(
  value: unknown,
): value is string | { name: string; ctrl?: boolean; shift?: boolean } {
  return (
    typeof value === 'string' ||
    (isPlainObject(value) && typeof value['name'] === 'string')
  );
}

// The terminal sends these ctrl chords as another key's byte, or readline acts
// on them before a prompt could.
const unreachableChords: ReadonlyMap<string, string> = new Map([
  ['c', 'readline reads it to close the prompt'],
  ['d', 'readline reads it to end the input'],
  ['z', 'readline reads it to suspend the process'],
  ['i', 'the terminal sends the same byte as tab'],
  ['j', 'the terminal sends the same byte as enter'],
  ['m', 'the terminal sends the same byte as enter'],
  ['h', 'the terminal sends the same byte as backspace'],
  ['space', 'the terminal sends a NUL byte, which readline reports as ctrl+`'],
]);

// Readline names letters and digits only: any other character arrives as typed
// text, with neither modifier reported. The one chord it names on such a
// character is the NUL byte, as ctrl+`.
function isModifiedText(name: string, ctrl: boolean, shift: boolean): boolean {
  if (!ctrl && !shift) return false;
  if (ctrl && !shift && name === '`') return false;
  return /^[^\da-z]$/u.test(name);
}

// Why a shortcut on this key could never fire, if it could not.
function unreachableReason(
  value: Parameters<typeof normalizeSpec>[0],
): string | undefined {
  const { name, ctrl, shift } = normalizeSpec(value);
  // A prompt reads Enter to submit, so only enter with ctrl or shift is free.
  if (name === 'enter' && !ctrl && !shift) return 'the prompt reads enter to submit';
  if (isModifiedText(name, ctrl, shift)) {
    return ctrl
      ? `terminals send "${name}" without ctrl or shift. Write "${name}" alone, or ctrl with a letter, like "ctrl+t"`
      : 'terminals send the character shift types, without shift. Write that character instead, like "?" for shift+/';
  }
  return ctrl ? unreachableChords.get(name) : undefined;
}

// Every shortcut must be a key a keypress can reach, and `formatKey` prints
// one label per key, so two entries with the same label are the same key and
// one of them could never fire.
function assertShortcuts(shortcuts: Record<string, unknown>): void {
  const claimed = new Map<string, string>();
  for (const [action, value] of Object.entries(shortcuts)) {
    if (!isShortcutKey(value)) continue;
    const printed = formatKey(value);
    const reason = unreachableReason(value);
    if (reason !== undefined) {
      throw new ValidationError(
        `[@inquirer/core] "${printed}" can never fire as a shortcut: ${reason}.`,
      );
    }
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

  const { shortcuts, keybindings } = output;
  if (isPlainObject(shortcuts)) {
    assertShortcuts(shortcuts);
    // A shortcut on a key a navigation binding reads (vim's `j`, emacs'
    // `ctrl+n`) turns that binding off, so the shortcut fires and the arrows
    // still move.
    const keys = Object.values(shortcuts).filter(isShortcutKey);
    if (Array.isArray(keybindings)) {
      output['keybindings'] = keybindings.filter(
        (binding: unknown) => !keys.some((key) => claimsNavigationKey(binding, key)),
      );
    }
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return output as Prettify<Theme<SpecificTheme>>;
}
