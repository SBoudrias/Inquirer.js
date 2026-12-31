import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { formatKey, matchKeypress } from './key.ts';
import type { KeypressEvent } from './key.ts';

// A spec a user writes: the object form or its string form.
type SpecObject = { name: string; ctrl?: boolean; shift?: boolean };
type KeySpecInput = string | SpecObject;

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

const modifiersArb = fc.constantFrom(
  [] as string[],
  ['ctrl'],
  ['control'],
  ['shift'],
  ['ctrl', 'shift'],
);

const specStringArb: fc.Arbitrary<string> = fc
  .tuple(modifiersArb, fc.constantFrom(...names))
  .map(([modifiers, name]) => [...modifiers, name].join('+'));

// Both modifiers are strict, so the object form round-trips like the string
// one — including `ctrl: false` and `shift: false`.
const specObjectArb: fc.Arbitrary<KeySpecInput> = fc
  .tuple(
    fc.constantFrom<undefined | boolean>(undefined, true, false),
    fc.constantFrom(...names),
    fc.constantFrom<undefined | boolean>(undefined, true, false),
  )
  .map(([ctrl, name, shift]) => ({
    name,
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

// The help line prints `formatKey(spec)` and the user types it back: for every
// spec a user can write, the printed label must match exactly the keypresses
// the spec matches, print again unchanged, and hold no control character. A
// unit test only covers the few specs it names.
test.prop([specArb, fc.array(pressArb)])(
  'formatKey prints a label that reads back as the spec it came from',
  (spec, presses) => {
    const label = formatKey(spec);
    for (const press of presses) {
      expect(matchKeypress(press, label)).toBe(matchKeypress(press, spec));
    }
    expect(formatKey(label)).toBe(label);
    for (const character of label) {
      const code = character.codePointAt(0) ?? 0;
      expect(code >= 0x20 && code !== 0x7f).toBe(true);
    }
  },
);
