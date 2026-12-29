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
      '\u001b[31mab',
      'cd\u001b[39m',
    ]);
    // The closing escape of a style wraps with the last row it paints.
    expect(hardWrapAnsi('abcdef\u001b[39m', 4)).toEqual(['abcd', 'ef\u001b[39m']);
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
    expect(hardWrapAnsi(link('abcdefgh'), 4)).toEqual([
      '\u001b]8;;https://example.com/\u001b\\abcd',
      `efgh\u001b]8;;\u001b\\`,
    ]);
    // A link terminated by BEL (a terminal's other terminator) wraps too.
    expect(hardWrapAnsi('\u001b]8;;https://example.com\u0007abc', 2)).toEqual([
      '\u001b]8;;https://example.com\u0007ab',
      'c',
    ]);
  });

  it('returns a line with nothing visible as is', () => {
    expect(hardWrapAnsi('\u001b[1m', 4)).toEqual(['\u001b[1m']);
    expect(hardWrapAnsi('', 4)).toEqual(['']);
  });
});
