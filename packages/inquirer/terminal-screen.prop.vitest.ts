import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters, styleText } from 'node:util';
import stringWidth from 'fast-string-width';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import * as xtermModule from '@xterm/headless';
import {
  checkbox,
  confirm,
  expand,
  input,
  number,
  password,
  rawlist,
  search,
  select,
} from '@inquirer/prompts';

// Prompt output checked through a real terminal emulator: the bytes a prompt
// writes are replayed into @xterm/headless at the `cols × rows` size the
// prompt was told it had, and every chunk is compared against the grid that
// emulator would show a user. Reading the streams alone misses everything the
// terminal does with row moves (`ESC [ n A/B`, erase-lines): a frame painted
// one row too high, a wrapped line pushed past the bottom row, a cursor column
// one off. The emulator only runs at a couple dozen cells, so a whole session
// costs a millisecond.
//
// Sessions run over raw PassThrough streams with a `columns` override (the
// pattern of `input.vitest.ts` and `cjk-wrap-pagination.vitest.ts`) rather
// than through the screen mock: the row and column arithmetic only exists
// through the real readline path. The xterm bundle is CommonJS, which Node's
// ESM loader only exposes as `default`, while CommonJS transforms expose
// `Terminal` on the namespace directly — same resolution as the testing
// package's `interpretTerminalOutput`.

type Xterm = typeof xtermModule;
function resolveXterm(mod: Xterm | { default: Xterm }): Xterm {
  return 'Terminal' in mod ? mod : mod.default;
}
const xterm = resolveXterm(xtermModule);

type PromptKind =
  | 'select'
  | 'checkbox'
  | 'rawlist'
  | 'search'
  | 'confirm'
  | 'input'
  | 'number'
  | 'password'
  | 'expand';

// The newline that ends a row of a painted frame.
const newline = '\n';

// A key that only moves the cursor inside a text prompt's answer: the row
// move readline's line editor makes over a value that wraps.
type MoveKey = 'none' | 'left' | 'home' | 'end';

// The bytes a terminal sends for those keys (see the testing package's
// `keypressSequence`).
const moveSequences: Readonly<Record<MoveKey, string>> = {
  none: '',
  left: '\u001b[D',
  home: '\u001b[H',
  end: '\u001b[F',
};

type Scenario = {
  prompt: PromptKind;
  message: string;
  choices: readonly string[];
  typed: string;
  /** Down-arrow presses before Enter, to move a list pointer. */
  steps: number;
  /** A cursor-only key pressed once the value is typed, before Enter. */
  move: MoveKey;
  cols: number;
  rows: number;
};

// The messages a user writes: plain, wide (CJK, two cells each), decomposed
// (a combining mark takes no column of its own), styled (escape sequences
// take none at all) and a mix.
const messageArb = fc.constantFrom(
  'Q',
  'Ask',
  '界',
  'e\u0301',
  styleText('red', 'Q', { validateStream: false }),
  '问?`',
);

// Short choice lists: one name, names of different widths, CJK and decomposed
// names, and names long enough to wrap at a narrow terminal.
const choicesArb = fc.constantFrom<readonly string[]>(
  ['a'],
  ['a', 'bb'],
  ['界', 'e\u0301'],
  ['web', 'a', 'bb'],
);

// What a user types into a text prompt: plain, wide, decomposed, a number
// (the only input `number` accepts), values long enough to wrap the answer
// onto a second row at a narrow terminal, and nothing at all.
const typedArb = fc.constantFrom(
  'a',
  'ab',
  'abcde',
  '7',
  '12345',
  '界',
  '界界界',
  'e\u0301',
  '',
);

// Terminal widths and heights: the whole 10–60 × 6–24 box, with a second half
// of narrow and short sizes where frames wrap onto another row and the
// choices of a list overflow the bottom of the screen — the row arithmetic
// under strain.
const colsArb = fc.oneof(
  fc.integer({ min: 10, max: 60 }),
  fc.integer({ min: 10, max: 14 }),
);
const rowsArb = fc.oneof(fc.integer({ min: 6, max: 24 }), fc.integer({ min: 6, max: 8 }));

