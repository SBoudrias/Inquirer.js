import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { breakLines, wrapContent, wrapLines } from './utils.ts';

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
    expect(wrapLines('Continue? (E\u0301/n)', 80)).toEqual(['Continue? (É/n)']);
  });

  it('wraps wide CJK characters accurately when display width exceeds columns', () => {
    expect(wrapLines('日本語テスト', 6)).toEqual(['日本語', 'テスト']);
    expect(wrapLines('日本語', 6)).toEqual(['日本語']);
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
});
