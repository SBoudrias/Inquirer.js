import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters, styleText } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import search from './src/index.ts';

// A choice name can carry terminal styling, and the screen renderer composes
// what it paints: the term compared against the active name, written to
// readline and handed to `source` is the text the user reads, in one canonical
// form. The generators below really produce those characters — `fc.string()`
// defaults to `unit: 'grapheme-ascii'` in fast-check 5, so it never emits an
// escape sequence or a combining mark, which is how such bugs went unseen.

// A style wrapper a name can carry: the SGR pairs `styleText` emits (nothing
// at all under vitest, where stdout is not a TTY, hence `validateStream`), a
// 256-color and a truecolor pair, and an OSC-8 link. Never random escape soup:
// the prompt has to render it.
const styleArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('bold', text, { validateStream: false }),
  (text) => styleText('red', text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
  (text) => `\u001b]8;;https://example.com\u001b\\${text}\u001b]8;;\u001b\\`,
);

// A name a user could read: lowercase letters, a space and two combining marks
// (so NFC and NFD differ), starting with a letter so it is never empty and
// short enough to shrink to a character or two.
const nameArb = fc
  .tuple(
    fc.constantFrom(...'abcdeino'.split('')),
    fc.string({
      unit: fc.constantFrom(...'abcdeino '.split(''), '\u0301', '\u0323'),
      maxLength: 4,
    }),
  )
  .map(([head, tail]) => head + tail);

// The name as the config states it (styled, composed or decomposed right in
// the string) and the term the user typed: the same text, in either canonical
// form. The fake source returns the choice whatever the term, so the active
// choice is always the styled name.
const scenarioArb = fc
  .tuple(nameArb, styleArb, fc.boolean(), fc.boolean())
  .map(([name, style, storedDecomposed, typedDecomposed]) => ({
    visible: name.normalize('NFC'),
    stored: style(storedDecomposed ? name.normalize('NFD') : name.normalize('NFC')),
    typed: typedDecomposed ? name.normalize('NFD') : name.normalize('NFC'),
  }));

test.prop([scenarioArb], { numRuns: 40 })(
  'tab on a query equal to the visible name keeps the query as the user typed it',
  async ({ stored, typed }) => {
    const terms: Array<string | undefined> = [];
    const source = (term?: string) => {
      terms.push(term);
      return [{ name: stored, value: 'v' }];
    };
    const { answer, events, nextRender } = await render(search, {
      message: 'Pick',
      source,
    });

    events.type(typed);
    await nextRender();
    events.keypress('tab');
    await setImmediate();

    // There is nothing to complete: the query the prompt holds — the term it
    // hands to `source` — is still the characters the user typed, neither the
    // styled name from the config nor the composed spelling of it. (The screen
    // itself paints NFC, so it can show neither form's bytes.)
    expect(terms.at(-1)).toBe(typed);
    // `source` is first called with no term at all; every term after it is the
    // visible text, never the styled name it came from.
    for (const term of terms) {
      if (typeof term !== 'string') continue;
      expect(term).toBe(stripVTControlCharacters(term));
    }

    events.keypress('enter');
    await expect(answer).resolves.toBe('v');
  },
);

test.prop([scenarioArb], { numRuns: 40 })(
  'a rejected exact match shows the validation error and keeps the typed term',
  async ({ stored, typed }) => {
    const terms: Array<string | undefined> = [];
    const source = (term?: string) => {
      terms.push(term);
      return [{ name: stored, value: 'v' }];
    };
    const signal = new AbortController();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Pick',
        source,
        validate: () => 'Not this one',
      },
      { signal: signal.signal },
    );

    events.type(typed);
    await nextRender();
    events.keypress('enter');
    await nextRender();

    try {
      // The query names the active choice, so the prompt restores it as typed
      // and shows the error — instead of resetting the line to the config's
      // styled (or composed) spelling and searching that.
      expect(getScreen()).toContain('Not this one');
      expect(terms.at(-1)).toBe(typed);
    } finally {
      // The validation never accepts, so the prompt only closes on abort.
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
