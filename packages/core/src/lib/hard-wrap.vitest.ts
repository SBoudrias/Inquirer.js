import { describe, expect, it } from 'vitest';
import { hardWrapAnsi } from './hard-wrap.ts';

const link = (text: string): string =>
  `\u001b]8;;https://example.com/\u001b\\${text}\u001b]8;;\u001b\\`;

describe('hardWrapAnsi', () => {
  it('breaks between grapheme clusters, never between a mark and its base', () => {
    expect(hardWrapAnsi('a\u0301b\u0301c', 1)).toEqual(['a\u0301', 'b\u0301', 'c']);
    expect(hardWrapAnsi('abcd\u0323e', 4)).toEqual(['abcd\u0323', 'e']);
    // A mark behind a space belongs to that space: neither may start a row.
    expect(hardWrapAnsi('a \u0301b', 1)).toEqual(['a', ' \u0301', 'b']);
  });

  it('counts wide glyphs in columns and moves them whole to the next row', () => {
    expect(hardWrapAnsi('日本語', 2)).toEqual(['日', '本', '語']);
    expect(hardWrapAnsi('日本', 1)).toEqual(['日', '本']);
  });

  it('keeps an escape sequence with the cluster it opens', () => {
    expect(hardWrapAnsi('\u001b[31mabcd\u001b[39m', 2)).toEqual([
      '\u001b[31mab\u001b[39m',
      '\u001b[31mcd\u001b[39m',
    ]);
    // The closing escape of a style wraps with the last row it paints.
    expect(hardWrapAnsi('abcdef\u001b[39m', 4)).toEqual(['abcd', 'ef\u001b[39m']);
  });

  it('closes and reopens an open style on every row it spans', () => {
    // A caller that paints one row on its own — a clipped page, a scrolled-out
    // list row — must paint the same glyphs and leak nothing.
    expect(hardWrapAnsi('\u001b[1m\u001b[31mabcdef\u001b[0m', 3)).toEqual([
      '\u001b[1m\u001b[31mabc\u001b[22m\u001b[39m',
      '\u001b[1m\u001b[31mdef\u001b[0m',
    ]);
    // Colors set by their extended parameters are tracked like the basic ones.
    expect(hardWrapAnsi('\u001b[38;2;255;0;0mabcdef\u001b[39m', 3)).toEqual([
      '\u001b[38;2;255;0;0mabc\u001b[39m',
      '\u001b[38;2;255;0;0mdef\u001b[39m',
    ]);
    expect(hardWrapAnsi('\u001b[38;5;154mabc\u001b[39m', 2)).toEqual([
      '\u001b[38;5;154mab\u001b[39m',
      '\u001b[38;5;154mc\u001b[39m',
    ]);
  });

  it('keeps an escape that closes a style on the row it closed', () => {
    // The close belongs to the row it ends, not to the cluster after it.
    expect(hardWrapAnsi('\u001b[31mabc\u001b[39mdef', 3)).toEqual([
      '\u001b[31mabc\u001b[39m',
      'def',
    ]);
  });

  it('reopens the color that was set last when colors nest', () => {
    // How chalk and friends nest colors: the inner close is replaced by the
    // outer color again, so the text after it is red — and so is the next row.
    expect(hardWrapAnsi('\u001b[31ma\u001b[32mb\u001b[31mcd\u001b[39m', 3)).toEqual([
      '\u001b[31ma\u001b[32mb\u001b[31mc\u001b[39m',
      '\u001b[31md\u001b[39m',
    ]);
    // A color set over another one replaces it rather than being reopened
    // beside it (`\u001b[31m\u001b[32m` would paint green over red anyway).
    expect(hardWrapAnsi('\u001b[31ma\u001b[32mbcd\u001b[39m', 2)).toEqual([
      '\u001b[31ma\u001b[32mb\u001b[39m',
      '\u001b[32mcd\u001b[39m',
    ]);
    // Background colors are their own group: a foreground one leaves them be.
    expect(hardWrapAnsi('\u001b[41m\u001b[31ma\u001b[42mbcd\u001b[0m', 2)).toEqual([
      '\u001b[41m\u001b[31ma\u001b[42mb\u001b[39m\u001b[49m',
      '\u001b[31m\u001b[42mcd\u001b[0m',
    ]);
  });

  it('wraps a style boundary inside a grapheme without moving a break', () => {
    // `\u001b[22m` sits between `a` and the mark that composes with it: both
    // rows and the escape stay where the visible text puts them.
    expect(hardWrapAnsi('\u001b[1ma\u001b[22m\u0323a', 1)).toEqual([
      '\u001b[1ma\u001b[22m\u0323',
      'a',
    ]);
  });

  it('wraps an OSC-8 hyperlink like its visible text', () => {
    // The link is closed on the row it leaves and reopened on the next one, so
    // a clipped row neither stays clickable nor makes the rows after it one.
    expect(hardWrapAnsi(link('abcdefgh'), 4)).toEqual([link('abcd'), link('efgh')]);
    // A link terminated by BEL (a terminal's other terminator) wraps too.
    expect(hardWrapAnsi('\u001b]8;;https://example.com\u0007abcdef', 3)).toEqual([
      '\u001b]8;;https://example.com\u0007abc\u001b]8;;\u0007',
      '\u001b]8;;https://example.com\u0007def',
    ]);
    // As does one terminated by the 8-bit ST, which `stripVTControlCharacters`
    // strips as well.
    expect(hardWrapAnsi('\u001b]8;;https://example.com\u009cabcdef', 3)).toEqual([
      '\u001b]8;;https://example.com\u009cabc\u001b]8;;\u009c',
      '\u001b]8;;https://example.com\u009cdef',
    ]);
  });

  it('returns a line with nothing visible as is', () => {
    expect(hardWrapAnsi('\u001b[1m', 4)).toEqual(['\u001b[1m']);
    expect(hardWrapAnsi('', 4)).toEqual(['']);
  });
});
