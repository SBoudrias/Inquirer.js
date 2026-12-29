import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { describe, it, expect } from 'vitest';
import stringWidth from 'fast-string-width';
import { wrapAnsi } from 'fast-wrap-ansi';
import * as xtermModule from '@xterm/headless';
import { confirm, input as inputPrompt, select } from '@inquirer/i18n/zh';

// Raw-stream suites: the render width and the erase/cursor-row arithmetic
// only exist through the real readline path, so these run on PassThrough
// streams with a `columns` override — the pattern of `input.vitest.ts` —
// NOT through the screen mock (this file must not import
// `@inquirer/testing/vitest`).
//
// The width/wrap expectations are cross-checked against what core measures
// with internally (fast-string-width, `packages/core/src/lib/utils.ts`) and,
// for hard wraps, against an independent wrapper (fast-wrap-ansi) at the same
// budget: core breaks rows between grapheme clusters of the visible text, which
// must land on the same columns for a CJK line. Raw
// streams hold every render concatenated (erases are escape sequences, not
// newlines), so rendered state is read by replaying the stream through
// @xterm/headless — the same grid a user's terminal shows. The replay
// mirrors the testing package's `interpretTerminalOutput`: the xterm bundle
// is CommonJS, which Node's ESM loader only exposes as `default`.

type Xterm = typeof xtermModule;
function resolveXterm(mod: Xterm | { default: Xterm }): Xterm {
  return 'Terminal' in mod ? mod : mod.default;
}
const xterm = resolveXterm(xtermModule);

/** Replay a raw output stream into a terminal grid of `cols` columns. */
async function interpretTerminalOutput(rawOutput: string, cols: number): Promise<string> {
  const term = new xterm.Terminal({
    cols,
    rows: 40,
    allowProposedApi: true,
    convertEol: true,
  });
  await new Promise<void>((resolve) => {
    term.write(rawOutput, resolve);
  });

  const buffer = term.buffer.active;
  const lines: string[] = [];
  for (let i = 0; i < buffer.length; i++) {
    lines.push(buffer.getLine(i)?.translateToString(true) ?? '');
  }
  term.dispose();

  while (lines.length > 0 && lines.at(-1) === '') {
    lines.pop();
  }
  return lines.join('\n');
}

type RawSession = {
  write: (chunk: string) => void;
  raw: () => string;
  end: () => void;
};

/** A prompt run over raw streams, with the terminal forced to `columns` wide. */
function withRawStreams(
  start: (options: { input: PassThrough; output: PassThrough }) => Promise<unknown>,
  columns: number,
): RawSession {
  const stdin = Object.assign(new PassThrough(), { isTTY: true });
  const stdout = Object.assign(new PassThrough(), { columns });
  let raw = '';
  stdout.setEncoding('utf8').on('data', (chunk: string) => {
    raw += chunk;
  });

  void start({ input: stdin, output: stdout });

  return {
    write: (chunk) => void stdin.write(chunk),
    raw: () => raw,
    end: () => {
      stdin.end();
      stdout.destroy();
    },
  };
}

