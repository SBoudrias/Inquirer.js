import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { formatKey, matchKeypress } from './key.ts';
import type { KeypressEvent } from './key.ts';

// A spec a user writes: the object form or its string form.
type SpecObject = { name: string; ctrl?: boolean | 'any'; shift?: boolean | 'any' };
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

// ctrl+i, ctrl+j, ctrl+m, ctrl+h and ctrl+space are bytes another key owns:
// the parser refuses them, so no chord can name them.
const unreachable = new Set(['i', 'j', 'm', 'h', 'space', 'I', 'J', 'M', 'H']);
const chordNames = names.filter((name) => !unreachable.has(name));

// A prompt reads Enter to submit, so a spec on `enter` that neither ctrl nor
// shift qualifies is refused: the generator spells it `shift+enter` instead, the
// way a user who wants it as a shortcut must.
const isEnterName = (name: string): boolean =>
  name === 'enter' || name === 'return' || name === '⏎';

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
    if (modifiers.length === 0) return isEnterName(name) ? `shift+${name}` : name;
    return `${modifiers.join('+')}+${name}`;
  });

// Both modifiers are strict, so the object form round-trips like the string
// one — including `ctrl: false` and `shift: false`. Only the don't-care values
// (`ctrl: 'any'`, `shift: 'any'`) have no string spelling, and are left out of
// this generator: the property below is about the specs a user writes.
const specObjectArb: fc.Arbitrary<KeySpecInput> = fc
  .tuple(
    fc.constantFrom<undefined | boolean>(undefined, true, false),
    fc.constantFrom(...names),
    fc.constantFrom(...chordNames),
    fc.constantFrom<undefined | boolean>(undefined, true, false),
  )
  .map(([ctrl, plain, chord, shift]) => {
    const name = ctrl === true ? chord : plain;
    const qualified =
      ctrl === true || shift === true || !isEnterName(name) ? shift : true;
    return {
      name,
      ...(ctrl === undefined ? {} : { ctrl }),
      ...(qualified === undefined ? {} : { shift: qualified }),
    };
  });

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
