import { stripVTControlCharacters, styleText } from 'node:util';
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

// A style wrapper a choice name, a message or a theme part can carry: the SGR
// pairs `styleText` emits (nothing at all under vitest, where stdout is not a
// TTY, hence `validateStream`), a 256-color and a truecolor pair (what `red`
// turns into on a color terminal). Never random escape soup: a prompt has to
// render these. OSC-8 hyperlinks are left to the skipped property below.
const wrapperArb = fc.constantFrom<(text: string) => string>(
  (text) => styleText('bold', text, { validateStream: false }),
  (text) => styleText('red', text, { validateStream: false }),
  (text) => styleText(['red', 'bold'], text, { validateStream: false }),
  (text) => `\u001b[38;5;154m${text}\u001b[39m`,
  (text) => `\u001b[38;2;255;0;0m${text}\u001b[39m`,
);

// Short text shaped like a name a user reads: latin letters, a space and two
// combining marks (so NFC and NFD differ), starting with a letter so it is
// never empty and shrinks to a character or two.
const headArb = fc.constantFrom(...'abcdeino'.split(''));
const tailArb = fc.string({
  unit: fc.constantFrom(...'abcdeino '.split(''), '\u0301', '\u0323'),
  maxLength: 7,
});
const wrappedTextArb = fc
  .tuple(headArb, tailArb, wrapperArb)
  .map(([head, tail, style]) => ({ plain: head + tail, styled: style(head + tail) }));

// Whole-line wrappers: one style around the whole visible text.
test.prop([wrappedTextArb, widthArb])(
  'wrapping a styled line paints the rows and geometry of the plain line',
  ({ plain, styled }, width) => {
    const expected = wrapContent(plain, width);
    const actual = wrapContent(styled, width);

    // Escape sequences take no column, so styling may not change a single
    // painted row. Rows are compared normalized (the renderer paints NFC) and
    // right-trimmed (trailing spaces are invisible; `wrapContent` keeps the
    // styled line's, because its `trimEnd` runs on a line ending in an escape).
    const paintedRows = (text: string) =>
      stripVTControlCharacters(text)
        .normalize()
        .split('\n')
        .map((row) => row.trimEnd());
    expect(paintedRows(actual.text)).toEqual(paintedRows(expected.text));

    // The geometry the screen manager places the cursor with is the plain one.
    expect(actual.lastRowWidth).toBe(expected.lastRowWidth);
    expect(actual.finalLineRows).toBe(expected.finalLineRows);
    expect(actual.totalRows).toBe(expected.totalRows);
  },
);

// A style boundary inside a visible grapheme — `styleText('bold', 'E')` with
// the combining mark outside the style — composes the mark with the `m` that
// terminates the escape sequence unless the normalizer only sees the stripped
// text (#2649).
const splitStyleArb = fc.constantFrom<(text: string) => string>((text) =>
  text === ''
    ? text
    : styleText('bold', text.slice(0, 1), { validateStream: false }) + text.slice(1),
);
const paintedRows = (text: string): string[] =>
  stripVTControlCharacters(text)
    .normalize()
    .split('\n')
    .map((row) => row.trimEnd());

test.prop([headArb, tailArb, splitStyleArb, widthArb])(
  'a style boundary inside a visible grapheme does not change the painted text',
  (head, tail, style, width) => {
    const plain = head + tail;
    const expected = wrapContent(plain, width);
    // The case #2649 fixed: the line fits on one row, so it never goes through
    // `wrapAnsi` (which normalizes the raw line again — see the TODO below).
    fc.pre(expected.totalRows === 1);
    const actual = wrapContent(style(plain), width);

    expect(paintedRows(actual.text)).toEqual(paintedRows(expected.text));
    expect(actual.lastRowWidth).toBe(expected.lastRowWidth);
  },
);

// TODO: upstream, not ours — `wrapContent` hands the raw styled line to
// `wrapAnsi` once it no longer fits on one row, and `wrapAnsi` normalizes what
// it is given, so a style boundary inside a grapheme still corrupts the escape
// that ends it: styleText('bold', 'a') + '\u0323a' at width 1 paints `aṃa` in
// one 3-column row (`[22m` + U+0323 became `[22ṃ`), where the plain `a\u0323a`
// wraps to two rows of 1. #2649 could only fix the single-row path (`fitSingleRow`,
// covered live above); the multi-row case is the open end of
// 43081j/fast-wrap-ansi#124, the same upstream issue as the `breakLines` skip
// at the top of this file and the OSC-8 one below ("a style boundary between a
// base and its mark", e.g. 'พล\x1b[31mั\x1b[39mง'). This property states the
// expected behavior and is skipped until the repo adopts a fast-wrap-ansi that
// wraps on graphemes. Re-enable by removing the `.skip` below.
test.skip.prop([headArb, tailArb, splitStyleArb, widthArb])(
  'a style boundary inside a grapheme wraps like the plain text',
  (head, tail, style, width) => {
    const plain = head + tail;
    const expected = wrapContent(plain, width);
    const actual = wrapContent(style(plain), width);

    expect(paintedRows(actual.text)).toEqual(paintedRows(expected.text));
    expect(actual.lastRowWidth).toBe(expected.lastRowWidth);
    expect(actual.totalRows).toBe(expected.totalRows);
  },
);

// TODO: fast-wrap-ansi does not wrap an OSC-8 hyperlink: the whole
// `\u001b]8;;url\u001b\\text\u001b]8;;\u001b\\` run stays on one row however wide
// it is (wrapContent(link('abcdefgh'), 4) is a single 8-column row). This
// property states the expected behavior and is skipped until the wrapper cuts
// inside a link. Re-enable by removing the `.skip` below.
const linkArb = fc.constantFrom<(text: string) => string>(
  (text) => `\u001b]8;;https://example.com/\u001b\\${text}\u001b]8;;\u001b\\`,
);
test.skip.prop([wrappedTextArb, linkArb, widthArb])(
  'an OSC-8 hyperlink wraps like its visible text',
  ({ plain }, link, width) => {
    const expected = wrapContent(plain, width);
    const actual = wrapContent(link(plain), width);
    expect(actual.totalRows).toBe(expected.totalRows);
    expect(actual.lastRowWidth).toBe(expected.lastRowWidth);
  },
);
