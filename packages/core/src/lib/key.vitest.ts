// This file covers the deprecated named-key helpers and the comparisons they
// keep: calling them here is the point.
/* oxlint-disable typescript/no-deprecated */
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
import type { Keybinding, KeypressEvent } from './key.ts';

function key(name: string, ctrl = false, shift = false): KeypressEvent {
  return { name, ctrl, shift };
}

describe('matchKeypress()', () => {
  // The plan's truth table: `ctrl` is strict, `shift` is only checked when
  // written, and `'any'` is the explicit don't-care.
  it.each([
    { press: key('a'), label: 'a' },
    { press: key('a', false, true), label: 'A (shift)' },
    { press: key('a', true), label: 'ctrl+a' },
    { press: key('a', true, true), label: 'ctrl+shift+a' },
  ])('matches { name: a } against $label as the table says', ({ press, label }) => {
    const expected = label === 'a' || label === 'A (shift)';
    expect(matchKeypress(press, { name: 'a' })).toBe(expected);
  });

  it('matches the plan table cell by cell', () => {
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
    ]).toEqual([true, true, false, false]);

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
    ]).toEqual([false, false, true, true]);

    const any = { name: 'a', ctrl: 'any' } as const;
    expect([
      matchKeypress(presses.a, any),
      matchKeypress(presses.A, any),
      matchKeypress(presses['ctrl+a'], any),
      matchKeypress(presses['ctrl+shift+a'], any),
    ]).toEqual([true, true, true, true]);
  });

  it('treats a null or undefined shortcut as nothing', () => {
    expect(matchKeypress(key('a'), null)).toBe(false);
    expect(matchKeypress(key('a'), undefined)).toBe(false);
  });

  it('reads the string form of a spec', () => {
    expect(matchKeypress(key('t', true), 'ctrl+t')).toBe(true);
    expect(matchKeypress(key('t', true), 'control+t')).toBe(true);
    expect(matchKeypress(key('t'), 'ctrl+t')).toBe(false);
    expect(matchKeypress(key('tab', false, true), 'shift+tab')).toBe(true);
    expect(matchKeypress(key('return'), 'enter')).toBe(true);
    expect(matchKeypress(key('enter'), '⏎')).toBe(true);
    expect(matchKeypress(key('+'), '+')).toBe(true);
    expect(matchKeypress(key('+', true), 'ctrl++')).toBe(true);
  });

  it('keeps ctrl strict, so a name-only spec never fires on a chord', () => {
    // The #2677 rule: a shortcut written `a` must not select everything on ctrl+a.
    expect(matchKeypress(key('a', true), 'a')).toBe(false);
    expect(matchKeypress(key('a', true), { name: 'a' })).toBe(false);
    expect(matchKeypress(key('a', true, true), { name: 'a' })).toBe(false);
  });
});

describe('formatKey()', () => {
  it.each([
    ['a', 'a'],
    ['A', 'A'],
    ['ctrl+t', 'ctrl+t'],
    ['control+t', 'ctrl+t'],
    ['ctrl+t', 'ctrl+t'],
    ['shift+tab', 'shift+tab'],
    ['ctrl+shift+a', 'ctrl+A'],
    ['enter', '⏎'],
    ['return', '⏎'],
    ['⏎', '⏎'],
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
    expect(formatKey({ name: 'enter' })).toBe('⏎');
    expect(formatKey({ name: 'a', shift: true })).toBe('A');
  });

  it('round-trips: the formatted string matches the same keypresses', () => {
    const spec = { name: 'a', ctrl: true, shift: true } as const;
    expect(formatKey(spec)).toBe('ctrl+A');
    expect(matchKeypress(key('a', true, true), formatKey(spec))).toBe(true);
    expect(matchKeypress(key('a', true, false), formatKey(spec))).toBe(false);
  });
});