describe('CJK width and wrap math (zh)', () => {
  it('counts every rendered zh line at CJK×2 + ASCII×1 columns', async () => {
    // The statusLine join renders `? 请选择一个国家 (是/否)` idle; the done
    // line renders the answer. Every line the prompt emits must measure
    // exactly what the terminal will spend on it.
    const session = withRawStreams(
      ({ input, output }) => confirm({ message: '请选择一个国家' }, { input, output }),
      80,
    );
    await setImmediate();

    const idle = (await interpretTerminalOutput(session.raw(), 80)).split('\n')[0] ?? '';
    expect(idle).toBe('? 请选择一个国家 (是/否)');
    expect(stringWidth(idle)).toBe(24); // 2 ASCII + 7×2 CJK + 1 + (是/否)=8

    session.write('\r');
    await setImmediate();
    const done = (await interpretTerminalOutput(session.raw(), 80)).split('\n')[0] ?? '';
    expect(done).toBe('✔ 请选择一个国家 是');
    expect(stringWidth(done)).toBe(19); // ✔(1) + space + 6×2 + space + 2×2

    session.end();
  });

  it('wraps CJK-heavy lines identically to fast-wrap-ansi at the same budget', async () => {
    // A 10-column terminal cannot fit the idle status line `? 请选择一个国家
    // (是/否)` (24 columns): the prompt must hard-wrap exactly where the
    // library wraps — the wrap is what the cursor-row arithmetic counts
    // rows from.
    const expected = wrapAnsi('? 请选择一个国家 (是/否)', 10, {
      trim: false,
      wordWrap: false,
    });
    expect(expected.split('\n')).toEqual(['? 请选择一', '个国家 (是', '/否)']);

    const session = withRawStreams(
      ({ input, output }) => confirm({ message: '请选择一个国家' }, { input, output }),
      10,
    );
    await setImmediate();

    // The prompt's idle rows are character-for-character the library's wrap.
    const rows = (await interpretTerminalOutput(session.raw(), 10)).split('\n');
    expect(rows).toEqual(expected.split('\n'));
    for (const row of rows) {
      expect(stringWidth(row)).toBeLessThanOrEqual(10);
    }

    session.write('\r');
    session.end();
  });

  it('wraps the full join with a CJK default cleanly, and every row stays within budget', async () => {
    // `? 你的名字 (张三)` (18 columns) at 10 columns: the default-value part
    // wraps to its own row; once 李四 is typed, every re-rendered row must
    // still fit the 10-column budget.
    const session = withRawStreams(
      ({ input, output }) =>
        inputPrompt({ message: '你的名字', default: '张三' }, { input, output }),
      10,
    );
    await setImmediate();

    const rows = (await interpretTerminalOutput(session.raw(), 10)).split('\n');
    expect(rows[0]).toBe('? 你的名字');
    expect(rows[1]).toBe(' (张三)');
    for (const row of rows) {
      expect(stringWidth(row)).toBeLessThanOrEqual(10);
    }

    session.write('李四');
    await setImmediate();
    const typedRows = (await interpretTerminalOutput(session.raw(), 10)).split('\n');
    expect(typedRows[0]).toBe('? 你的名字');
    expect(typedRows[1]).toBe(' 李四');
    for (const row of typedRows) {
      expect(stringWidth(row)).toBeLessThanOrEqual(10);
    }

    session.write('\r');
    session.end();
  });

  it('never splits a double-width character across rows at any narrow budget', async () => {
    // Boundary sweep over budgets that cut mid-character: a wide character
    // must move whole to the next row, never be halved.
    for (const { message, columns } of [
      { message: '内容', columns: 5 },
      { message: '界界界', columns: 7 },
      { message: '你的名字', columns: 8 },
    ] as const) {
      const session = withRawStreams(
        ({ input, output }) => inputPrompt({ message }, { input, output }),
        columns,
      );
      await setImmediate();

      const rows = stripVTControlCharacters(session.raw()).split('\n');
      for (const row of rows) {
        expect(stringWidth(row)).toBeLessThanOrEqual(columns);
        // A halved surrogate or a dangling combining half would surface as
        // U+FFFD in the bytes the prompt wrote.
        expect(row).not.toContain('\uFFFD');
      }
      // The full message survives the wrap character-for-character.
      expect(rows.join('')).toContain(message);

      session.write('\r');
      session.end();
    }
  });
});

describe('CJK cursor-row pagination through the terminal grid (zh)', () => {
  it('moves the pointer across multi-row wrapped CJK choices without losing or eating a row', async () => {
    // CJK-heavy choices in a 10-column terminal: every choice row wraps to
    // two grid rows, so the status line plus pointer moves exercise the
    // erase/cursor-up arithmetic over wide rows. The raw stream is replayed
    // through @xterm/headless — the same grid a user's terminal shows — and
    // the pointer must land on the right choice with the row count intact.
    const choices = [
      { name: '界界界界界界界界', value: '一' },
      { name: '世界世界世界世界', value: '二' },
    ];

    let raw = '';
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const stdout = Object.assign(new PassThrough(), { columns: 10 });
    stdout.setEncoding('utf8').on('data', (chunk: string) => {
      raw += chunk;
    });

    const answer = select(
      { message: '请选择一个国家', choices },
      { input: stdin, output: stdout },
    );
    await setImmediate();

    // Grid while idle: the status line wraps to two rows, both choices wrap
    // to two rows each, and the pointer sits on the first choice.
    const idleGrid = await interpretTerminalOutput(raw, 10);
    const idleLines = idleGrid.split('\n');
    expect(idleLines[0]).toBe('? 请选择一');
    expect(idleLines[1]).toBe('个国家');
    expect(idleGrid).toContain('❯ 界界界界');
    expect(idleGrid).toContain('界界界界');
    for (const row of idleLines) {
      expect(stringWidth(row)).toBeLessThanOrEqual(10);
    }

    stdin.write('\u001b[B'); // down: pointer onto the second choice
    await setImmediate();
    // The erase + cursor-up sequence moved the pointer across the multi-row
    // wrapped items: the grid comes out identical in row count, with the
    // pointer on the second choice — a wrong CJK row count would eat a row
    // or leave artifacts behind.
    const movedGrid = await interpretTerminalOutput(raw, 10);
    expect(movedGrid.split('\n')).toHaveLength(idleLines.length);
    expect(movedGrid).toContain('❯ 世界世界');
    expect(movedGrid).not.toContain('❯ 界界界界');
    expect(movedGrid).toContain('世界世界');

    stdin.write('\r'); // select it
    await expect(answer).resolves.toBe('二');
    // The done line shows the chosen choice's name, wrapped within budget.
    const doneGrid = await interpretTerminalOutput(raw, 10);
    const doneRows = doneGrid.split('\n');
    expect(doneRows[0]).toBe('✔ 请选择一');
    expect(doneRows[1]).toBe('个国家 世');
    expect(doneRows[2]).toBe('界世界世界');
    expect(doneRows[3]).toBe('世界');
    for (const row of doneRows) {
      expect(stringWidth(row)).toBeLessThanOrEqual(10);
    }

    stdin.end();
    stdout.destroy();
  });
});