const scenarioArb = fc.record<Scenario>({
  prompt: fc.constantFrom<PromptKind>(
    'select',
    'checkbox',
    'rawlist',
    'search',
    'confirm',
    'input',
    'number',
    'password',
    'expand',
  ),
  message: messageArb,
  choices: choicesArb,
  typed: typedArb,
  steps: fc.integer({ min: 0, max: 2 }),
  move: fc.constantFrom<MoveKey>('none', 'left', 'home', 'end'),
  cols: colsArb,
  rows: rowsArb,
});

// The text prompts whose typed value is on screen. `password` paints a mask
// instead of the text, so its cursor column counts characters the grid does
// not hold; the others all show what was typed. The value is typed and left
// alone: a key that moves the cursor back into the line leaves it sitting
// before the visible text, which is a different cursor column.
const textScenarioArb = fc.record<Scenario>({
  prompt: fc.constantFrom<PromptKind>('input', 'number'),
  message: messageArb,
  choices: fc.constant<readonly string[]>(['a']),
  typed: typedArb.filter((typed) => typed !== ''),
  steps: fc.constant(0),
  move: fc.constant<MoveKey>('none'),
  cols: colsArb,
  rows: rowsArb,
});

// What a user types when the answer ends in spaces: the prompt trims them off
// the rows it paints, while readline counts them towards the cursor column.
// The longer values push the spaces onto a continuation row at a narrow width.
const trailingSpaceTypedArb = fc.constantFrom(
  '  ',
  'ab  ',
  'abc  ',
  'a  b  ',
  'abcdefg  ',
  'abcdefg     ',
);

// The visible text of the line an `input` prompt paints: a one-cell status
// prefix, the message and the answer, with a space on either side of the
// message (`? Q abc` while typing, `✔ Q abc` once done).
function inputLineText(message: string, answer: string): string {
  return `? ${stripVTControlCharacters(message)} ${answer}`;
}

// A text prompt whose answer ends in typed spaces, at a width tied to the
// length of `? message typed`: the trailing spaces land at the end of a row,
// on a continuation row in most runs, and sometimes exactly at the terminal's
// edge. The frame stays well inside the smallest screen `rowsArb` picks.
const trailingSpaceScenarioArb = fc
  .record({
    message: messageArb,
    typed: trailingSpaceTypedArb,
    rows: rowsArb,
    // How many columns the terminal is narrower than the whole line: above 0
    // the answer wraps, and where the untrimmed row fills the width the
    // cursor belongs on the row below it.
    wrap: fc.integer({ min: 1, max: 8 }),
  })
  .map(({ message, typed, rows, wrap }): Scenario => ({
    prompt: 'input',
    message,
    choices: ['a'],
    typed,
    steps: 0,
    move: 'none',
    cols: Math.min(60, Math.max(6, stringWidth(inputLineText(message, typed)) - wrap)),
    rows,
  }));

// The deterministic edges: an untrimmed final row that fills the 8-column
// terminal to the cell, so only the width the typed spaces carry puts the
// cursor on column 0 of the row below. One per shape of the frame — a plain
// line that fits (`? Q abc `), a plain line the answer wraps onto a second row
// (`? Q abcd` / `efg     `), and a styled message, whose escape sequences take
// no column at all, wrapping the same way. The prompt's own styling is a no-op
// under the harness's non-TTY stdout, so the plain pairs stay plain.
const fitsTheRow: Scenario = {
  prompt: 'input',
  message: 'Q',
  choices: ['a'],
  typed: 'abc ',
  steps: 0,
  move: 'none',
  cols: 8,
  rows: 10,
};
const wrapsToFillTheRow: Scenario = {
  prompt: 'input',
  message: 'Q',
  choices: ['a'],
  typed: 'abcdefg     ',
  steps: 0,
  move: 'none',
  cols: 8,
  rows: 10,
};
const styledWrapsToFillTheRow: Scenario = {
  prompt: 'input',
  message: styleText('red', 'Q', { validateStream: false }),
  choices: ['a'],
  typed: 'abcdefg     ',
  steps: 0,
  move: 'none',
  cols: 8,
  rows: 10,
};