describe('shortcut parsing errors', () => {
  it.each([
    ['ctrl+i', 'tab'],
    ['ctrl+j', 'enter'],
    ['ctrl+m', 'enter'],
    ['ctrl+h', 'backspace'],
    ['ctrl+space', 'ctrl+`'],
  ])('refuses the unreachable chord %s with the reason', (chord, reason) => {
    expect(() => formatKey(chord)).toThrow(/can never fire/);
    expect(() => formatKey(chord)).toThrow(reason);
    expect(() => matchKeypress(key('a'), chord)).toThrow(/can never fire/);
  });

  it('refuses an unreachable chord written in the object form', () => {
    expect(() => formatKey({ name: 'i', ctrl: true })).toThrow(/can never fire/);
    expect(() => formatKey({ name: 'j', ctrl: true })).toThrow(/can never fire/);
  });

  it('refuses an unknown modifier or an empty name', () => {
    expect(() => formatKey('hyper+a')).toThrow(/Unknown modifier "hyper"/);
    expect(() => formatKey('ctrl+')).toThrow(/names no key/);
    expect(() => formatKey('')).toThrow(/empty string/);
    expect(() => formatKey({ name: '' })).toThrow(/must name a key/);
  });

  it('refuses a chord with no modifier before the plus key', () => {
    // `+` alone is the plus key and `ctrl++` is ctrl+plus; `++` is neither.
    expect(formatKey('+')).toBe('+');
    expect(formatKey('ctrl++')).toBe('ctrl++');
    expect(() => formatKey('++')).toThrow(/Unknown modifier/);
  });
});

