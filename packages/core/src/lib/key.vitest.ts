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
  // The plan's truth table: both modifiers are strict, and `'any'` is the
  // explicit don't-care.
  it.each([
    { press: key('a'), label: 'a' },
    { press: key('a', false, true), label: 'A (shift)' },
    { press: key('a', true), label: 'ctrl+a' },
    { press: key('a', true, true), label: 'ctrl+shift+a' },
  ])('matches { name: a } against $label as the table says', ({ press, label }) => {
    const expected = label === 'a';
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

    // `'any'` drops one modifier and keeps the other strict.
    const anyCtrl = { name: 'a', ctrl: 'any' } as const;
    expect([
      matchKeypress(presses.a, anyCtrl),
      matchKeypress(presses.A, anyCtrl),
      matchKeypress(presses['ctrl+a'], anyCtrl),
      matchKeypress(presses['ctrl+shift+a'], anyCtrl),
    ]).toEqual([true, false, true, false]);

    const anyShift = { name: 'a', shift: 'any' } as const;
    expect([
      matchKeypress(presses.a, anyShift),
      matchKeypress(presses.A, anyShift),
      matchKeypress(presses['ctrl+a'], anyShift),
      matchKeypress(presses['ctrl+shift+a'], anyShift),
    ]).toEqual([true, true, false, false]);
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
    expect(matchKeypress(key('enter', false, true), 'shift+enter')).toBe(true);
    expect(matchKeypress(key('+'), '+')).toBe(true);
    expect(matchKeypress(key('+', true), 'ctrl++')).toBe(true);
  });

  it('keeps both modifiers strict, so a bare spec never fires on a chord', () => {
    // The #2677 rule: a shortcut written `a` must not fire on ctrl+a or on `A`.
    expect(matchKeypress(key('a', true), 'a')).toBe(false);
    expect(matchKeypress(key('a', true), { name: 'a' })).toBe(false);
    expect(matchKeypress(key('a', true, true), { name: 'a' })).toBe(false);
    expect(matchKeypress(key('a', false, true), 'a')).toBe(false);
    expect(matchKeypress(key('a', false, true), { name: 'a' })).toBe(false);
    expect(matchKeypress(key('a', false, true), 'A')).toBe(true);
    expect(matchKeypress(key('a'), 'A')).toBe(false);
    expect(matchKeypress(key('tab', false, true), 'tab')).toBe(false);
    expect(matchKeypress(key('tab', false, true), 'shift+tab')).toBe(true);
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

  it.each(['enter', 'return', '⏎'])('refuses the plain enter shortcut %s', (chord) => {
    // A prompt reads Enter to submit, so a shortcut can never take it.
    expect(() => formatKey(chord)).toThrow(
      '[@inquirer/core] "⏎" can never fire as a shortcut: the prompt reads enter to submit.',
    );
    expect(() => matchKeypress(key('a'), chord)).toThrow(/reads enter to submit/);
  });

  it.each([
    { name: 'enter' },
    { name: 'enter', ctrl: false, shift: false },
    { name: 'enter', shift: 'any' as const },
    { name: 'enter', ctrl: 'any' as const },
  ])('refuses the plain enter object spec %o', (spec) => {
    expect(() => formatKey(spec)).toThrow(/reads enter to submit/);
    expect(() => matchKeypress(key('a'), spec)).toThrow(/reads enter to submit/);
  });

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

  // Each comparison keeps both modifiers strict (#2677): a plain key matches
  // with neither held.
  const plain = (k: KeypressEvent): boolean => !k.ctrl && !k.shift;
  const reference = {
    isUpKey: (k: KeypressEvent, kb: ReadonlyArray<Keybinding> = []): boolean =>
      (plain(k) && k.name === 'up') ||
      (kb.includes('vim') && plain(k) && k.name === 'k') ||
      (kb.includes('emacs') && k.ctrl && !k.shift && k.name === 'p'),
    isDownKey: (k: KeypressEvent, kb: ReadonlyArray<Keybinding> = []): boolean =>
      (plain(k) && k.name === 'down') ||
      (kb.includes('vim') && plain(k) && k.name === 'j') ||
      (kb.includes('emacs') && k.ctrl && !k.shift && k.name === 'n'),
    isSpaceKey: (k: KeypressEvent): boolean => plain(k) && k.name === 'space',
    isBackspaceKey: (k: KeypressEvent): boolean => plain(k) && k.name === 'backspace',
    isTabKey: (k: KeypressEvent): boolean => plain(k) && k.name === 'tab',
    isNumberKey: (k: KeypressEvent): boolean => plain(k) && '1234567890'.includes(k.name),
    isEnterKey: (k: KeypressEvent): boolean =>
      plain(k) && (k.name === 'enter' || k.name === 'return'),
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

  it('leaves shift strict too, so a shifted key is another key', () => {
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
