import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { breakLines, wrapContent } from './utils.ts';

const visibleLines = (content: string): string[] =>
  stripVTControlCharacters(content).split('\n');

describe('breakLines', () => {
  it('wraps prompt text at terminal columns when spaces could word-wrap earlier', () => {
    const content =
      '\u001B[34m?\u001B[39m \u001B[1mType a long line that wraps to see cursor bug:\u001B[22m hello world';

    expect(visibleLines(breakLines(content, 20))).toEqual([
      '? Type a long line t',
      'hat wraps to see cur',
      'sor bug: hello world',
    ]);
  });

  it('hard wraps continuous strings that exceed the terminal width', () => {
    const content = 'Go to https://example.com/some/really-long-url';

    expect(visibleLines(breakLines(content, 15))).toEqual([
      'Go to https://e',
      'xample.com/some',
      '/really-long-ur',
      'l',
    ]);
  });

  it('normalizes decomposed Unicode on single-line inputs that fit within width', () => {
    expect(breakLines('Continue? (E\u0301/n)', 80)).toBe('Continue? (É/n)');
  });

  it('wraps wide CJK characters accurately when display width exceeds columns', () => {
    expect(breakLines('日本語テスト', 6)).toBe('日本語\nテスト');
    expect(breakLines('日本語', 6)).toBe('日本語');
  });

  it('handles single-width UI symbols and Latin-1 characters accurately', () => {
    const helpLine = '\u001B[1m↑↓\u001B[22m \u001B[2mnavigate • ⏎ select\u001B[22m';
    expect(breakLines(helpLine, 80)).toBe(helpLine);
    expect(breakLines(' ◯ Sélectionner l’option', 80)).toBe(' ◯ Sélectionner l’option');
    expect(breakLines('❯ ◉ Choice item', 8)).toBe('❯ ◉ Choi\nce item');
  });

  it('normalizes styled text without composing a combining mark into an escape terminator', () => {
    // A combining mark after a closing escape must not compose with its `m`.
    expect(breakLines('\u001B[1mE\u001B[22m\u0301', 80)).toBe(
      '\u001B[1mE\u001B[22m\u0301',
    );
    // Nor may a combining mark inside a styled run eat the opening escape.
    expect(breakLines('\u001B[1m\u0323x\u001B[22m', 80)).toBe(
      '\u001B[1m\u0323x\u001B[22m',
    );
  });

  it('falls back to wide measurement for variation selectors and combining marks', () => {
    // Combining mark after a UI symbol must fall back to stringWidth (width 1, not length 2).
    expect(wrapContent('❯\u0301', 5)).toEqual({
      text: '❯\u0301',
      lastRowWidth: 1,
      finalLineRows: 1,
      totalRows: 1,
    });
    // Wide emoji must wrap by display columns, not UTF-16 code units.
    expect(breakLines('😀😀😀', 5)).toBe('😀😀\n😀');
  });
});

describe('wrapContent', () => {
  it('measures untrimmed final-row width while trimming trailing spaces from text', () => {
    const wrapped = wrapContent('head\nabc  ', 5);
    expect(wrapped).toEqual({
      text: 'head\nabc',
      lastRowWidth: 5,
      finalLineRows: 1,
      totalRows: 2,
    });
  });

  it('reports row counts across mixed short and wrapping lines', () => {
    const wrapped = wrapContent('hi\n0123456789', 4);
    expect(wrapped).toEqual({
      text: 'hi\n0123\n4567\n89',
      lastRowWidth: 2,
      finalLineRows: 3,
      totalRows: 4,
    });
  });

  it('measures styled text carrying combining marks like its plain visible text', () => {
    const styled = '\u001B[1mE\u0301tude \u0323\u001B[22m';
    const wrapped = wrapContent(styled, 40);
    const plain = wrapContent(stripVTControlCharacters(styled), 40);

    expect(wrapped).toEqual({
      text: '\u001B[1mÉtude \u0323\u001B[22m',
      lastRowWidth: 6,
      finalLineRows: plain.finalLineRows,
      totalRows: plain.totalRows,
    });
    expect(plain.lastRowWidth).toBe(6);
  });

  it('matches geometry when pre-stripped last line is provided', () => {
    const content = ' ◯ Choice 1\n\u001B[1m↑↓\u001B[22m • \u001B[1m⏎\u001B[22m';
    const lastStripped = stripVTControlCharacters(
      '\u001B[1m↑↓\u001B[22m • \u001B[1m⏎\u001B[22m',
    );
    expect(wrapContent(content, 80, lastStripped)).toEqual(wrapContent(content, 80));
  });
});
