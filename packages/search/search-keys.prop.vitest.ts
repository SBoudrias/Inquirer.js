import { stripVTControlCharacters } from 'node:util';
import stringWidth from 'fast-string-width';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import search from './src/index.ts';

const prompt = '? Pick ';

// The column the cursor ends at: a repaint and a bare cursor move both end
// with an absolute `cursorTo(column)` (`ESC [ <column+1> G`), so the last
// escape the prompt wrote is where the cursor sits.
function cursorColumn(rawOutput: string): number {
  const move = rawOutput.slice(rawOutput.lastIndexOf('\u001b'));
  if (!move.startsWith('\u001b[') || move.at(-1) !== 'G') {
    throw new Error(`the output does not end on a cursor move: ${JSON.stringify(move)}`);
  }
  return Number(move.slice(2, -1)) - 1;
}

// A search term a user could type: letters and two combining marks, so a slice
// of it measures narrower than its length and a cursor can sit inside a
// cluster.
const termArb = fc
  .tuple(
    fc.constantFrom(...'abcdeino'.split('')),
    fc.string({
      unit: fc.constantFrom(...'abcdeino'.split(''), '\u0301', '\u0323'),
      maxLength: 5,
    }),
  )
  .map(([head, tail]) => head + tail);

// A source that gives tab nothing to complete: no result at all, or a single
// choice whose visible name is the term itself.
const sourceArb = fc.constantFrom('empty', 'same-name');

test.prop([termArb, sourceArb], { numRuns: 40 })(
  'tab with nothing to complete leaves the search line alone and the cursor at the visible width of the term before it',
  async (term, kind) => {
    const signal = new AbortController();
    const source: (term: string | undefined) => Array<{ name: string; value: string }> =
      kind === 'empty'
        ? () => []
        : (query) => (query === undefined ? [] : [{ name: query, value: query }]);

    const { answer, events, getScreen, getFullOutput, nextRender } = await render(
      search,
      { message: 'Pick', source },
      { signal: signal.signal },
    );

    try {
      events.type(term);
      await nextRender();
      // Move the cursor off the end of the term, where an ignored tab could
      // otherwise still push it.
      events.keypress('left');
      const cursor = Math.max(term.length - 1, 0);
      const expectedColumn = stringWidth(
        `${prompt}${stripVTControlCharacters(term.slice(0, cursor))}`,
      );
      const before = getScreen();
      expect(cursorColumn(await getFullOutput({ raw: true }))).toBe(expectedColumn);

      events.keypress('tab');

      expect(getScreen()).toBe(before);
      expect(cursorColumn(await getFullOutput({ raw: true }))).toBe(expectedColumn);
    } finally {
      // The search prompt never answers here: abort it, and keep a failed
      // property's counterexample from being hidden by its settlement.
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
