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

// --- the selection model --------------------------------------------------
//
// The property above compares a styled run against a plain one, so it cannot
// see a bug that breaks both equally: a search that matches neither the
// composed nor the decomposed form of a name leaves both runs on the choice
// the prompt started on. The property below states the answer the prompt
// owes, computed from the names the generator handed it instead of from a
// second run of the prompt.

// The part of a name that follows its first letter: more of the same letters,
// a space and combining marks.
const tailArb = fc.string({
  unit: fc.constantFrom(...'aeino '.split(''), '\u0301', '\u0323'),
  maxLength: 4,
});

// A combining mark that composes with each of the head letters below ('a',
// 'e', 'i', 'n', 'o' all have both a precomposed acute and dot-below form):
// a name carrying one has two genuinely different canonical forms.
const markArb = fc.constantFrom('', '\u0301', '\u0323');

// A short list of choices whose names start with distinct letters: no name is
// a prefix of another, so a name typed on its own can only ever name the
// choice it came from. Each name is stored composed or decomposed and wrapped
// in one of the styles above.
const modelListArb = fc
  .uniqueArray(fc.constantFrom(...'aeino'.split('')), {
    minLength: 2,
    maxLength: 4,
  })
  .chain((heads) =>
    fc
      .array(fc.tuple(markArb, tailArb, styleArb, fc.boolean()), {
        minLength: heads.length,
        maxLength: heads.length,
      })
      .map((extras) =>
        heads.map((head, index) => {
          const [mark, tail, style, decomposed] = extras[index]!;
          return { head, mark, tail, style, decomposed };
        }),
      ),
  );

test.prop(
  [
    modelListArb,
    fc.integer({ min: 0, max: 3 }),
    fc.constantFrom('stored', 'flipped', 'unmatched'),
  ],
  { numRuns: 60 },
)(
  'typing a choice name selects that choice, whatever the canonical form on either side',
  async (items, targetSeed, typing) => {
    // A choice past the first: a search that misses stays on the choice the
    // prompt started on, so the miss must not be hidden by the fallback the
    // model predicts.
    const targetIndex = 1 + (targetSeed % (items.length - 1));
    const target = items[targetIndex]!;

    // What the prompt owes: the choice the typed name belongs to — or, for a
    // line no name starts with, the first choice the list starts on. Every
    // prefix of that line misses too, so the prompt never moves at all.
    const expectedIndex = typing === 'unmatched' ? 0 : targetIndex;

    // The line the user types: the name they read, in the canonical form the
    // config stored or in the other one, as a terminal may send it.
    const visible = `${target.head}${target.mark}${target.tail}`;
    const decomposed = typing === 'flipped' ? !target.decomposed : target.decomposed;
    const typed =
      typing === 'unmatched' ? 'z' : visible.normalize(decomposed ? 'NFD' : 'NFC');

    const choices = items.map(({ head, mark, tail, style, decomposed }, index) => ({
      name: style((head + mark + tail).normalize(decomposed ? 'NFD' : 'NFC')),
      value: `v${index}`,
    }));

    expect(await selectWith(choices, typed)).toBe(`v${expectedIndex}`);
  },
);
