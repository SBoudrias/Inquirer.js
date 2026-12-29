import { stripVTControlCharacters, styleText } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import confirm from './src/index.ts';

// Theme keywords may be styled (`yes: styleText('green', 'Oui')`): matching
// them and showing their initial reads the text the user sees, while the
// answer and the error message display the keyword as given. The generators
// below really produce escape sequences and combining marks — `fc.string()`
// defaults to `unit: 'grapheme-ascii'` in fast-check 5, so it never emits
// either, which is how such bugs went unseen.

// A style wrapper a keyword can carry: the SGR pairs `styleText` emits
// (nothing at all under vitest, where stdout is not a TTY, hence
// `validateStream`), a 256-color and a truecolor pair, and an OSC-8 link.
// Never random escape soup: the prompt has to render it.
const styleArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('green', text, { validateStream: false }),
  (text) => styleText('red', text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
  (text) => `\u001b]8;;https://example.com\u001b\\${text}\u001b]8;;\u001b\\`,
);

// A keyword a locale could use: lowercase letters and two combining marks (so
// NFC and NFD differ), starting with a letter so the initial is a letter and
// short enough to shrink to one or two characters.
const wordArb = fc
  .tuple(
    fc.constantFrom(...'abcdeino'.split('')),
    fc.string({
      unit: fc.constantFrom(...'abcdeino'.split(''), '\u0301', '\u0323'),
      maxLength: 4,
    }),
  )
  .map(([head, tail]) => head + tail);

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const firstGrapheme = (text: string): string =>
  [...segmenter.segment(text)][0]?.segment ?? '';

test.prop([wordArb, styleArb, wordArb, styleArb])(
  'the hint shows the first visible letter of a styled keyword',
  async (yesWord, yesStyle, noWord, noStyle) => {
    const { answer, events, getScreen } = await render(confirm, {
      message: 'Go?',
      theme: { keywords: { yes: yesStyle(yesWord), no: noStyle(noWord) } },
    });

    // The keyword is shown as given; the hint takes the first grapheme the user
    // reads, lowercased, with the default side uppercased by confirmDefault.
    // The screen paints NFC, so a hint built from a decomposed initial is
    // compared composed.
    const yesInitial = firstGrapheme(yesWord).toLowerCase();
    const noInitial = firstGrapheme(noWord).toLowerCase();
    const expectedHint = `(${yesInitial.toUpperCase()}/${noInitial})`.normalize();
    expect(getScreen()).toContain(expectedHint);

    events.keypress('enter');
    await expect(answer).resolves.toBe(true);
  },
);

test.prop([wordArb, styleArb, wordArb, styleArb, fc.boolean(), fc.boolean()])(
  'typing the visible keyword answers what the plain keyword answers',
  async (yesWord, yesStyle, noWord, noStyle, answerYes, decomposed) => {
    const word = answerYes ? yesWord : noWord;
    // The line the user types is the keyword they read, composed or decomposed.
    const typed = decomposed ? word.normalize('NFD') : word.normalize('NFC');

    const styled = await render(confirm, {
      message: 'Go?',
      theme: { keywords: { yes: yesStyle(yesWord), no: noStyle(noWord) } },
    });
    styled.events.type(typed);
    styled.events.keypress('enter');

    const plain = await render(confirm, {
      message: 'Go?',
      theme: { keywords: { yes: yesWord, no: noWord } },
    });
    plain.events.type(typed);
    plain.events.keypress('enter');

    expect(await styled.answer).toBe(await plain.answer);
    // Styling is display-only: the keyword it carries is the word itself.
    expect(stripVTControlCharacters(yesStyle(yesWord))).toBe(yesWord);
  },
);
