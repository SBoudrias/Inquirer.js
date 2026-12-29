import { stripVTControlCharacters } from 'node:util';
import stringWidth from 'fast-string-width';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import input from './src/index.ts';

const prompt = '? Q ';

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

// A value a user could type: letters and two combining marks, so a slice of it
// measures narrower than its length and a cursor can sit inside a cluster.
const valueArb = fc
  .tuple(
    fc.constantFrom(...'abcdeino'.split('')),
    fc.string({
      unit: fc.constantFrom(...'abcdeino'.split(''), '\u0301', '\u0323'),
      maxLength: 6,
    }),
  )
  .map(([head, tail]) => head + tail);

// Keys that type nothing: they move the cursor over the line, or (escape) do
// nothing at all. Neither the line nor its visible width ever changes.
const cursorKeyArb = fc.array(fc.constantFrom('left', 'right', 'home', 'end', 'escape'), {
  maxLength: 4,
});

// Where readline puts the cursor after the key: left and right move it one
// code unit, home and end jump to either edge, escape leaves it.
function cursorAfter(cursor: number, key: string, length: number): number {
  if (key === 'left') return Math.max(cursor - 1, 0);
  if (key === 'right') return Math.min(cursor + 1, length);
  if (key === 'home') return 0;
  if (key === 'end') return length;
  return cursor;
}

test.prop([valueArb, cursorKeyArb], { numRuns: 40 })(
  'tab on a non-empty value leaves the line alone and the cursor at the visible width of the text before it',
  async (value, keys) => {
    const signal = new AbortController();
    const { answer, events, getScreen, getFullOutput } = await render(
      input,
      { message: 'Q' },
      { signal: signal.signal },
    );

    try {
      events.type(value);
      let cursor = value.length;
      for (const key of keys) {
        events.keypress(key);
        cursor = cursorAfter(cursor, key, value.length);
      }
      events.keypress('tab');

      // The painted line is the one the user typed (the renderer paints NFC),
      // and the cursor sits after the visible text that precedes it —
      // combining marks take no column.
      const visible = stripVTControlCharacters(value);
      expect(getScreen()).toBe(`? Q ${visible.normalize()}`.trim());
      const column = cursorColumn(await getFullOutput({ raw: true }));
      expect(column).toBe(
        stringWidth(`${prompt}${stripVTControlCharacters(value.slice(0, cursor))}`),
      );

      events.keypress('enter');
      await expect(answer).resolves.toBe(value);
    } finally {
      // A property that failed before Enter still leaves a live prompt behind,
      // whose settlement error would hide the counterexample.
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