// The text prompts with one cursor-only key pressed once the value is typed:
// `home` and `left` move readline's pointer back into the answer, and over a
// value that wraps the answer that is another row of the frame. The width is
// tied to the length of `? message typed`, so most runs put the answer on a
// second row instead of hoping a random width lands there.
const movedTextScenarioArb = fc
  .record({
    prompt: fc.constantFrom<PromptKind>('input', 'number'),
    message: messageArb,
    typed: typedArb.filter((typed) => typed !== ''),
    move: fc.constantFrom<MoveKey>('left', 'home', 'end'),
    rows: rowsArb,
    // How many columns the terminal is narrower (or wider) than the first row
    // of the prompt: the answer ends past the edge whenever this is above 0.
    wrap: fc.integer({ min: -2, max: 3 }),
  })
  .map(({ prompt, message, typed, move, rows, wrap }): Scenario => {
    const firstRowWidth = 2 + stringWidth(message) + 1 + stringWidth(typed);
    return {
      prompt,
      message,
      choices: ['a'],
      typed,
      steps: 0,
      move,
      cols: Math.min(60, Math.max(10, firstRowWidth - wrap)),
      rows,
    };
  });

// Choice keys for `expand`, whose choices each need a distinct letter.
const expandKeys = ['a', 'b', 'c', 'd'] as const;

type StreamOptions = { input: PassThrough; output: PassThrough };

function startPrompt(scenario: Scenario, io: StreamOptions): Promise<unknown> {
  const choices = scenario.choices.map((name, index) => ({
    name,
    value: `v${index}`,
  }));
  const { message } = scenario;

  switch (scenario.prompt) {
    case 'select':
      return select({ message, choices }, io);
    case 'checkbox':
      return checkbox({ message, choices }, io);
    case 'rawlist':
      return rawlist({ message, choices }, io);
    case 'search':
      return search({ message, source: () => choices }, io);
    case 'confirm':
      return confirm({ message }, io);
    case 'input':
      return input({ message }, io);
    case 'number':
      return number({ message }, io);
    case 'password':
      return password({ message }, io);
    case 'expand':
      return expand(
        {
          message,
          choices: choices.map((choice, index) => ({
            ...choice,
            key: expandKeys[index] ?? 'a',
          })),
        },
        io,
      );
    default:
      throw new Error(`unhandled prompt: ${String(scenario.prompt)}`);
  }
}

// The keys that take this prompt from its first frame to a settled one: a key
// plan per prompt, so every session ends on the done frame.
function keysFor(scenario: Scenario): string[] {
  const downs = Array.from({ length: scenario.steps }, () => '\u001b[B');
  switch (scenario.prompt) {
    case 'select':
      return [...downs, '\r'];
    case 'checkbox':
      return [' ', ...downs, '\r'];
    case 'rawlist':
      return ['1', '\r'];
    case 'search':
      return ['\r'];
    case 'confirm':
      return ['\r'];
    case 'input':
    case 'password':
      return [...Array.from(scenario.typed), moveSequences[scenario.move], '\r'];
    case 'number':
      // Only digits are accepted: a rejected value would keep the prompt open
      // showing its error line instead of settling.
      return [
        ...Array.from(scenario.typed.replaceAll(/\D/g, '') || '1'),
        moveSequences[scenario.move],
        '\r',
      ];
    case 'expand':
      return ['a', '\r'];
    default:
      throw new Error(`unhandled prompt: ${String(scenario.prompt)}`);
  }
}

