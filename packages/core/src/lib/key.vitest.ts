import { describe, it, expect } from 'vitest';
import {
  formatKey,
  isBackspaceKey,
  isDownKey,
  isEnterKey,
  isNumberKey,
  isShiftKey,
  isSpaceKey,
  isTabKey,
  isUpKey,
  matchKeypress,
} from './key.ts';
import type { KeypressEvent } from './key.ts';

function key(name: string, ctrl = false, shift = false): KeypressEvent {
  return { name, ctrl, shift };
}

describe('matchKeypress()', () => {
  it('requires exactly the modifiers a spec names', () => {
    const presses = {
      a: key('a'),
      A: key('a', false, true),
      'ctrl+a': key('a', true),
      'ctrl+shift+a': key('a', true, true),
    };

    const spec = { name: 'a' };
    expect([
      matchKeypress(presses.a, spec),
      matchKeypress(presses.A, spec),
      matchKeypress(presses['ctrl+a'], spec),
      matchKeypress(presses['ctrl+shift+a'], spec),
    ]).toEqual([true, false, false, false]);

    const shifted = { name: 'a', shift: true } as const;
    expect([
      matchKeypress(presses.a, shifted),
      matchKeypress(presses.A, shifted),
      matchKeypress(presses['ctrl+a'], shifted),
      matchKeypress(presses['ctrl+shift+a'], shifted),
    ]).toEqual([false, true, false, false]);

    const chordon = { name: 'a', ctrl: true } as const;
    expect([
      matchKeypress(presses.a, chordon),
      matchKeypress(presses.A, chordon),
      matchKeypress(presses['ctrl+a'], chordon),
      matchKeypress(presses['ctrl+shift+a'], chordon),
    ]).toEqual([false, false, true, false]);
  });

  it('matches nothing for a null or undefined spec', () => {
    expect(matchKeypress(key('a'), null)).toBe(false);
    expect(matchKeypress(key('a'), undefined)).toBe(false);
  });

  it('reads the string form of a spec', () => {
    expect(matchKeypress(key('t', true), 'ctrl+t')).toBe(true);
    expect(matchKeypress(key('t', true), 'control+t')).toBe(true);
    expect(matchKeypress(key('t'), 'ctrl+t')).toBe(false);
    expect(matchKeypress(key('tab', false, true), 'shift+tab')).toBe(true);
    expect(matchKeypress(key('enter', false, true), 'shift+enter')).toBe(true);
    expect(matchKeypress(key('a', false, true), 'A')).toBe(true);
    expect(matchKeypress(key('a'), 'A')).toBe(false);
    expect(matchKeypress(key('+'), '+')).toBe(true);
    expect(matchKeypress(key('+', true), 'ctrl++')).toBe(true);
  });
});

describe('formatKey()', () => {
  it.each([
    ['a', 'a'],
    ['A', 'A'],
    ['ctrl+t', 'ctrl+t'],
    ['control+t', 'ctrl+t'],
    ['shift+tab', 'shift+tab'],
    ['ctrl+shift+a', 'ctrl+A'],
    ['shift+enter', 'shift+⏎'],
    ['ctrl+enter', 'ctrl+⏎'],
    ['space', 'space'],
    ['tab', 'tab'],
    ['up', '↑'],
    ['↑', '↑'],
    ['down', '↓'],
    ['left', '←'],
    ['right', '→'],
    ['+', '+'],
    ['ctrl++', 'ctrl++'],
    ['ctrl+shift++', 'ctrl+shift++'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatKey(input)).toBe(expected);
  });

  it('prints an object spec the way the string form reads', () => {
    expect(formatKey({ name: 't', ctrl: true })).toBe('ctrl+t');
    expect(formatKey({ name: 'tab', shift: true })).toBe('shift+tab');
    expect(formatKey({ name: 'enter', shift: true })).toBe('shift+⏎');
    expect(formatKey({ name: 'a', shift: true })).toBe('A');
  });
});

