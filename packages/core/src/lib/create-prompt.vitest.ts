import { PassThrough, Writable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import MuteStream from 'mute-stream';
import { createPrompt, isEnterKey, useKeypress, useState } from '../index.ts';

describe('createPrompt cursor sync', () => {
  it('writes once per rendering keystroke and still syncs cursor-only moves', async () => {
    const chunks: string[] = [];
    const output = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const input = new MuteStream();
    input.unmute();

    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      const [value, setValue] = useState('');
      useKeypress((key, rl) => {
        if (isEnterKey(key)) {
          done(value);
        } else {
          setValue(rl.line);
        }
      });
      return `? ${value}`;
    });

    const answer = prompt({}, { input, output });
    chunks.length = 0;

    // Typing 'a' triggers a render: should emit exactly one write, not a
    // separate cursorTo() write followed by the render write.
    input.write('a');
    expect(chunks).toHaveLength(1);

    // Moving the cursor left changes rl.cursor without changing rl.line
    // (no state update / no render): should emit a cursor position update.
    chunks.length = 0;
    input.write('\u001B[D');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain('\u001B[');

    // Pressing Left again at column 0 neither renders nor moves the cursor.
    chunks.length = 0;
    input.write('\u001B[D');
    expect(chunks).toHaveLength(0);

    input.write('\r');
    await expect(answer).resolves.toBe('a');
  });

  it('recomputes cursor column when the rendered prompt line changes without input', async () => {
    const chunks: string[] = [];
    const output = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const input = new MuteStream();
    input.unmute();

    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      const [label, setLabel] = useState('short');
      useKeypress((key) => {
        if (isEnterKey(key)) {
          done(label);
        } else {
          setLabel('a much longer prompt');
        }
      });
      return label;
    });

    const answer = prompt({}, { input, output });
    // Initial cursorTo column for "short" (length 5 -> column 6, 1-indexed)
    expect(chunks.at(-1)).toContain('\u001B[6G');

    chunks.length = 0;
    input.write('\u001B[B'); // Down arrow changes prompt text without modifying rl.line
    // Updated cursorTo column for "a much longer prompt" (length 20 -> column 21)
    expect(chunks.at(-1)).toContain('\u001B[21G');

    input.write('\r');
    await expect(answer).resolves.toBe('a much longer prompt');
  });
});

describe('createPrompt type-ahead input', () => {
  // A TTY input with data written before the prompt starts, like keystrokes
  // a user typed while the terminal wasn't under our control yet. A plain
  // PassThrough lacks isTTY, so the prompt treats it as a TTY via the flag.
  const makeTTYInput = () => {
    const input = new PassThrough();
    Object.defineProperty(input, 'isTTY', { value: true });
    return input;
  };

  const makeOutput = () =>
    new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });

  const textPrompt = createPrompt<string, Record<string, never>>((_config, done) => {
    const [value, setValue] = useState('');
    useKeypress((key, rl) => {
      if (isEnterKey(key)) {
        done(value);
      } else {
        setValue(rl.line);
      }
    });
    return `? ${value}`;
  });

  it('discards keystrokes buffered before the prompt starts by default', async () => {
    const input = makeTTYInput();
    input.write('a'); // Typed before the prompt existed.

    const answer = textPrompt({}, { input, output: makeOutput() });
    await sleep(10);
    input.end('\r');

    await expect(answer).resolves.toBe('');
  });

  it('keeps buffered keystrokes when keepKeypressBuffer is set', async () => {
    const input = makeTTYInput();
    input.write('a');

    const answer = textPrompt(
      {},
      { input, output: makeOutput(), keepKeypressBuffer: true },
    );
    await sleep(10);
    input.end('\r');

    await expect(answer).resolves.toBe('a');
  });

  it('keeps buffered keystrokes when keepKeypressBuffer is explicitly false for a non-TTY input', async () => {
    // Non-TTY inputs never defer the first render, so pre-buffered data is
    // already processed even with the option unset; the explicit flag must
    // not change that.
    const input = new PassThrough();
    input.write('a');

    const answer = textPrompt(
      {},
      { input, output: makeOutput(), keepKeypressBuffer: false },
    );
    await sleep(10);
    input.end('\r');

    await expect(answer).resolves.toBe('a');
  });
});