// One chunk's worth of screen: the rows the emulator shows, where the cursor
// sits, and how wide the visible text of the cursor's row is.
type Snapshot = {
  grid: string[];
  cursorX: number;
  cursorY: number;
  cursorRowWidth: number;
};

type Session = {
  chunks: string[];
  snapshots: Snapshot[];
  /** How many times the emulator scrolled the screen during the session. */
  scrolls: number;
  settled: boolean;
};

// The visible width of a buffer row, counted from its cells: a wide character
// reports width 2, a combining mark rides in its base character's cell, and a
// styled span's escape sequences hold no cell at all.
function visibleWidth(
  line:
    | { getCell(x: number): { getChars(): string; getWidth(): number } | undefined }
    | undefined,
  cols: number,
): number {
  if (line === undefined) return 0;
  let width = 0;
  for (let x = 0; x < cols; x++) {
    const cell = line.getCell(x);
    if (cell !== undefined && cell.getChars() !== '') {
      width = x + cell.getWidth();
    }
  }
  return width;
}

// Replay the captured chunks into a fresh emulator of the scenario's size and
// snapshot the screen after each one — `scrollback: 0` keeps the grid exactly
// the viewport the user sees.
async function replay(
  chunks: readonly string[],
  { cols, rows }: Scenario,
): Promise<{ snapshots: Snapshot[]; scrolls: number }> {
  const term = new xterm.Terminal({
    cols,
    rows,
    scrollback: 0,
    allowProposedApi: true,
    convertEol: true,
  });
  let scrolls = 0;
  term.onScroll(() => {
    scrolls += 1;
  });

  const snapshots: Snapshot[] = [];
  try {
    for (const chunk of chunks) {
      await new Promise<void>((resolve) => {
        term.write(chunk, resolve);
      });
      const buffer = term.buffer.active;
      const grid: string[] = [];
      for (let row = 0; row < rows; row++) {
        grid.push((buffer.getLine(row)?.translateToString(false) ?? '').trimEnd());
      }
      snapshots.push({
        grid,
        cursorX: buffer.cursorX,
        cursorY: buffer.cursorY,
        cursorRowWidth: visibleWidth(buffer.getLine(buffer.cursorY), cols),
      });
    }
  } finally {
    term.dispose();
  }

  return { snapshots, scrolls };
}

// Drive a prompt over raw streams with the scenario's keys, capture every
// chunk it wrote, and replay them through the emulator.
async function runSession(scenario: Scenario): Promise<Session> {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = Object.assign(new PassThrough(), { columns: scenario.cols });
  const chunks: string[] = [];
  output.setEncoding('utf8').on('data', (chunk: string) => {
    chunks.push(chunk);
  });

  let settled = false;
  const answer = startPrompt(scenario, { input, output });
  void answer.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  await setImmediate();

  for (const key of keysFor(scenario)) {
    input.write(key);
    await setImmediate();
  }
  await setImmediate();

  input.end();
  output.destroy();
  await answer.catch(() => {});

  const { snapshots, scrolls } = await replay(chunks, scenario);
  return { chunks, snapshots, scrolls, settled };
}

// The rows a chunk meant to paint: what is left of it once the escape
// sequences are stripped, each row without its trailing blanks. A chunk with
// no visible text (a cursor move, a bare newline) paints nothing.
function paintedRows(chunk: string): string[] | undefined {
  const stripped = stripVTControlCharacters(chunk);
  if (stripped.trim() === '') return undefined;
  return stripped.split(newline).map((line) => line.trimEnd());
}

// The grid a frame of `rows` leaves on a `height`-row screen: its rows over
// blank ones, or the end of it when it is taller than the screen and its top
// has rolled off.
function gridFor(rows: readonly string[], height: number): string[] {
  if (rows.length >= height) return rows.slice(-height);
  return [...rows, ...Array.from({ length: height - rows.length }, () => '')];
}

