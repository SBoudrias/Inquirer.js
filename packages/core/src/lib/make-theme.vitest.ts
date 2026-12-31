import { describe, expect, it } from 'vitest';
import { makeTheme } from './make-theme.ts';
import { defaultTheme } from './theme.ts';

// A theme read from a JSON file arrives with an own `__proto__` key: JSON.parse
// defines it as a data property instead of going through the accessor.
function parsedTheme(json: string): Record<string, unknown> {
  const value = JSON.parse(json) as unknown;
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('expected a JSON object');
  }
  return { ...value };
}

describe('makeTheme()', () => {
  it('keeps an own __proto__ key from setting the theme prototype', () => {
    // Assigning that key would reach the Object.prototype setter and set the
    // merged theme's prototype, so keys the default theme does not define
    // would resolve to the payload.
    const theme = makeTheme(parsedTheme('{"__proto__":{"disabledError":"PWNED"}}'));

    expect(Object.getPrototypeOf(theme)).toBe(Object.prototype);
    expect('disabledError' in theme).toBe(false);
    expect(theme.prefix).toEqual(defaultTheme.prefix);
    // The key is copied the way object spread would: as an own data property.
    expect(Object.hasOwn(theme, '__proto__')).toBe(true);
  });

  it('defines an own __proto__ key without touching Object.prototype', () => {
    const theme = makeTheme(parsedTheme('{"__proto__":{"polluted":true}}'));

    expect(Object.hasOwn(theme, '__proto__')).toBe(true);
    expect('polluted' in {}).toBe(false);
  });

  it('replaces a shortcut whole, instead of merging its modifiers', () => {
    // `{ name: 'r' }` is the plain letter, not the default's `ctrl+t` with its
    // name swapped: a shortcut entry is a value, not a nested theme.
    const theme = makeTheme<{
      shortcuts: { toggleMask: { name: string; ctrl?: boolean } };
    }>(
      { shortcuts: { toggleMask: { name: 't', ctrl: true } } },
      { shortcuts: { toggleMask: { name: 'r' } } },
    );

    expect(theme.shortcuts.toggleMask).toEqual({ name: 'r' });
  });

  it('refuses two shortcuts on the same key, naming both', () => {
    // `formatKey` prints one label per key, so equal labels are the same key:
    // the second shortcut could never fire.
    expect(() =>
      makeTheme({
        shortcuts: { all: { name: 'a' }, invert: { name: 'a' } },
      } as object),
    ).toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [@inquirer/core] The "all" and "invert" shortcuts are both "a". Give each action its own key.]`,
    );

    // `null` turns a shortcut off, so it does not collide.
    expect(() =>
      makeTheme({
        shortcuts: { all: { name: 'a' }, invert: null },
      } as object),
    ).not.toThrow();
  });

  it.each([
    ['ctrl+i', 'ctrl+i', 'the terminal sends the same byte as tab'],
    [{ name: 'i', ctrl: true }, 'ctrl+i', 'the terminal sends the same byte as tab'],
    ['ctrl+j', 'ctrl+j', 'the terminal sends the same byte as enter'],
    ['ctrl+m', 'ctrl+m', 'the terminal sends the same byte as enter'],
    ['ctrl+h', 'ctrl+h', 'the terminal sends the same byte as backspace'],
    ['ctrl+c', 'ctrl+c', 'readline reads it to close the prompt'],
    ['ctrl+d', 'ctrl+d', 'readline reads it to end the input'],
    ['ctrl+z', 'ctrl+z', 'readline reads it to suspend the process'],
    [
      'ctrl+space',
      'ctrl+space',
      'the terminal sends a NUL byte, which readline reports as ctrl+`',
    ],
    [
      'ctrl+/',
      'ctrl+/',
      'terminals send "/" without ctrl or shift. Write "/" alone, or ctrl with a letter, like "ctrl+t"',
    ],
    [
      { name: '?', shift: true },
      'shift+?',
      'terminals send the character shift types, without shift. Write that character instead, like "?" for shift+/',
    ],
    ['enter', '⏎', 'the prompt reads enter to submit'],
    ['return', '⏎', 'the prompt reads enter to submit'],
    [
      { name: 'enter', ctrl: false, shift: false },
      '⏎',
      'the prompt reads enter to submit',
    ],
  ])('refuses a shortcut on %o', (spec, label, reason) => {
    expect(() => makeTheme({ shortcuts: { toggle: spec } } as object)).toThrow(
      `[@inquirer/core] "${label}" can never fire as a shortcut: ${reason}.`,
    );
  });

  it('accepts ctrl+`, which readline reports for the NUL byte', () => {
    expect(() => makeTheme({ shortcuts: { toggle: 'ctrl+`' } } as object)).not.toThrow();
  });

  it.each([
    { shortcuts: { all: { name: 'k' } }, from: ['vim', 'emacs'], to: ['emacs'] },
    { shortcuts: { invert: 'j' }, from: ['vim'], to: [] },
    {
      shortcuts: { invert: { name: 'n', ctrl: true } },
      from: ['vim', 'emacs'],
      to: ['vim'],
    },
    { shortcuts: { all: 'ctrl+p' }, from: ['emacs'], to: [] },
    // Both modifiers are strict, so these are other keys than the motions.
    { shortcuts: { all: { name: 'J' } }, from: ['vim'], to: ['vim'] },
    { shortcuts: { invert: { name: 'n' } }, from: ['emacs'], to: ['emacs'] },
    { shortcuts: { invert: { name: 'backspace' } }, from: ['vim'], to: ['vim'] },
    {
      shortcuts: { all: null, invert: null },
      from: ['vim', 'emacs'],
      to: ['vim', 'emacs'],
    },
  ])('turns $from into $to with the shortcuts $shortcuts', ({ shortcuts, from, to }) => {
    const theme = makeTheme({ shortcuts, keybindings: from } as object);
    expect(theme.keybindings).toEqual(to);
  });

  it('keeps a shortcut on enter with ctrl or shift', () => {
    expect(() =>
      makeTheme({
        shortcuts: { send: 'ctrl+enter', toggle: { name: 'enter', shift: true } },
      } as object),
    ).not.toThrow();
  });
});
