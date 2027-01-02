import * as readline from 'node:readline';
import { PassThrough, Writable } from 'node:stream';
import { setTimeout } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import MuteStream from 'mute-stream';
import { cursorDown, cursorTo, cursorUp, eraseLines } from '@inquirer/ansi';
import {
  createPrompt,
  ExitPromptError,
  HookError,
  isEnterKey,
  useBusy,
  useEffect,
  useKeypress,
  useRef,
  useState,
} from '../index.ts';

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

  it('moves the cursor between the rows of a wrapped line', async () => {
    const chunks: string[] = [];
    const output = Object.assign(
      new Writable({
        write(chunk: Buffer | string, _encoding, callback) {
          chunks.push(String(chunk));
          callback();
        },
      }),
      { columns: 10 },
    );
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

    // `? abcdefgh` fills the first row, `ijkl` is on the second one.
    input.write('abcdefghijkl');

    // Home and End move the cursor without rendering.
    chunks.length = 0;
    input.write('\u001B[H');
    expect(chunks).toEqual([cursorUp(1) + cursorTo(2)]);

    chunks.length = 0;
    input.write('\u001B[F');
    expect(chunks).toEqual([cursorDown(1) + cursorTo(4)]);

    // The next frame must be erased from its last row, not from the cursor's.
    input.write('\u001B[H');
    chunks.length = 0;
    input.write('X');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain(cursorDown(1) + eraseLines(2));

    input.write('\r');
    await expect(answer).resolves.toBe('Xabcdefghijkl');
  });

  it('keeps the erase anchored on the frame last row with bottom content', async () => {
    const chunks: string[] = [];
    const output = Object.assign(
      new Writable({
        write(chunk: Buffer | string, _encoding, callback) {
          chunks.push(String(chunk));
          callback();
        },
      }),
      { columns: 10 },
    );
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
      return [`? ${value}`, 'working...'];
    });

    const answer = prompt({}, { input, output });

    // `? abcdefgh` fills the first row, `ijkl` is on the second one, and the
    // bottom content sits on a row of its own under them.
    input.write('abcdefghijkl');

    chunks.length = 0;
    input.write('\u001B[H');
    expect(chunks).toEqual([cursorUp(1) + cursorTo(2)]);

    chunks.length = 0;
    input.write('\u001B[F');
    expect(chunks).toEqual([cursorDown(1) + cursorTo(4)]);

    // The next frame erases from its last row, the bottom content included.
    input.write('\u001B[H');
    chunks.length = 0;
    input.write('X');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain(cursorDown(2) + eraseLines(3));

    input.write('\r');
    await expect(answer).resolves.toBe('Xabcdefghijkl');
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

  it('writes once for pasted text and leaves the cursor after it', async () => {
    const chunks: string[] = [];
    const output = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const input = new MuteStream();
    input.unmute();

    const seen: string[] = [];
    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      const [value, setValue] = useState('');
      useKeypress((key, rl) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (rl.line.length <= 3) {
          seen.push(rl.line);
          setValue(rl.line);
        }
      });
      return `? ${value}`;
    });

    const answer = prompt({}, { input, output });
    chunks.length = 0;

    // The last two keys edit readline's line without rendering.
    input.write('abcde');
    expect(seen).toEqual(['a', 'ab', 'abc']);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain('? abc');
    // The cursor follows the whole typed line (`? ` + `abcde`), not what the
    // prompt's own state rendered.
    expect(chunks[0]).toContain('\u001B[8G');

    input.write('\r');
    await expect(answer).resolves.toBe('abc');
  });

  it('rejects when painting fails after a keypress', async () => {
    let broken = false;
    const output = new Writable({
      write(_chunk, _encoding, callback) {
        if (broken) throw new Error('output failed');
        callback();
      },
    });
    const input = new MuteStream();
    input.unmute();

    const prompt = createPrompt<string, Record<string, never>>(() => {
      const [value, setValue] = useState('');
      useKeypress((_key, rl) => setValue(rl.line));
      return `? ${value}`;
    });

    const answer = prompt({}, { input, output });
    broken = true;
    // The write, and the paint it triggers, are synchronous.
    input.write('a');
    broken = false;

    await expect(answer).rejects.toThrow('output failed');
  });

  it('syncs the cursor on a left arrow sent as bytes and on a synthetic one', async () => {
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
        if (isEnterKey(key)) done(value);
        else setValue(rl.line);
      });
      return `? ${value}`;
    });

    const answer = prompt({}, { input, output });
    input.write('abc');
    chunks.length = 0;

    // A terminal key: readline decodes it from a `data` event.
    input.write('\u001B[D');
    expect(chunks).toEqual([cursorTo(4)]);

    // A keypress with no `data` event, like @inquirer/testing's fallback.
    chunks.length = 0;
    input.emit('keypress', undefined, { name: 'left', ctrl: false, shift: false });
    expect(chunks).toEqual([cursorTo(3)]);

    input.write('X\r');
    await expect(answer).resolves.toBe('aXbc');
  });
});