// Every frame the session painted, in order, paired with its snapshot.
function paintedFrames(session: Session): { chunkIndex: number; rows: string[] }[] {
  const frames: { chunkIndex: number; rows: string[] }[] = [];
  for (const [chunkIndex, chunk] of session.chunks.entries()) {
    const rows = paintedRows(chunk);
    if (rows !== undefined) frames.push({ chunkIndex, rows });
  }
  return frames;
}

// Every snapshot taken while the frame on screen fits in `height` rows,
// including the cursor-only chunks that paint nothing: a frame taller than
// the screen has scrolled its top rows off, so the row the cursor sits on is
// no longer the whole line the prompt wrote.
function fittingSnapshots(
  session: Session,
  height: number,
): { chunkIndex: number; snapshot: Snapshot }[] {
  const snapshots: { chunkIndex: number; snapshot: Snapshot }[] = [];
  let frameHeight = 0;
  for (const [chunkIndex, chunk] of session.chunks.entries()) {
    const rows = paintedRows(chunk);
    if (rows !== undefined) frameHeight = rows.length;
    if (frameHeight > height) continue;
    const snapshot = session.snapshots[chunkIndex];
    if (snapshot !== undefined) snapshots.push({ chunkIndex, snapshot });
  }
  return snapshots;
}

test.prop([scenarioArb], { numRuns: 30 })(
  'the cursor stays inside the grid after every write, and a frame that fits never scrolls the screen',
  async (scenario) => {
    const session = await runSession(scenario);

    for (const [chunkIndex, snapshot] of session.snapshots.entries()) {
      // A wrapped line pushed past the last row is what a frame overflowing
      // the terminal looks like: the cursor would end up off the grid.
      expect(snapshot.cursorX, `chunk #${chunkIndex} cursor column`).toBeLessThanOrEqual(
        scenario.cols,
      );
      expect(snapshot.cursorY, `chunk #${chunkIndex} cursor row`).toBeLessThan(
        scenario.rows,
      );
    }

    const tallest = Math.max(0, ...paintedFrames(session).map(({ rows }) => rows.length));
    if (tallest <= scenario.rows) {
      expect(session.scrolls).toBe(0);
    }
  },
);

test.prop([scenarioArb], { numRuns: 30 })(
  'the emulated grid holds exactly the rows each frame painted, with no stale row left from the frame before',
  async (scenario) => {
    const session = await runSession(scenario);

    for (const { chunkIndex, rows } of paintedFrames(session)) {
      // The oracle is the frame the prompt itself wrote, stripped of escapes:
      // the emulator must show those rows over blank ones — any row the
      // previous frame left behind would show up here as a difference.
      expect(session.snapshots[chunkIndex]?.grid).toEqual(gridFor(rows, scenario.rows));
    }
  },
);

test.prop([scenarioArb], { numRuns: 30 })(
  'once settled, the grid shows the done frame and nothing below it, with the cursor back at column 0',
  async (scenario) => {
    const session = await runSession(scenario);
    expect(session.settled).toBe(true);

    const done = paintedFrames(session).at(-1)?.rows;
    expect(done).toBeDefined();
    const doneRows = done ?? [];
    const finalSnapshot = session.snapshots.at(-1);
    expect(finalSnapshot).toBeDefined();
    if (finalSnapshot === undefined) return;

    expect(finalSnapshot.grid).toEqual(gridFor(doneRows, scenario.rows));
    // The prompt closes with the cursor at the start of the row under its
    // done frame: a wrong erase-lines count leaves it a row off, or a column
    // in if the last erase did not reset it.
    expect(finalSnapshot.cursorX).toBe(0);
    expect(finalSnapshot.cursorY).toBe(Math.min(doneRows.length, scenario.rows - 1));
  },
);

