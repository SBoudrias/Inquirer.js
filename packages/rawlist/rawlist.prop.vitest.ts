import { setImmediate } from 'node:timers/promises';
import { styleText } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import rawlist from './src/index.ts';

// What a user could type: any printable text, padded with whitespace — the
// padding matters because surrounding whitespace is accepted (and used to
// hide bugs, e.g. #2280).
const pad = fc.string({ unit: fc.constantFrom(' ', '\t'), maxLength: 3 });
const typedInput = fc
  .tuple(pad, fc.string({ maxLength: 6 }), pad)
  .map(([before, core, after]) => `${before}${core}${after}`);

const choicesArb = fc
  .array(fc.option(fc.string({ minLength: 1, maxLength: 3 })), {
    minLength: 1,
    maxLength: 12,
  })
  .map((keys) => keys.map((key, i) => (key == null ? { value: i } : { value: i, key })));

// Type the input, press enter, and report the value rawlist settled on —
// undefined when the input was rejected. Aborting afterwards closes the
// prompt whenever the input didn't settle, so runs never leak a prompt.
async function submit(
  choices: ReadonlyArray<{ value: number; key?: string }>,
  input: string,
): Promise<number | undefined> {
  const signal = new AbortController();
  const { answer, events } = await render(
    rawlist,
    { message: 'Pick', choices },
    { signal: signal.signal },
  );

  let settled: number | undefined;
  void answer.then(
    (value) => {
      settled = value;
    },
    () => {},
  );

  events.type(input);
  events.keypress('enter');
  await setImmediate();
  signal.abort();
  await answer.catch(() => {});

  return settled;
}

test.prop([choicesArb, typedInput])(
  'selects a choice only by its exact (trimmed) key or a plain digit index',
  async (choices, input) => {
    const selected = await submit(choices, input);
    if (selected === undefined) return; // rejected input: a valid outcome

    const trimmed = input.trim();
    const key = choices[selected]!.key ?? String(selected + 1);
    const byKey = key === input || key === trimmed;
    const byIndex =
      /^\d+$/.test(trimmed) && Number.parseInt(trimmed, 10) === selected + 1;
    expect(byKey || byIndex).toBe(true);
  },
);

// --- display styling and canonical equivalence ----------------------------
//
// A key or a name may carry ANSI for display only: what is compared, typed and
// answered is the text the user reads, and the renderer paints NFC, so a
// decomposed form typed at the terminal is the same text as a composed name.
// The generators below really produce those characters — `fc.string()` defaults
// to `unit: 'grapheme-ascii'` in fast-check 5, so it never emits an escape
// sequence or a combining mark, which is how a week of such bugs went unseen.

// A style wrapper a key can carry: the SGR pairs `styleText` emits (nothing at
// all under vitest, where stdout is not a TTY, hence `validateStream`), a
// 256-color and a truecolor pair, and an OSC-8 link. Never random escape soup:
// the prompt has to render it.
const styleArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('bold', text, { validateStream: false }),
  (text) => styleText('red', text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
  (text) => `\u001b]8;;https://example.com\u001b\\${text}\u001b]8;;\u001b\\`,
);

// A key a user could type: lowercase letters, a space and two combining marks
// (so NFC and NFD differ), starting with a letter so it is never a digit index
// and never empty. Short enough to shrink to a character or two.
const letterArb = fc.constantFrom(...'abcdeino'.split(''));
const nameArb = fc
  .tuple(
    letterArb,
    fc.string({
      unit: fc.constantFrom(...'abcdeino '.split(''), '\u0301', '\u0323'),
      maxLength: 4,
    }),
  )
  .map(([head, tail]) => head + tail);

type KeyedChoice = { value: number; key: string; name: string };

// A short list of choices whose keys are distinct visible texts, each stored
// composed or decomposed, one of them possibly styled.
const keyedChoicesArb = fc
  .uniqueArray(fc.tuple(nameArb, styleArb, fc.boolean()), {
    minLength: 1,
    maxLength: 4,
    selector: ([name]) => name.normalize(),
  })
  .map((items) =>
    items.map(([key, style, decomposed], index) => ({
      value: index,
      plainKey: key,
      key: style(decomposed ? key.normalize('NFD') : key.normalize('NFC')),
      name: `Choice ${index}`,
    })),
  );

// Typed keys followed by Enter; `undefined` when the prompt never settled
// (an input it refused stays open instead of answering).
async function answerAfterKeys(
  choices: ReadonlyArray<KeyedChoice>,
  keys: ReadonlyArray<string>,
): Promise<number | undefined> {
  const signal = new AbortController();
  const { answer, events } = await render(
    rawlist,
    { message: 'Pick', choices },
    { signal: signal.signal },
  );

  let settled: number | undefined;
  void answer.then(
    (value) => {
      settled = value;
    },
    () => {},
  );

  for (const key of keys) {
    if (key === 'down') events.keypress('down');
    else events.type(key);
  }
  events.keypress('enter');
  await setImmediate();
  signal.abort();
  await answer.catch(() => {});

  return settled;
}

test.prop([keyedChoicesArb, fc.nat(), fc.boolean()], { numRuns: 60 })(
  'typing the visible text of a styled or decomposed key selects what the plain keys select',
  async (choices, targetIndex, typedDecomposed) => {
    const target = choices[targetIndex % choices.length]!;
    const typed = typedDecomposed
      ? target.plainKey.normalize('NFD')
      : target.plainKey.normalize('NFC');

    const plainKeys = choices.map(({ value, plainKey, name }) => ({
      value,
      key: plainKey,
      name,
    }));

    const actual = await answerAfterKeys(choices, [typed]);
    // The keys are distinct visible texts, so the typed one names this choice
    // — and the answer is not `undefined` (a refused input stays open).
    expect(actual).toBe(target.value);
    expect(actual).toBe(await answerAfterKeys(plainKeys, [typed]));
  },
);

test.prop([keyedChoicesArb, fc.integer({ min: 1, max: 6 })], { numRuns: 60 })(
  'arrow keys step over styled keys the same way as over plain ones',
  async (choices, steps) => {
    // The key the arrows land on is written into the input line and into the
    // value the answer line shows: a styled key enters both as its visible
    // text, so the choice it names is the one Enter selects. `answerAfterKeys`
    // presses Enter itself, so the keys below are the arrow presses only.
    const plainKeys = choices.map(({ value, plainKey, name }) => ({
      value,
      key: plainKey,
      name,
    }));
    const keys = Array.from({ length: steps }, () => 'down');

    const actual = await answerAfterKeys(choices, keys);
    // One Down from an empty line lands on the first choice, so the prompt
    // always settles: an `undefined` here would mean both lists refused the
    // arrowed key and the comparison proved nothing.
    expect(actual).toBeDefined();
    expect(actual).toBe(await answerAfterKeys(plainKeys, keys));
  },
);