describe('shortcut parsing errors', () => {
  it.each([
    ['ctrl+i', 'tab'],
    ['ctrl+j', 'enter'],
    ['ctrl+m', 'enter'],
    ['ctrl+h', 'backspace'],
    ['ctrl+space', 'ctrl+`'],
  ])('refuses %s, which the terminal sends as %s', (chord, reason) => {
    expect(() => formatKey(chord)).toThrow(/can never fire/);
    expect(() => formatKey(chord)).toThrow(reason);
    expect(() => matchKeypress(key('a'), chord)).toThrow(/can never fire/);
  });

  it('refuses an unreachable chord written in the object form', () => {
    expect(() => formatKey({ name: 'i', ctrl: true })).toThrow(/can never fire/);
  });

  it.each(['enter', 'return', '⏎'])('refuses the plain enter shortcut %s', (chord) => {
    // A prompt reads Enter to submit, so a shortcut can never take it.
    expect(() => formatKey(chord)).toThrow(
      '[@inquirer/core] "⏎" can never fire as a shortcut: the prompt reads enter to submit.',
    );
    expect(() => matchKeypress(key('a'), chord)).toThrow(/reads enter to submit/);
  });

  it.each([{ name: 'enter' }, { name: 'enter', ctrl: false, shift: false }])(
    'refuses the plain enter object spec %o',
    (spec) => {
      expect(() => formatKey(spec)).toThrow(/reads enter to submit/);
      expect(() => matchKeypress(key('a'), spec)).toThrow(/reads enter to submit/);
    },
  );

  it('keeps enter with ctrl or shift as a shortcut', () => {
    expect(formatKey('ctrl+enter')).toBe('ctrl+⏎');
    expect(formatKey('shift+enter')).toBe('shift+⏎');
    expect(formatKey('ctrl+shift+enter')).toBe('ctrl+shift+⏎');
    expect(formatKey({ name: 'enter', shift: true })).toBe('shift+⏎');
    expect(matchKeypress(key('enter', false, true), 'shift+enter')).toBe(true);
  });

  it('refuses an unknown modifier or an empty name', () => {
    expect(() => formatKey('hyper+a')).toThrow(/Unknown modifier "hyper"/);
    expect(() => formatKey('ctrl+')).toThrow(/names no key/);
    expect(() => formatKey('')).toThrow(/empty string/);
    expect(() => formatKey({ name: '' })).toThrow(/must name a key/);
  });

  it("refuses '++', a plus with no modifier before it", () => {
    // `+` alone is the plus key and `ctrl++` is ctrl+plus; `++` is neither.
    expect(() => formatKey('++')).toThrow(/Unknown modifier/);
  });
});

describe('is*Key() helpers', () => {
  it('matches each named key pressed alone', () => {
    expect(isSpaceKey(key('space'))).toBe(true);
    expect(isBackspaceKey(key('backspace'))).toBe(true);
    expect(isTabKey(key('tab'))).toBe(true);
    expect(isNumberKey(key('0'))).toBe(true);
    expect(isNumberKey(key('9'))).toBe(true);
    expect(isEnterKey(key('enter'))).toBe(true);
    expect(isEnterKey(key('return'))).toBe(true);
    expect(isUpKey(key('up'))).toBe(true);
    expect(isDownKey(key('down'))).toBe(true);
    expect(isShiftKey(key('a', false, true))).toBe(true);
    expect(isShiftKey(key('a'))).toBe(false);
  });

  it("does not match a key held with ctrl, except emacs' ctrl+p and ctrl+n", () => {
    expect(isBackspaceKey(key('backspace', true))).toBe(false);
    expect(isTabKey(key('tab', true))).toBe(false);
    expect(isEnterKey(key('enter', true))).toBe(false);
    expect(isSpaceKey(key('space', true))).toBe(false);
    expect(isNumberKey(key('1', true))).toBe(false);
    expect(isUpKey(key('up', true))).toBe(false);
    expect(isDownKey(key('down', true))).toBe(false);
    expect(isUpKey(key('k', true), ['vim'])).toBe(false);
    expect(isDownKey(key('j', true), ['vim'])).toBe(false);
    // Emacs' own chords are written with ctrl, so they still match.
    expect(isUpKey(key('p', true), ['emacs'])).toBe(true);
    expect(isDownKey(key('n', true), ['emacs'])).toBe(true);
  });

  it('does not match a key held with shift', () => {
    // A helper spells its own key, so `shift+tab`, `shift+enter` and a shifted
    // letter are not the plain key: a prompt that wants one names it itself.
    expect(isTabKey(key('tab', false, true))).toBe(false);
    expect(isEnterKey(key('enter', false, true))).toBe(false);
    expect(isSpaceKey(key('space', false, true))).toBe(false);
    expect(isBackspaceKey(key('backspace', false, true))).toBe(false);
    expect(isNumberKey(key('1', false, true))).toBe(false);
    expect(isUpKey(key('up', false, true))).toBe(false);
    expect(isDownKey(key('down', false, true))).toBe(false);
    expect(isUpKey(key('k', false, true), ['vim'])).toBe(false);
    expect(isDownKey(key('j', false, true), ['vim'])).toBe(false);
    expect(isUpKey(key('p', true, true), ['emacs'])).toBe(false);
    expect(isDownKey(key('n', true, true), ['emacs'])).toBe(false);
  });

  it("matches vim's k/j and emacs' ctrl+p/ctrl+n only when that keybinding is on", () => {
    expect(isUpKey(key('k'), ['vim'])).toBe(true);
    expect(isDownKey(key('j'), ['vim'])).toBe(true);
    expect(isUpKey(key('p', true), ['emacs'])).toBe(true);
    expect(isDownKey(key('n', true), ['emacs'])).toBe(true);
    expect(isUpKey(key('p', true), ['vim'])).toBe(false);
    expect(isUpKey(key('k'))).toBe(false);
  });
});