// The parity gate: each helper rebuilt on matchKeypress answers exactly what
// the hand-written comparison it replaces answered, across the keys users
// press. `theme.keybindings` combinations are exercised too.
describe('the is*Key helpers keep their behaviour', () => {
  const names = [
    'up',
    'down',
    'left',
    'right',
    'space',
    'backspace',
    'tab',
    'enter',
    'return',
    'k',
    'j',
    'p',
    'n',
    'a',
    'b',
    '1',
    '0',
    '9',
    '.',
    'escape',
    '+',
  ];
  const events: KeypressEvent[] = names.flatMap((name) =>
    [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ].map(([ctrl, shift]) => key(name, ctrl, shift)),
  );
  const bindings: Keybinding[][] = [[], ['vim'], ['emacs'], ['vim', 'emacs']];

  // Each comparison keeps ctrl strict (#2677) and leaves shift unchecked.
  const reference = {
    isUpKey: (k: KeypressEvent, kb: ReadonlyArray<Keybinding> = []): boolean =>
      (!k.ctrl && k.name === 'up') ||
      (kb.includes('vim') && !k.ctrl && k.name === 'k') ||
      (kb.includes('emacs') && k.ctrl && k.name === 'p'),
    isDownKey: (k: KeypressEvent, kb: ReadonlyArray<Keybinding> = []): boolean =>
      (!k.ctrl && k.name === 'down') ||
      (kb.includes('vim') && !k.ctrl && k.name === 'j') ||
      (kb.includes('emacs') && k.ctrl && k.name === 'n'),
    isSpaceKey: (k: KeypressEvent): boolean => !k.ctrl && k.name === 'space',
    isBackspaceKey: (k: KeypressEvent): boolean => !k.ctrl && k.name === 'backspace',
    isTabKey: (k: KeypressEvent): boolean => !k.ctrl && k.name === 'tab',
    isNumberKey: (k: KeypressEvent): boolean => !k.ctrl && '1234567890'.includes(k.name),
    isEnterKey: (k: KeypressEvent): boolean =>
      !k.ctrl && (k.name === 'enter' || k.name === 'return'),
    isShiftKey: (k: KeypressEvent): boolean => k.shift,
  };

  it('answers like the comparisons they replace', () => {
    for (const event of events) {
      expect(isSpaceKey(event)).toBe(reference.isSpaceKey(event));
      expect(isBackspaceKey(event)).toBe(reference.isBackspaceKey(event));
      expect(isTabKey(event)).toBe(reference.isTabKey(event));
      expect(isNumberKey(event)).toBe(reference.isNumberKey(event));
      expect(isEnterKey(event)).toBe(reference.isEnterKey(event));
      expect(isShiftKey(event)).toBe(reference.isShiftKey(event));
      for (const kb of bindings) {
        expect(isUpKey(event, kb)).toBe(reference.isUpKey(event, kb));
        expect(isDownKey(event, kb)).toBe(reference.isDownKey(event, kb));
      }
    }
  });

  it('leaves ctrl strict, so a chord does not fire a plain key action', () => {
    // #2677: holding ctrl changes the byte the terminal sends; the helpers must
    // not treat ctrl+backspace, ctrl+tab and friends as the plain key.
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

  it('keeps matching shift on a key whose spec leaves shift unwritten', () => {
    // search presses shift+tab to complete.
    expect(isTabKey(key('tab', false, true))).toBe(true);
    expect(isShiftKey(key('tab', false, true))).toBe(true);
  });

  it('keeps the vim and emacs motions', () => {
    expect(isUpKey(key('k'), ['vim'])).toBe(true);
    expect(isDownKey(key('j'), ['vim'])).toBe(true);
    expect(isUpKey(key('p', true), ['emacs'])).toBe(true);
    expect(isDownKey(key('n', true), ['emacs'])).toBe(true);
    expect(isUpKey(key('p', true), ['vim'])).toBe(false);
    expect(isUpKey(key('up'))).toBe(true);
  });
});

// theme.keybindings adds vim's k/j and emacs' ctrl+p/ctrl+n to the arrows.
describe('isUpKey/isDownKey keybindings', () => {
  it('supports vim keybindings when vim is in the keybindings array', () => {
    expect(isUpKey({ name: 'up', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isUpKey({ name: 'k', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isUpKey({ name: 'p', ctrl: true, shift: false }, ['vim'])).toBeFalsy(); // Ctrl+P is emacs, not vim

    expect(isDownKey({ name: 'down', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isDownKey({ name: 'j', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isDownKey({ name: 'n', ctrl: true, shift: false }, ['vim'])).toBeFalsy(); // Ctrl+N is emacs, not vim
  });

  it('supports emacs keybindings when emacs is in the keybindings array', () => {
    expect(isUpKey({ name: 'up', ctrl: false, shift: false }, ['emacs'])).toBeTruthy();
    expect(isUpKey({ name: 'k', ctrl: false, shift: false }, ['emacs'])).toBeFalsy(); // k is vim, not emacs
    expect(isUpKey({ name: 'p', ctrl: true, shift: false }, ['emacs'])).toBeTruthy();

    expect(
      isDownKey({ name: 'down', ctrl: false, shift: false }, ['emacs']),
    ).toBeTruthy();
    expect(isDownKey({ name: 'j', ctrl: false, shift: false }, ['emacs'])).toBeFalsy(); // j is vim, not emacs
    expect(isDownKey({ name: 'n', ctrl: true, shift: false }, ['emacs'])).toBeTruthy();
  });

  it('supports both vim and emacs keybindings when both are in the keybindings array', () => {
    expect(
      isUpKey({ name: 'up', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isUpKey({ name: 'k', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isUpKey({ name: 'p', ctrl: true, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();

    expect(
      isDownKey({ name: 'down', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isDownKey({ name: 'j', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isDownKey({ name: 'n', ctrl: true, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
  });

  it('does not support vim and emacs bindings by default', () => {
    expect(isUpKey({ name: 'up', ctrl: false, shift: false })).toBeTruthy();
    expect(isUpKey({ name: 'k', ctrl: false, shift: false })).toBeFalsy();
    expect(isUpKey({ name: 'p', ctrl: true, shift: false })).toBeFalsy();

    expect(isDownKey({ name: 'down', ctrl: false, shift: false })).toBeTruthy();
    expect(isDownKey({ name: 'j', ctrl: false, shift: false })).toBeFalsy();
    expect(isDownKey({ name: 'n', ctrl: true, shift: false })).toBeFalsy();
  });
});
