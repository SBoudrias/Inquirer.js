import { Writable } from 'node:stream';
import { stripVTControlCharacters } from 'node:util';
import stringWidth from 'fast-string-width';
import MuteStream from 'mute-stream';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import { createPrompt, matchKeypress, useKeypress, useState } from '../index.ts';

// The simplest prompt there is: it paints readline's line on one row. A key
// that types nothing must leave that painted line, and the cursor over it,
// exactly where they were.
const echoPrompt = createPrompt<string, { message: string }>((config, done) => {
  const [value, setValue] = useState('');
  useKeypress((key, rl) => {
    if (matchKeypress(key, 'enter')) {
      done(value);
    } else {
      setValue(rl.line);
    }
  });
  return `? ${config.message} ${value}`;
});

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

const prompt = '? Q ';

test.prop([valueArb, cursorKeyArb], { numRuns: 40 })(
  'a key that types nothing leaves the painted line alone and puts the cursor at the visible width of the text before it',
  async (value, keys) => {
    const signal = new AbortController();
    const { answer, events, getScreen, getFullOutput } = await render(
      echoPrompt,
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

// A terminal of a fixed width, so a long answer wraps: the cursor then has a
// row as well as a column.
function openPrompt(columns: number, signal: AbortSignal) {
  let chunks: string[] = [];
  const output = Object.assign(
    new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    }),
    { columns },
  );
  const input = new MuteStream();
  input.unmute();
  const answer = echoPrompt({ message: 'Q' }, { input, output, signal });

  return {
    input,
    answer,
    takeOutput: () => {
      const written = chunks.join('');
      chunks = [];
      return written;
    },
  };
}

// The row and column a cursor at `cursor` sits on when the prompt and the text
// before it wrap at `columns`. Single-width letters only, so every column of the
// text is one column of the terminal.
function cursorAt(promptWidth: number, cursor: number, columns: number) {
  const offset = promptWidth + cursor;
  const cols = offset % columns;
  return { row: (offset - cols) / columns, cols };
}

// The movement a chunk of cursor escapes applies to the cursor it starts on.
// `cursorUp`/`cursorDown` write `ESC [ <n> A|B`, `cursorTo` writes `ESC [ <x> G`.
function moveBy(chunk: string): { rows: number; cols: number | undefined } {
  let rows = 0;
  let cols: number | undefined;
  for (const escape of chunk.split('\u001b').slice(1)) {
    if (!escape.startsWith('[')) {
      throw new Error(`unexpected escape ${JSON.stringify(chunk)}`);
    }
    const command = escape.at(-1);
    const arg = escape.slice(1, -1);
    const count = arg === '' ? 1 : Number(arg);
    if (command === 'A') rows -= count;
    else if (command === 'B') rows += count;
    else if (command === 'G') cols = count - 1;
    else throw new Error(`unexpected escape ${JSON.stringify(chunk)}`);
  }
  return { rows, cols };
}

const wrappedSignedArb = fc
  .tuple(
    fc.string({
      unit: fc.constantFrom(...'abcdefghij'.split('')),
      minLength: 1,
      maxLength: 14,
    }),
    fc.constantFrom(6, 7, 10),
    fc.constantFrom('home', 'end', 'left', 'right'),
  )
  .map(([value, columns, key]) => ({ value, columns, key }));

test.prop([wrappedSignedArb], { numRuns: 50 })(
  'a cursor key in a wrapped answer moves the cursor to the row and column of the text before it',
  async ({ value, columns, key }) => {
    const signal = new AbortController();
    const { input, answer, takeOutput } = openPrompt(columns, signal.signal);
    const promptWidth = stringWidth(prompt);

    try {
      input.write(value);
      takeOutput();

      const before = cursorAt(promptWidth, value.length, columns);
      const cursor = cursorAfter(value.length, key, value.length);
      const after = cursorAt(promptWidth, cursor, columns);

      if (key === 'home') input.write('\u001b[H');
      else if (key === 'end') input.write('\u001b[F');
      else if (key === 'left') input.write('\u001b[D');
      else input.write('\u001b[C');

      const written = takeOutput();
      // The key types nothing: the prompt only moves the cursor, it never
      // repaints the line.
      expect(stripVTControlCharacters(written)).toBe('');
      const move = moveBy(written);
      expect(before.row + move.rows).toBe(after.row);
      expect(move.cols ?? before.cols).toBe(after.cols);

      input.write('\r');
      await expect(answer).resolves.toBe(value);
    } finally {
      // A property that failed before Enter still leaves readline open.
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