describe('createPrompt key dispatch', () => {
  it('relies on readline adding exactly one keypress listener to its input', () => {
    const input = new PassThrough();
    const rl = readline.createInterface({
      input,
      output: new PassThrough(),
      terminal: true,
    });
    expect(input.listenerCount('keypress')).toBe(1);
    rl.close();
  });

  it.each<{ when: string; handler: Parameters<typeof useKeypress>[0] }>([
    {
      when: 'after an await',
      handler: async (key) => {
        await Promise.resolve();
        key.preventDefault();
      },
    },
    {
      when: 'after reading the line',
      handler: (key, rl) => {
        if (rl.line === 'a') key.preventDefault();
      },
    },
  ])('throws when preventDefault() comes $when', async ({ handler }) => {
    const input = new MuteStream();
    input.unmute();
    const prompt = createPrompt<string, Record<string, never>>(() => {
      useKeypress(handler);
      return '?';
    });

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('a');

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [@inquirer/core] preventDefault() was called after readline applied the key "a": call it before the handler uses rl or awaits.]`,
    );
  });

  it('lets a later useKeypress handler prevent the key', async () => {
    const input = new MuteStream();
    input.unmute();
    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      const [value, setValue] = useState('');
      useKeypress((key) => {
        if (isEnterKey(key)) done(value);
      });
      useKeypress((key, rl) => {
        if (key.name === 'x') key.preventDefault();
        else setValue(rl.line);
      });
      return `? ${value}`;
    });

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('axb\r');

    await expect(answer).resolves.toBe('ab');
  });

  it('names the modifiers of the key preventDefault() came too late for', async () => {
    const input = new MuteStream();
    input.unmute();
    const prompt = createPrompt<string, Record<string, never>>(() => {
      useKeypress((key, rl) => {
        if (rl.line === '') key.preventDefault();
      });
      return '?';
    });

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('\u0014');

    await expect(answer).rejects.toThrow('the key "ctrl+t"');
  });

  it('lets ctrl+c reject a prompt that prevents every key', async () => {
    const input = new MuteStream();
    input.unmute();
    const prompt = createPrompt<string, Record<string, never>>(() => {
      useKeypress((key) => key.preventDefault());
      return '?';
    });

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('\u0003');

    await expect(answer).rejects.toThrow(ExitPromptError);
  });
});

describe('createPrompt busy prompts', () => {
  // A prompt that turns busy on "b", and answers its line on Enter.
  const makePrompt = (seen: string[] = []) =>
    createPrompt<string, Record<string, never>>((_config, done) => {
      const [busy, setBusy] = useState(false);
      useBusy(busy);
      useKeypress((key, rl) => {
        seen.push(key.name);
        if (key.name === 'b') {
          key.preventDefault();
          setBusy(true);
        } else if (isEnterKey(key)) {
          done(rl.line);
        }
      });
      return '?';
    });

  it('runs no handler and keeps every key from the line while busy', async () => {
    const input = new MuteStream();
    input.unmute();
    const seen: string[] = [];
    const answer = makePrompt(seen)({}, { input, output: new PassThrough() });

    input.write('ab');
    input.write('c\r\u0004');
    input.write('\u0003');

    await expect(answer).rejects.toThrow(ExitPromptError);
    expect(seen).toEqual(['a', 'b']);
  });

  it('lets Ctrl+D end the input on an empty line while busy', async () => {
    const input = Object.assign(new MuteStream(), { isTTY: true });
    input.unmute();
    const answer = makePrompt()({}, { input, output: new PassThrough() });

    input.write('b\u0004');

    await expect(answer).rejects.toThrow('User force closed the prompt with EOF');
  });

  it('keeps Ctrl+D from a line with text while busy', async () => {
    const input = Object.assign(new MuteStream(), { isTTY: true });
    input.unmute();
    let setBusy!: (busy: boolean) => void;
    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      const [busy, setter] = useState(false);
      setBusy = setter;
      useBusy(busy);
      useKeypress((key, rl) => {
        if (key.name === 'b') {
          key.preventDefault();
          setter(true);
        } else if (isEnterKey(key)) {
          // Readline's Enter would clear the line before it is read.
          key.preventDefault();
          done(rl.line);
        }
      });
      return '?';
    });
    const answer = prompt({}, { input, output: new PassThrough() });

    // Ctrl+A moves to the start, where Ctrl+D would delete the "x".
    input.write('x\u0001b\u0004');
    await setTimeout(0);
    setBusy(false);
    input.write('\r');

    await expect(answer).resolves.toBe('x');
  });

  it('is busy while any of its useBusy calls says so', async () => {
    const input = new MuteStream();
    input.unmute();
    const seen: string[] = [];
    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      const [busy, setBusy] = useState(false);
      useBusy(false);
      useBusy(busy);
      useKeypress((key, rl) => {
        seen.push(key.name);
        if (key.name === 'b') setBusy(true);
        if (isEnterKey(key)) done(rl.line);
      });
      return '?';
    });

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('ab\r');
    input.write('\u0003');

    await expect(answer).rejects.toThrow(ExitPromptError);
    expect(seen).toEqual(['a', 'b']);
  });
});

describe('createPrompt without an editable line', () => {
  const makePrompt = (seen: string[]) =>
    createPrompt<string, Record<string, never>>(
      (_config, done) => {
        useKeypress((key, rl) => {
          // Reading the line decides nothing: the key is kept from readline
          // already, so a later preventDefault() doesn't throw.
          seen.push(`${key.name}:${rl.line}`);
          key.preventDefault();
          if (isEnterKey(key)) done(rl.line);
        });
        return '?';
      },
      { editableLine: false },
    );

  it('keeps every key from the line, and gives each one to the handlers', async () => {
    const input = new MuteStream();
    input.unmute();
    const seen: string[] = [];
    const answer = makePrompt(seen)({}, { input, output: new PassThrough() });

    input.write('ab\r');

    await expect(answer).resolves.toBe('');
    expect(seen).toEqual(['a:', 'b:', 'return:']);
  });

  it('lets Ctrl+D end the input', async () => {
    const input = Object.assign(new MuteStream(), { isTTY: true });
    input.unmute();
    const answer = makePrompt([])({}, { input, output: new PassThrough() });

    input.write('a\u0004');

    await expect(answer).rejects.toThrow('User force closed the prompt with EOF');
  });

  it.each([false, true])('lets Ctrl+C reject the prompt (busy: %s)', async (busy) => {
    const input = new MuteStream();
    input.unmute();
    const prompt = createPrompt<string, Record<string, never>>(
      () => {
        useBusy(busy);
        useKeypress(() => {});
        return '?';
      },
      { editableLine: false },
    );

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('\u0003');

    await expect(answer).rejects.toThrow(ExitPromptError);
  });

  // Readline on Windows does nothing on Ctrl+Z: there is no SIGTSTP.
  it.skipIf(process.platform === 'win32')('lets Ctrl+Z reach readline', async () => {
    const input = new MuteStream();
    input.unmute();
    const prompt = createPrompt<string, Record<string, never>>(
      (_config, done) => {
        // A SIGTSTP listener keeps readline from suspending the process.
        useEffect((rl) => {
          rl.on('SIGTSTP', () => done('suspended'));
        }, []);
        return '?';
      },
      { editableLine: false },
    );

    const answer = prompt({}, { input, output: new PassThrough() });
    input.write('\u001a');

    await expect(answer).resolves.toBe('suspended');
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
    await setTimeout(10);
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
    await setTimeout(10);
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
    await setTimeout(10);
    input.end('\r');

    await expect(answer).resolves.toBe('a');
  });
});

describe('createPrompt AsyncLocalStorage isolation', () => {
  it('registers signal-exit and abort listeners outside the hook store context', async () => {
    const assertOutsideHookStore = () => {
      expect(() => useRef(0)).toThrow(HookError);
    };

    let observedSignalListeners = 0;
    const onNewListener = (event: string | symbol) => {
      if (event === 'SIGINT') {
        observedSignalListeners += 1;
        assertOutsideHookStore();
      }
    };

    let observedAbortListeners = 0;
    const controller = new AbortController();
    const origAddEventListener = controller.signal.addEventListener.bind(
      controller.signal,
    );
    const addListenerSpy = vi
      .spyOn(controller.signal, 'addEventListener')
      .mockImplementation((...args) => {
        observedAbortListeners += 1;
        assertOutsideHookStore();
        return origAddEventListener(...args);
      });

    const input = new MuteStream();
    input.unmute();
    const output = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });

    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      useKeypress((key) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });
      return '? ok';
    });

    process.on('newListener', onNewListener);
    try {
      const answer = prompt({}, { input, output, signal: controller.signal });
      input.write('\r');
      await expect(answer).resolves.toBe('done');
    } finally {
      process.removeListener('newListener', onNewListener);
      addListenerSpy.mockRestore();
    }

    expect(observedSignalListeners).toBeGreaterThan(0);
    expect(observedAbortListeners).toBe(1);
  });
});

describe('createPrompt promise shape and caller filename', () => {
  const makeOutput = () =>
    new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });

  it('returns a plain promise without a cancel() method', async () => {
    const prompt = createPrompt<string, Record<string, never>>((_config, done) => {
      useKeypress((key) => {
        if (isEnterKey(key)) {
          done('answered');
        }
      });
      return '? ok';
    });

    const input = new MuteStream();
    input.unmute();
    const answer = prompt({}, { input, output: makeOutput() });

    expect('cancel' in answer).toBe(false);

    input.write('\r');
    await expect(answer).resolves.toBe('answered');
  });

  it('still reports the caller filename when a prompt returns undefined', async () => {
    // @ts-expect-error Testing invalid prompt return value at runtime.
    const invalidPrompt = createPrompt(() => {});
    const input = new MuteStream();
    input.unmute();

    await expect(invalidPrompt({}, { input, output: makeOutput() })).rejects.toThrow(
      /Prompt functions must return a string\.\n\s+at .*create-prompt\.vitest\.ts/,
    );
  });
});
