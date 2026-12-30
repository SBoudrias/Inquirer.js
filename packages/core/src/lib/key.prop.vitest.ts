import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { formatKey, matchKeypress } from './key.ts';
import type { KeypressEvent, KeySpec } from './key.ts';

// A spec a user writes: the object form or its string form.
type KeySpecInput = string | KeySpec;

// A spec the parser accepts: the object form (`{ name: 'a' }`, `{ name: 'tab',
// shift: true }`) or its user-facing string (`'a'`, `'shift+tab'`, `'⏎'`).
const names = [
  'a',
  'b',
  't',
  'i',
  'm',
  'h',
  'space',
  'tab',
  'enter',
  'return',
  'up',
  'down',
  'left',
  'right',
  '⏎',
  '↑',
  '↓',
  '←',
  '→',
  '+',
  '1',
  '0',
  'A',
  'Z',
  '/',
  '?',
];

// ctrl+i, ctrl+j, ctrl+m, ctrl+h and ctrl+space are bytes another key owns:
// the parser refuses them, so no chord can name them.
const unreachable = new Set(['i', 'j', 'm', 'h', 'space', 'I', 'J', 'M', 'H']);
const chordNames = names.filter((name) => !unreachable.has(name));

const modifiersArb = fc.constantFrom(
  [] as string[],
  ['ctrl'],
  ['control'],
  ['shift'],
  ['ctrl', 'shift'],
);

const specStringArb: fc.Arbitrary<string> = fc
  .tuple(modifiersArb, fc.constantFrom(...names), fc.constantFrom(...chordNames))
  .map(([modifiers, plain, chord]) => {
    const hasCtrl = modifiers.some(
      (modifier) => modifier === 'ctrl' || modifier === 'control',
    );
    const name = hasCtrl ? chord : plain;
    return modifiers.length === 0 ? name : `${modifiers.join('+')}+${name}`;
  });

// `ctrl: 'any'` and `shift: false` (shift must not be held) are the object-only
// forms the string syntax has no spelling for, so they are left out here: the
// properties below are about the specs a user writes.
const specObjectArb: fc.Arbitrary<KeySpecInput> = fc
  .tuple(
    fc.constantFrom<undefined | boolean>(undefined, true, false),
    fc.constantFrom(...names),
    fc.constantFrom(...chordNames),
    fc.constantFrom<undefined | true | 'any'>(undefined, true, 'any'),
  )
  .map(([ctrl, plain, chord, shift]) => ({
    name: ctrl === true ? chord : plain,
    ...(ctrl === undefined ? {} : { ctrl }),
    ...(shift === undefined ? {} : { shift }),
  }));

const specArb = fc.oneof(specStringArb, specObjectArb);

// What readline hands the prompt: the name it decodes the byte to, plus the
// ctrl and shift flags. Enter arrives as either name; capitals as lowercase.
const pressArb: fc.Arbitrary<KeypressEvent> = fc.record({
  name: fc.constantFrom(
    'a',
    'b',
    't',
    'i',
    'm',
    'h',
    'space',
    'tab',
    'enter',
    'return',
    'up',
    'down',
    'left',
    'right',
    '+',
    '1',
    '0',
    '/',
  ),
  ctrl: fc.boolean(),
  shift: fc.boolean(),
});

test.prop([specArb, fc.array(pressArb)])(
  'formatKey then parse then match is the same spec',
  (spec, presses) => {
    const formatted = formatKey(spec);
    for (const press of presses) {
      expect(matchKeypress(press, formatted)).toBe(matchKeypress(press, spec));
    }
  },
);

test.prop([specArb])('formatKey prints a string it reads back as itself', (spec) => {
  const formatted = formatKey(spec);
  expect(formatKey(formatted)).toBe(formatted);
  // Nothing a user reads is an escape sequence or a control character.
  for (const character of formatted) {
    const code = character.codePointAt(0) ?? 0;
    expect(code >= 0x20 && code !== 0x7f).toBe(true);
  }
});

test.prop([specArb, specArb, fc.array(pressArb)])(
  'two specs that format alike match the same keypresses',
  (left, right, presses) => {
    if (formatKey(left) !== formatKey(right)) return;
    for (const press of presses) {
      expect(matchKeypress(press, left)).toBe(matchKeypress(press, right));
    }
  },
);

// The user-facing string a prompt prints in its help line is what a user types
// back: for every printable name, the printed glyph and the name it came from
// read the same press.
test.prop([fc.constantFrom('enter', 'up', 'down', 'left', 'right', 'tab', 'space')])(
  'a printed key cell matches the key it was made from',
  (name) => {
    const press: KeypressEvent = { name, ctrl: false, shift: false };
    expect(matchKeypress(press, formatKey(name))).toBe(true);
  },
);
