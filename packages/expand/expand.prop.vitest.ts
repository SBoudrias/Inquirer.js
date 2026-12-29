import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters, styleText } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import expand from './src/index.ts';

// A choice key can carry terminal styling for display only: the key a user
// types, the key the prompt compares and the key it shows are the text the
// user reads. The generators below really produce escape sequences — and, for
// the canonical case, combining marks — which `fc.string()` never does: it
// defaults to `unit: 'grapheme-ascii'` in fast-check 5.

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

// Expand's key type spells out the plain letters a user can type (`h` is the
// prompt's help key), and it names the letter the user reads: a styled or
// accented key is cast the way the prompt's own tests cast it.
type Key = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';
const plainLetterArb = fc.constantFrom<Key>('a', 'b', 'c', 'd', 'e', 'f', 'g');

type KeyedChoice = { value: string; key: Key; visibleKey: string };

function keyedChoice(key: string): KeyedChoice {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const cast = key as Key;
  return {
    value: `v-${stripVTControlCharacters(key)}`,
    key: cast,
    visibleKey: stripVTControlCharacters(key).normalize(),
  };
}

// A short list of choices whose keys are distinct letters, each wrapped in one
// of the styles above.
const choicesArb = fc
  .uniqueArray(fc.tuple(plainLetterArb, styleArb), {
    minLength: 1,
    maxLength: 4,
    selector: ([letter]) => letter,
  })
  .map((items) => items.map(([letter, style]) => keyedChoice(style(letter))));

// Type a key, press Enter, and report the answer — undefined when the prompt
// refused the key and stayed open, which closes it through the abort signal.
async function answerAfterKey(
  choices: ReadonlyArray<KeyedChoice>,
  typed: string,
): Promise<string | undefined> {
  const signal = new AbortController();
  const { answer, events } = await render(
    expand,
    {
      message: 'Pick',
      expanded: true,
      choices: choices.map(({ value, key, visibleKey }) => ({
        value,
        key,
        name: `Choice ${visibleKey}`,
      })),
    },
    { signal: signal.signal },
  );

  let settled: string | undefined;
  void answer.then(
    (value) => {
      settled = value;
    },
    () => {},
  );

  events.type(typed);
  events.keypress('enter');
  await setImmediate();
  signal.abort();
  await answer.catch(() => {});

  return settled;
}

// A styled key typed as its visible text selects the choice the same plain key
// selects (#2648).
test.prop([choicesArb, fc.nat()], { numRuns: 40 })(
  'typing the visible text of a styled key selects what the plain key selects',
  async (choices, targetIndex) => {
    const target = choices[targetIndex % choices.length]!;
    const typed = target.visibleKey;
    const plainKeys = choices.map(({ visibleKey }) => keyedChoice(visibleKey));

    const actual = await answerAfterKey(choices, typed);
    // The keys are distinct visible texts, so the typed one names this choice
    // — and the answer is not `undefined` (a refused key stays open).
    expect(actual).toBe(target.value);
    expect(actual).toBe(await answerAfterKey(plainKeys, typed));
  },
);

// TODO: expand compares `stripVTControlCharacters(choice.key) === answer`
// without normalizing either side, so a key typed in the other canonical form
// is refused: choices [{ key: '\u00e1', name: 'Alpha', value: 'A' }, ...],
// expanded: true, type 'a\u0301', Enter → `> "á" isn't an available option`
// and the prompt never settles; the reverse — a decomposed key with a composed
// query — fails the same way. select (#2645) and rawlist and search (#2646)
// match both forms. This property states the expected behavior and is skipped
// until expand normalizes the comparison too. Re-enable by removing the
// `.skip` below.
const accentedArb = fc
  .tuple(plainLetterArb, fc.constantFrom('', '\u0301', '\u0323'))
  .map(([letter, mark]) => letter + mark);
const accentedChoicesArb = fc
  .array(accentedArb, { minLength: 1, maxLength: 4 })
  .filter((keys) => new Set(keys.map((key) => key.normalize())).size === keys.length)
  .map((keys) => keys.map((key) => keyedChoice(key.normalize('NFC'))));

test.skip.prop([accentedChoicesArb, fc.nat(), fc.boolean()], { numRuns: 40 })(
  'a key typed in the other canonical form selects the same choice',
  async (choices, targetIndex, typedDecomposed) => {
    const target = choices[targetIndex % choices.length]!;
    const typed = typedDecomposed
      ? target.visibleKey.normalize('NFD')
      : target.visibleKey.normalize('NFC');

    expect(await answerAfterKey(choices, typed)).toBe(
      await answerAfterKey(choices, target.visibleKey),
    );
  },
);