test.prop([textScenarioArb], { numRuns: 30 })(
  'with a typed value, the cursor column equals the visible width of the line it sits on',
  async (scenario) => {
    const session = await runSession(scenario);

    for (const { chunkIndex, snapshot } of fittingSnapshots(session, scenario.rows)) {
      // Chunk #0 is the idle frame, painted before any value was typed: its
      // cursor sits in the prompt's empty answer slot (a trailing space the
      // grid trims), not after a typed value. This property starts once the
      // value is on screen.
      if (chunkIndex === 0) continue;

      // The typed value is on screen: the cursor sits right after the last
      // visible cell of the line, where a wide character spends two cells
      // and a combining mark or an escape sequence spends none.
      expect(snapshot.cursorX, `chunk #${chunkIndex} cursor column`).toBe(
        snapshot.cursorRowWidth,
      );
    }
  },
);

test.prop([trailingSpaceScenarioArb], {
  numRuns: 30,
  // Run before the generated cases, on every run: the untrimmed final row
  // fills the terminal exactly, in each shape of the frame.
  examples: [[fitsTheRow], [wrapsToFillTheRow], [styledWrapsToFillTheRow]],
})(
  'typed trailing spaces count for the cursor column even though the wrapped row does not paint them',
  async (scenario) => {
    const session = await runSession(scenario);

    // The done frame is the one that shows the whole answer, so it is where
    // the untrimmed final row is as wide as the value the user typed. (The
    // frames painted while typing each show a shorter prefix, which the chunks
    // do not label with how many keys it was.)
    const done = paintedFrames(session).at(-1);
    expect(done).toBeDefined();
    if (done === undefined) return;
    const snapshot = session.snapshots[done.chunkIndex];
    expect(snapshot).toBeDefined();
    if (snapshot === undefined) return;
    // A frame taller than the screen has scrolled its top rows off, and the
    // cursor row no longer counts from the top of the grid: the generator
    // keeps every frame of this property on screen.
    expect(done.rows.length).toBeLessThanOrEqual(scenario.rows);

    const width = stringWidth(inputLineText(scenario.message, scenario.typed));
    const cursorRow = Math.floor(width / scenario.cols);
    const cursorCol = width % scenario.cols;

    // The cursor sits where the untrimmed line ends: the typed spaces hold a
    // column each, past the last cell the row paints, and on column 0 of the
    // row below when the untrimmed row fills the terminal's width.
    expect(snapshot.cursorX, 'cursor column').toBe(cursorCol);
    expect(snapshot.cursorY, 'cursor row').toBe(cursorRow);

    // The spaces are counted, not painted: the grid holds the rows the prompt
    // painted, trimmed, and the row the cursor landed on carries no cell past
    // the visible text the grid shows for it.
    expect(snapshot.grid).toEqual(gridFor(done.rows, scenario.rows));
    expect(snapshot.cursorRowWidth, 'painted width of the cursor row').toBe(
      stringWidth(snapshot.grid[cursorRow] ?? ''),
    );
  },
);

test.prop([movedTextScenarioArb], { numRuns: 30 })(
  'a key that only moves the cursor leaves it inside the visible text of the row it sits on',
  async (scenario) => {
    const session = await runSession(scenario);

    for (const { chunkIndex, snapshot } of fittingSnapshots(session, scenario.rows)) {
      // The idle frame (#0) is before the value is typed and before the
      // cursor-only key: its cursor holds the prompt's empty answer slot.
      if (chunkIndex === 0) continue;

      // Home and the arrow keys move the pointer inside the answer — onto
      // another row when the answer wraps. Wherever it lands, the cursor
      // column is one of the cells of the row it sits on, never a column
      // past the row's last visible cell (a row move that was never written
      // leaves the column of the old row on the new one).
      expect(snapshot.cursorX, `chunk #${chunkIndex} cursor column`).toBeLessThanOrEqual(
        snapshot.cursorRowWidth,
      );
    }
  },
);

test.prop([scenarioArb], { numRuns: 20 })(
  'the same config and keys at the same size paint the same final grid',
  async (scenario) => {
    const first = await runSession(scenario);
    const second = await runSession(scenario);

    expect(second.snapshots.at(-1)).toEqual(first.snapshots.at(-1));
    expect(second.scrolls).toBe(first.scrolls);
  },
);
