import { styleText } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import select from '../src/index.ts';

// Typed text a user could plausibly enter: digits, letters and the
// JS-numeric look-alikes ('2e1', '0x2', '2.0') that previously made the
// cursor jump to a bogus index. Choice names all start with 'p', a letter
// the generator never types, so name search can never move the cursor and
// only the digit-index rule is under test.
const typedChars = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'e',
  'E',
  'x',
  'X',
  'o',
  'O',
  'b',
  'c',
  '+',
  '-',
  '.',
  ' ',
];
const typedInput = fc.string({
  unit: fc.constantFrom(...typedChars),
  maxLength: 6,
});

const choices = Array.from({ length: 25 }, (_, index) => ({ value: `p${index + 1}` }));

test.prop([typedInput])(
  'typing a line only jumps the cursor when every character is a digit',
  async (input) => {
    const { answer, events } = await render(select, { message: 'Pick', choices });
    events.type(input);
    events.keypress('enter');
    const selected = await answer;

    // Every line state the prompt saw is a prefix of `input`, so the cursor
    // can only have jumped to the index one of those plain-digit prefixes
    // names — or still be at its starting point ('p1').
    const justified = new Set(['p1']);
    for (let end = 1; end <= input.length; end++) {
      const line = input.slice(0, end);
      if (/^\d+$/.test(line)) {
        const index = Number(line) - 1;
        if (index >= 0 && index < choices.length) justified.add(choices[index]!.value);
      }
    }

    expect(justified).toContain(selected);
  },
);

// A style wrapper a choice name can carry for display: the SGR pairs
// `styleText` emits (nothing at all under vitest, where stdout is not a TTY,
// hence `validateStream`), a 256-color and a truecolor pair, and an OSC-8
// link. Never random escape soup: the prompt has to render it.
const styleArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('bold', text, { validateStream: false }),
  (text) => styleText('red', text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
  (text) => `\u001b]8;;https://example.com\u001b\\${text}\u001b]8;;\u001b\\`,
);

// A choice name a user could read: lowercase letters, a space and two
// combining marks (so NFC and NFD differ), starting with a letter so the
// typed line is never a digit index and the visible text is never empty.
const nameArb = fc
  .tuple(
    fc.constantFrom(...'abcdeino'.split('')),
    fc.string({
      unit: fc.constantFrom(...'abcdeino '.split(''), '\u0301', '\u0323'),
      maxLength: 5,
    }),
  )
  .map(([head, tail]) => head + tail);

// A short list of choices, each name stored either composed or decomposed and
// wrapped in one of the styles above.
const listArb = fc.array(fc.tuple(nameArb, styleArb, fc.boolean()), {
  minLength: 1,
  maxLength: 4,
});

async function selectWith(
  choices: ReadonlyArray<{ name: string; value: string }>,
  typed: string,
): Promise<string> {
  const { answer, events } = await render(select, { message: 'Pick', choices });
  events.type(typed);
  events.keypress('enter');
  return answer;
}

test.prop([listArb, fc.nat(), fc.boolean()], { numRuns: 60 })(
  'typing the visible text of a styled or decomposed name selects what the plain list selects',
  async (items, targetIndex, typedDecomposed) => {
    const target = items[targetIndex % items.length]!;
    // The line the user types is the name they read, composed or decomposed.
    const typed = typedDecomposed
      ? target[0].normalize('NFD')
      : target[0].normalize('NFC');

    // The visible names, plain: the oracle the styled list is compared to.
    const plain = items.map(([name], index) => ({ name, value: `v${index}` }));
    // The same names as a config would hand them over: styled, and stored in
    // either canonical form.
    const styled = items.map(([name, style, decomposed], index) => ({
      name: style(decomposed ? name.normalize('NFD') : name.normalize('NFC')),
      value: `v${index}`,
    }));

    expect(await selectWith(styled, typed)).toBe(await selectWith(plain, typed));
  },
);
