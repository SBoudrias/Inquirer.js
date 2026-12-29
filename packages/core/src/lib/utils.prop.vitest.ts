import { stripVTControlCharacters } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { breakLines, wrapContent } from './utils.ts';

// The visible graphemes of the wrapped text, in order: ANSI escape codes the
// wrapper inserts at line breaks are stripped, and whitespace-only graphemes
// are dropped because trailing spaces are trimmed on each line.
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const visibleGraphemes = (text: string): string[] =>
  [...segmenter.segment(stripVTControlCharacters(text).normalize())]
    .map(({ segment }) => segment)
    .filter((segment) => !/\s/u.test(segment));

// Any text hard-wrapped at any width. The grapheme unit builds strings from
// whole clusters (combining marks, emoji sequences included), which is
// exactly the class of content that gets split today.
const contentArb = fc.string({ unit: 'grapheme', maxLength: 30 });
const widthArb = fc.integer({ min: 1, max: 40 });

// TODO: fast-wrap-ansi hard-wraps by code point after NFC normalization, so
// combining marks get stranded at the start of the next line (e.g.
// breakLines('abcdq\u0301\u0323x', 5)). This property documents the expected
// behavior and is skipped until the root cause — tracked upstream as
// 43081j/fast-wrap-ansi#124 — is fixed and the repo adopts the bumped
// fast-wrap-ansi. Re-enable by removing the `.skip` below.
test.skip.prop([contentArb, widthArb])(
  'hard wrap keeps every visible grapheme, in order',
  (content, width) => {
    const wrapped = breakLines(content, width);
    expect(visibleGraphemes(wrapped)).toEqual(visibleGraphemes(content));
  },
);

// Visible pieces the prompts style and paint: single-width text, combining
// marks that compose with the character before them, and the SGR sequences
// prompts wrap around them.
const visiblePieceArb = fc.constantFrom(
  'E\u0301',
  'a\u0308',
  'n\u0303',
  'q\u0301\u0323',
  '\u0323x',
  '\u0301',
  'x',
  ' ',
);
const sgrArb = fc.constantFrom(
  '\u001b[1m',
  '\u001b[2m',
  '\u001b[22m',
  '\u001b[31m',
  '\u001b[39m',
);
const styledArb = fc
  .array(fc.oneof(visiblePieceArb, sgrArb), { maxLength: 12 })
  .map((parts) => parts.join(''));

test.prop([styledArb, fc.integer({ min: 20, max: 60 })])(
  'styled text measures like its plain visible text when it fits a single row',
  (styled, width) => {
    const plain = stripVTControlCharacters(styled);
    const wrappedStyled = wrapContent(styled, width);
    const wrappedPlain = wrapContent(plain, width);

    // The escapes must survive intact: only the visible text may be normalized.
    // Trailing whitespace is trimmed on both sides because a line that ends
    // with an escape keeps the space a plain line drops (`trimEnd()` cannot see
    // past the escape); that trimming difference is wider than normalization.
    expect(stripVTControlCharacters(wrappedStyled.text).normalize().trimEnd()).toBe(
      stripVTControlCharacters(wrappedPlain.text).normalize().trimEnd(),
    );
    expect(wrappedStyled.lastRowWidth).toBe(wrappedPlain.lastRowWidth);
    expect(wrappedStyled.finalLineRows).toBe(wrappedPlain.finalLineRows);
    expect(wrappedStyled.totalRows).toBe(wrappedPlain.totalRows);
  },
);
