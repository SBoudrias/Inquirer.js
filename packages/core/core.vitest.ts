import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, describe, it, expect, expectTypeOf, vi } from 'vitest';
import { render } from '@inquirer/testing';
import { stripVTControlCharacters, styleText } from 'node:util';
import { setImmediate, setTimeout } from 'node:timers/promises';
import {
  createPrompt,
  useEffect,
  useKeypress,
  useState,
  useRef,
  useMemo,
  usePrefix,
  isDownKey,
  isUpKey,
  isEnterKey,
  isSpaceKey,
  isShiftKey,
  Separator,
  AbortPromptError,
  ValidationError,
  HookError,
  makeTheme,
} from './src/index.ts';
import type { KeypressEvent, Status, Theme } from './src/index.ts';
import { defaultTheme } from './src/lib/theme.ts';
import type { StatusLineParts } from './src/lib/theme.ts';
import type { PartialDeep } from '@inquirer/type';
import { cursorLeft, cursorShow, eraseLines } from '@inquirer/ansi';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('createPrompt()', () => {
  it('onKeypress: allow to implement custom behavior on keypress', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const [value, setValue] = useState('');

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (isDownKey(key)) {
          setValue('down');
        } else if (isUpKey(key)) {
          setValue('up');
        } else if (isShiftKey(key)) {
          setValue('shift');
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, getScreen } = await render(prompt, { message: 'Question' });

    events.keypress({ name: 'space', shift: true });
    expect(getScreen()).toEqual('Question shift');
    events.keypress('down');
    expect(getScreen()).toEqual('Question down');
    events.keypress('up');
    expect(getScreen()).toEqual('Question up');
    events.keypress('enter');

    await expect(answer).resolves.toEqual('up');
  });

  it('useEffect: works with setting state at once with objects', async () => {
    const Prompt = (_config: { message: string }, done: (value: string) => void) => {
      const [value, setValue] = useState([1, 2]);

      useEffect(() => {
        setValue([1, 3]);
      }, []);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(String(value));
        }
      });

      return String(value);
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });
    events.keypress('enter');

    // awaiting it instead of using await expect(answer).resolves.toEqual('1,3')
    // as this produces a better error message.
    const resolvedAnswer = await answer;
    expect(resolvedAnswer).toEqual('1,3');
  });

  it('useEffect: re-run only on change', async () => {
    const effect = vi.fn();
    const effectCleanup = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const [value, setValue] = useState('');

      useEffect(() => {
        effect(value);

        return effectCleanup;
      }, [value]);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (isDownKey(key)) {
          setValue('down');
        } else if (isUpKey(key)) {
          setValue('up');
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    expect(effect).toHaveBeenLastCalledWith('');
    expect(effect).toHaveBeenCalledTimes(1);
    events.keypress('down');
    expect(effect).toHaveBeenLastCalledWith('down');
    expect(effect).toHaveBeenCalledTimes(2);
    expect(effectCleanup).toHaveBeenCalledTimes(1);

    // No change, no cleanup
    events.keypress('down');
    expect(effect).toHaveBeenCalledTimes(2);

    events.keypress('up');
    expect(effect).toHaveBeenLastCalledWith('up');
    expect(effect).toHaveBeenCalledTimes(3);
    expect(effectCleanup).toHaveBeenCalledTimes(2);
    events.keypress('enter');

    await expect(answer).resolves.toEqual('up');
  });

  it('useEffect: re-run only on change', async () => {
    const effect = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const [value, setValue] = useState('');
      const ref = useRef({ foo: 'bar' });

      // If the ref is always the same object, then the effect will no re-run.
      useEffect(() => {
        effect(ref);
        expect(ref.current.foo).toEqual('bar');
      }, [ref.current]);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (isDownKey(key)) {
          setValue('down');
        } else if (isUpKey(key)) {
          setValue('up');
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    events.keypress('down');
    events.keypress('down');
    events.keypress('up');
    events.keypress('enter');

    expect(effect).toHaveBeenCalledTimes(1);
    await expect(answer).resolves.toEqual('up');
  });

  it('useEffect: is not called synchronously during render', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      let value = 'outside';

      useEffect(() => {
        value = 'inside';
      }, []);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      expect(value).toEqual('outside');

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    events.keypress('enter');

    await expect(answer).resolves.toEqual('done');
  });

  it('useState: re-render only on change', async () => {
    const renderSpy = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();

      const [value, setValue] = useState('');

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (isDownKey(key)) {
          setValue('down');
        } else if (isUpKey(key)) {
          setValue('up');
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });
    expect(renderSpy).toHaveBeenCalledTimes(1);

    events.keypress('down');
    expect(renderSpy).toHaveBeenCalledTimes(2);

    events.keypress('down');
    expect(renderSpy).toHaveBeenCalledTimes(2);

    events.keypress('up');
    expect(renderSpy).toHaveBeenCalledTimes(3);
    events.keypress('enter');

    await expect(answer).resolves.toEqual('up');
  });

  it('useState: setter accepts a reducer/action function', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const [value, setValue] = useState('');

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (isDownKey(key)) {
          setValue((current) => `${current}down`);
        } else if (isUpKey(key)) {
          setValue((current) => `${current}up`);
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    events.keypress('down');
    events.keypress('down');
    events.keypress('up');
    events.keypress('enter');

    // Each reducer reads the latest value: 'down' -> 'downdown' -> 'downdownup'
    await expect(answer).resolves.toEqual('downdownup');
  });

  it('useState: reducer that returns the same value does not re-render', async () => {
    const renderSpy = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();

      const [value, setValue] = useState('same');

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        } else if (isDownKey(key)) {
          setValue((current) => current);
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });
    expect(renderSpy).toHaveBeenCalledTimes(1);

    events.keypress('down');
    expect(renderSpy).toHaveBeenCalledTimes(1);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('same');
  });

  it('useState: NaN is treated as unchanged (Object.is semantics)', async () => {
    const renderSpy = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();

      const [value, setValue] = useState<number>(Number.NaN);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(`${value}`);
        } else if (isDownKey(key)) {
          setValue(Number.NaN);
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });
    expect(renderSpy).toHaveBeenCalledTimes(1);

    events.keypress('down');
    expect(renderSpy).toHaveBeenCalledTimes(1);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('NaN');
  });

  it('useState: set state is always bound to the async context', async () => {
    const eventEmitter = new EventEmitter();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const [value, setValue] = useState('default');

      useEffect(() => {
        const listener = () => {
          setValue('updated');
        };

        eventEmitter.addListener('update', listener);
        return () => {
          eventEmitter.removeListener('update', listener);
        };
      }, []);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(value);
        }
      });

      return `${config.message} ${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    eventEmitter.emit('update');
    events.keypress('enter');

    await expect(answer).resolves.toEqual('updated');
  });

  it('useState: preserves setter identity across re-renders', async () => {
    const setters = new Set<unknown>();
    const Prompt = (_config: Record<string, never>, done: (value: number) => void) => {
      const [count, setCount] = useState(0);
      setters.add(setCount);

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done(count);
        } else {
          setCount((n) => n + 1);
        }
      });

      return `Count: ${count}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, {});

    events.keypress('a');
    events.keypress('b');
    events.keypress('enter');

    await expect(answer).resolves.toBe(2);
    expect(setters.size).toBe(1);
  });

  it('useKeypress: calls the handler once per keypress', async () => {
    const handler = vi.fn();
    const prompt = createPrompt(() => {
      const [count, setCount] = useState(0);
      useKeypress((key: KeypressEvent) => {
        handler(key.name);
        setCount(count + 1);
      });

      return `count: ${count}`;
    });

    const abortController = new AbortController();
    const { answer, events, getScreen } = await render(
      prompt,
      { message: 'Question' },
      { signal: abortController.signal },
    );
    events.keypress('a');
    events.keypress('b');
    events.keypress('c');

    expect(handler.mock.calls).toEqual([['a'], ['b'], ['c']]);
    expect(getScreen()).toContain('count: 3');

    abortController.abort();
    await expect(answer).rejects.toThrow(AbortPromptError);
  });

  it('useKeypress: only re-render once on state changes', async () => {
    const renderSpy = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();

      const [value, setValue] = useState('value');
      const [key, setKey] = useState('key');

      useKeypress((event: KeypressEvent) => {
        if (isEnterKey(event)) {
          done(value);
        } else {
          setValue('foo');
          setKey('bar');
        }
      });

      return `${config.message} ${key}:${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });
    expect(renderSpy).toHaveBeenCalledTimes(1);

    events.keypress('down');
    expect(renderSpy).toHaveBeenCalledTimes(2);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('foo');
  });

  it('useKeypress: ignores keypresses after the prompt is done', async () => {
    const handler = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        handler(key.name);

        if (isEnterKey(key)) {
          done('done');
        }
      });

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    events.keypress('enter');
    events.keypress('down');

    await expect(answer).resolves.toEqual('done');
    expect(handler).toHaveBeenCalledTimes(1);
    // keypress() sends the terminal's \r byte for enter, which readline's
    // decoder reports as the 'return' key — the name a real keystroke gets.
    expect(handler).toHaveBeenCalledWith('return');
  });

  it('useKeypress: ignores keypresses after the prompt is aborted', async () => {
    const handler = vi.fn();
    const Prompt = (config: { message: string }) => {
      useKeypress((key: KeypressEvent) => {
        handler(key.name);
      });

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const abortController = new AbortController();
    const { answer, events } = await render(
      prompt,
      { message: 'Question' },
      { signal: abortController.signal },
    );

    abortController.abort();
    events.keypress('down');

    await expect(answer).rejects.toThrow(AbortPromptError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('on already-aborted signal: runs the terminal cleanup', async () => {
    const Prompt = (config: { message: string }) => config.message;

    const prompt = createPrompt(Prompt);
    const { answer, getFullOutput } = await render(
      prompt,
      { message: 'Question' },
      { signal: AbortSignal.abort() },
    );

    await expect(answer).rejects.toThrow(AbortPromptError);
    // The prompt never rendered, but settling still restores the cursor and
    // closes the readline interface (screen.done() + output.end()).
    const fullOutput = await getFullOutput({ raw: true });
    expect(fullOutput).toContain(cursorShow);
  });

  it('settlement: cancels the pending initial render on abort', async () => {
    const Prompt = vi.fn((config: { message: string }) => config.message);

    const prompt = createPrompt(Prompt);
    const input = new PassThrough();
    Object.defineProperty(input, 'isTTY', { value: true });
    const output = new PassThrough();
    const abortController = new AbortController();

    const answer = prompt(
      { message: 'Question' },
      { input, output, signal: abortController.signal },
    );

    abortController.abort();

    await expect(answer).rejects.toThrow(AbortPromptError);
    await setImmediate();
    expect(Prompt).not.toHaveBeenCalled();
    expect(input.listenerCount('keypress')).toBe(0);
  });

  it('settlement: cancels the pending initial render on abort with mocked timers', async () => {
    vi.useFakeTimers();

    const Prompt = vi.fn((config: { message: string }) => config.message);

    const prompt = createPrompt(Prompt);
    const input = new PassThrough();
    Object.defineProperty(input, 'isTTY', { value: true });
    const output = new PassThrough();
    const abortController = new AbortController();

    const answer = prompt(
      { message: 'Question' },
      { input, output, signal: abortController.signal },
    );

    abortController.abort();

    await expect(answer).rejects.toThrow(AbortPromptError);
    // `node:timers/promises` bypasses the mocked timers, so this settles the
    // real setImmediate the initial render was deferred with.
    await setImmediate();
    expect(Prompt).not.toHaveBeenCalled();
    expect(input.listenerCount('keypress')).toBe(0);
  });

  it('settlement: starts the deferred initial render and answers normally', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const input = new PassThrough();
    Object.defineProperty(input, 'isTTY', { value: true });
    const output = new PassThrough();
    output.write = () => true; // suppress output

    const answer = prompt({ message: 'Question' }, { input, output });

    await setImmediate();
    // The deferred initial render ran: the readline interface is live and
    // listening for keypresses.
    expect(input.listenerCount('keypress')).toBeGreaterThan(0);

    input.write('\r');
    await expect(answer).resolves.toBe('done');
  });

  it('useEffect: a throwing cleanup rejects the prompt and drops the answer', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      useEffect(
        () => () => {
          throw new Error('cleanup failed');
        },
        [],
      );

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    events.keypress('enter');

    await expect(answer).rejects.toThrow('cleanup failed');
  });

  it('useEffect: a throwing cleanup supersedes the abort error', async () => {
    // Documents the settlement semantics: cleanup errors surface as the prompt
    // rejection, replacing the original settlement error (here AbortPromptError).
    const Prompt = (config: { message: string }) => {
      useEffect(
        () => () => {
          throw new Error('cleanup failed');
        },
        [],
      );

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const abortController = new AbortController();
    const { answer } = await render(
      prompt,
      { message: 'Question' },
      { signal: abortController.signal },
    );

    abortController.abort();

    await expect(answer).rejects.toThrow('cleanup failed');
  });

  it('useEffect: a throwing cleanup still runs subsequent cleanups, clears timers, and removes keypress listeners', async () => {
    vi.useFakeTimers();

    const secondCleanup = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useEffect(
        () => () => {
          throw new Error('first cleanup failed');
        },
        [],
      );

      useEffect(() => secondCleanup, []);

      const prefix = usePrefix({ status: 'loading' });

      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      return `${prefix} ${config.message}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, input } = await render(prompt, { message: 'Question' });

    events.keypress('enter');

    await expect(answer).rejects.toThrow('first cleanup failed');
    expect(secondCleanup).toHaveBeenCalledTimes(1);
    expect(input.listenerCount('keypress')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settlement: a throwing prompt-level cleanup still runs remaining cleanups and terminal teardown', async () => {
    const abortController = new AbortController();
    const removeSpy = vi
      .spyOn(abortController.signal, 'removeEventListener')
      .mockImplementation(() => {
        throw new Error('signal cleanup failed');
      });

    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, input, getFullOutput } = await render(
      prompt,
      { message: 'Question' },
      { signal: abortController.signal },
    );

    try {
      events.keypress('enter');
      await expect(answer).rejects.toThrow('signal cleanup failed');
    } finally {
      removeSpy.mockRestore();
    }

    // Subsequent prompt cleanups (including screen.checkCursorPos keypress
    // listener) and screen.done() still ran despite the first cleanup throwing.
    expect(input.listenerCount('keypress')).toBe(0);
    expect(await getFullOutput({ raw: true })).toContain(cursorShow);
  });

  it('settlement: ignores late state updates after abort and does not spawn spinner timers', async () => {
    vi.useFakeTimers();

    const renderSpy = vi.fn();
    let triggerLoading: (() => void) | undefined;

    const Prompt = (config: { message: string }) => {
      renderSpy();
      const [status, setStatus] = useState<'idle' | 'loading'>('idle');
      const prefix = usePrefix({ status });
      triggerLoading = () => setStatus('loading');
      return `${prefix} ${config.message}`;
    };

    const prompt = createPrompt(Prompt);
    const abortController = new AbortController();
    const { answer } = await render(
      prompt,
      { message: 'Question' },
      { signal: abortController.signal },
    );

    abortController.abort();
    await expect(answer).rejects.toThrow(AbortPromptError);

    const rendersBefore = renderSpy.mock.calls.length;
    triggerLoading?.();
    vi.advanceTimersByTime(1000);

    expect(renderSpy).toHaveBeenCalledTimes(rendersBefore);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settlement: ignores late state updates after normal resolution', async () => {
    vi.useFakeTimers();

    const renderSpy = vi.fn();
    let triggerLoading: (() => void) | undefined;

    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();
      const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
      const prefix = usePrefix({ status });
      triggerLoading = () => setStatus('loading');
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          setStatus('done');
          done('ok');
        }
      });
      return `${prefix} ${config.message}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events } = await render(prompt, { message: 'Question' });

    events.keypress('enter');
    await expect(answer).resolves.toBe('ok');

    const rendersBefore = renderSpy.mock.calls.length;
    triggerLoading?.();
    vi.advanceTimersByTime(1000);

    expect(renderSpy).toHaveBeenCalledTimes(rendersBefore);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('useEffect: only re-render once on state changes', async () => {
    const renderSpy = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();

      const [value, setValue] = useState('value');
      const [key, setKey] = useState('key');

      useEffect(() => {
        setValue('foo');
      }, []);

      useEffect(() => {
        setKey('bar');
      }, []);

      useKeypress((event: KeypressEvent) => {
        if (isEnterKey(event)) {
          done(value);
        }
      });

      return `${config.message} ${key}:${value}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, getScreen } = await render(prompt, { message: 'Question' });

    expect(renderSpy).toHaveBeenCalledTimes(2);
    expect(getScreen()).toMatchInlineSnapshot('"Question bar:foo"');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('foo');
  });

  it('useMemo: can memoize processing heavy tasks', async () => {
    const renderSpy = vi.fn();
    const memoSpy = vi.fn();
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      renderSpy();
      const [lastKeypress, setLastKeypress] = useState('');
      const [index, setIndex] = useState(0);

      const displayKeypress = useMemo(() => {
        memoSpy();

        if (!lastKeypress) {
          return "You haven't pressed any key yet";
        }
        return `Last pressed: ${lastKeypress}`;
      }, [lastKeypress]);

      useKeypress((event: KeypressEvent) => {
        if (isEnterKey(event)) {
          done(lastKeypress);
        } else if (isSpaceKey(event)) {
          // Space will just trigger a re-render
          setIndex(index + 1);
        } else {
          setLastKeypress(event.name);
        }
      });

      return `${config.message} ${displayKeypress}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, getScreen } = await render(prompt, { message: 'Question' });

    expect(memoSpy).toHaveBeenCalledTimes(1);
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(getScreen()).toMatchInlineSnapshot(
      '"Question You haven\'t pressed any key yet"',
    );

    events.keypress('a');
    expect(memoSpy).toHaveBeenCalledTimes(2);
    expect(renderSpy).toHaveBeenCalledTimes(2);
    expect(getScreen()).toMatchInlineSnapshot('"Question Last pressed: a"');

    events.keypress('a');
    expect(memoSpy).toHaveBeenCalledTimes(2);
    expect(renderSpy).toHaveBeenCalledTimes(2);

    events.keypress('b');
    expect(memoSpy).toHaveBeenCalledTimes(3);
    expect(renderSpy).toHaveBeenCalledTimes(3);
    expect(getScreen()).toMatchInlineSnapshot('"Question Last pressed: b"');

    events.keypress('space');
    expect(memoSpy).toHaveBeenCalledTimes(3);
    expect(renderSpy).toHaveBeenCalledTimes(4);
    events.keypress('space');
    expect(memoSpy).toHaveBeenCalledTimes(3);
    expect(renderSpy).toHaveBeenCalledTimes(5);
    expect(getScreen()).toMatchInlineSnapshot('"Question Last pressed: b"');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('b');
  });

  it('usePrefix() renders loader and prefix', async () => {
    vi.useFakeTimers();
    const delay = 300;
    let totalDuration = 0;
    let interval = 0;

    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const theme = makeTheme({
        prefix: {
          idle: '?',
          done: '✔',
          unicorn: '🦄',
        },
      });
      const [status, setStatus] = useState<Status>('loading');
      const prefix = usePrefix({ status, theme });

      interval = theme.spinner.interval;
      totalDuration = interval * theme.spinner.frames.length;

      useEffect(() => {
        // globalThis.setTimeout: this test fakes timers and advances them with
        // vi.advanceTimersByTime; node:timers/promises timers are never faked.
        globalThis.setTimeout(() => {
          setStatus('done');
        }, totalDuration);
      }, []);

      useKeypress((event: KeypressEvent) => {
        if (isEnterKey(event)) {
          done('');
        }
        if (isSpaceKey(event)) {
          setStatus('unicorn');
        }
      });

      return `${prefix} ${config.message}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, getScreen } = await render(prompt, { message: 'Question' });
    expect(getScreen()).toMatchInlineSnapshot(`"? Question"`);

    vi.advanceTimersByTime(delay + interval);
    expect(getScreen()).toMatchInlineSnapshot(`"⠋ Question"`);

    vi.advanceTimersByTime(interval);
    expect(getScreen()).toMatchInlineSnapshot(`"⠙ Question"`);

    vi.advanceTimersByTime(interval);
    expect(getScreen()).toMatchInlineSnapshot(`"⠹ Question"`);

    vi.advanceTimersByTime(interval);
    expect(getScreen()).toMatchInlineSnapshot(`"⠸ Question"`);

    vi.advanceTimersByTime(totalDuration);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Question"`);

    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`"🦄 Question"`);

    vi.useRealTimers();

    events.keypress('enter');
    await expect(answer).resolves.toEqual('');
  });

  it('usePrefix() supports unmerged custom theme objects', async () => {
    const customTheme: Theme = {
      ...makeTheme(),
      prefix: { idle: '>', done: '✔' },
    };
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      const prefix = usePrefix({
        status: 'idle',
        theme: customTheme,
      });

      useKeypress((event: KeypressEvent) => {
        if (isEnterKey(event)) {
          done('ok');
        }
      });

      return `${prefix} ${config.message}`;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, getScreen } = await render(prompt, { message: 'Question' });
    expect(getScreen()).toBe('> Question');

    events.keypress('enter');
    await expect(answer).resolves.toBe('ok');
  });

  it('allow cleaning the prompt after completion', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      return config.message;
    };

    const prompt = createPrompt(Prompt);
    const { answer, events, getScreen } = await render(
      prompt,
      { message: 'Question' },
      { clearPromptOnDone: true },
    );

    expect(getScreen()).toMatchInlineSnapshot('"Question"');
    events.keypress('enter');

    await expect(answer).resolves.toEqual('done');
    expect(getScreen({ raw: true })).toEqual(eraseLines(1) + cursorLeft + cursorShow);
  });

  it('clear timeout when force closing', { timeout: 1000 }, async () => {
    const exitSpy = vi.fn();
    const prompt = createPrompt((config: { message: string }) => {
      const timeout = useRef<NodeJS.Timeout | undefined>();
      const cleaned = useRef(false);
      useKeypress(() => {
        if (cleaned.current) {
          expect.unreachable('once cleaned up keypress should not be called');
        }
        clearTimeout(timeout.current);
        // globalThis.setTimeout: this handle is cleared with clearTimeout
        // below; the promise version only cancels through an AbortSignal.
        timeout.current = globalThis.setTimeout(() => {}, 1000);
      });

      exitSpy.mockImplementation(() => {
        clearTimeout(timeout.current);
        cleaned.current = true;
      });

      useEffect(() => exitSpy, []);

      return config.message;
    });

    const { answer, events } = await render(prompt, { message: 'Question' });

    // This triggers the timeout
    events.keypress('a');
    // This closes the readline
    events.keypress({ ctrl: true, name: 'c' });

    await expect(answer).rejects.toThrow('User force closed the prompt with SIGINT');

    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it('release listeners when done', async () => {
    const Prompt = (config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('done');
        }
      });

      return config.message;
    };
    const prompt = createPrompt(Prompt);

    const warningSpy = vi.fn();
    process.on('warning', warningSpy);

    for (let i = 0; i < 15; i++) {
      const { answer, events } = await render(prompt, { message: `Question ${i}` });
      events.keypress('enter');
      await expect(answer).resolves.toEqual('done');
    }

    expect(warningSpy).not.toHaveBeenCalled();
  });
});

it('allow aborting the prompt using signals', async () => {
  const Prompt = (config: { message: string }, done: (value: string) => void) => {
    useKeypress((key: KeypressEvent) => {
      if (isEnterKey(key)) {
        done('done');
      }
    });

    return config.message;
  };

  const prompt = createPrompt(Prompt);
  const abortController = new AbortController();
  const { answer } = await render(
    prompt,
    { message: 'Question' },
    { signal: abortController.signal },
  );

  abortController.abort();

  await expect(answer).rejects.toThrow(AbortPromptError);
});

it('should ignore keypresses buffered before prompt creation on a TTY', async () => {
  const prompt = createPrompt(
    (_config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('submitted');
        }
      });

      return 'Question?';
    },
  );

  // Use PassThrough which has proper stream buffering (like real process.stdin)
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = new PassThrough();
  output.write = () => true; // suppress output
  // On a terminal, keys typed before the prompt started are stale user input
  // (see issue #1303): the first render defers one tick and discards them.

  // Buffer an Enter keypress BEFORE the prompt exists
  input.write('\r');

  const answer = prompt({ message: 'test' }, { input, output });

  // The buffered Enter should NOT resolve the prompt
  const result = await Promise.race([
    answer.then(() => 'resolved'),
    setTimeout(200, 'pending'),
  ]);
  expect(result).toBe('pending');

  // A real Enter AFTER creation should still work
  input.write('\r');
  await expect(answer).resolves.toBe('submitted');
});

it('should consume input piped into non-TTY stdin before the prompt starts', async () => {
  const prompt = createPrompt(
    (_config: { message: string }, done: (value: string) => void) => {
      useKeypress((key: KeypressEvent) => {
        if (isEnterKey(key)) {
          done('submitted');
        }
      });

      return 'Question?';
    },
  );

  const input = new PassThrough();
  const output = new PassThrough();
  output.write = () => true; // suppress output

  // Piped stdin (no isTTY) is intentional input, e.g. answers written to a
  // child process's stdin the moment it is spawned. It must not be dropped
  // by the first-render deferral, or the prompt waits forever — the cause
  // of the intermittent 30s timeouts in the Deno integration suite.
  input.write('\r');

  const answer = prompt({ message: 'test' }, { input, output });

  await expect(answer).resolves.toBe('submitted');
});

it('fail on aborted signals', async () => {
  const Prompt = (config: { message: string }, done: (value: string) => void) => {
    useKeypress((key: KeypressEvent) => {
      if (isEnterKey(key)) {
        done('done');
      }
    });

    return config.message;
  };

  const prompt = createPrompt(Prompt);
  const { answer } = await render(
    prompt,
    { message: 'Question' },
    { signal: AbortSignal.abort() },
  );

  await expect(answer).rejects.toThrow(AbortPromptError);
});

describe('Error handling', () => {
  it('gracefully error on missing content', async () => {
    // @ts-expect-error Testing an invalid behavior.
    const prompt = createPrompt(function TestPrompt() {});
    const { answer } = await render(prompt, {});
    await expect(answer).rejects.toMatchInlineSnapshot(
      `
      [Error: Prompt functions must return a string.
          at ${import.meta.filename}]
    `,
    );
  });

  it('surface errors in render functions', async () => {
    const prompt = createPrompt(() => {
      throw new Error('Error in render function');
    });
    const { answer } = await render(prompt, { message: 'Question' });

    await expect(answer).rejects.toThrow('Error in render function');
  });

  it('surface errors in useEffect', async () => {
    const prompt = createPrompt(() => {
      useEffect(() => {
        throw new Error('Error in useEffect');
      }, []);

      return '';
    });

    const { answer } = await render(prompt, { message: 'Question' });

    await expect(answer).rejects.toThrow('Error in useEffect');
  });

  it('surface errors thrown in useKeypress handlers', async () => {
    const prompt = createPrompt(() => {
      useKeypress(() => {
        throw new Error('Error in keypress handler');
      });

      return 'Question';
    });

    const { answer, events } = await render(prompt, { message: 'Question' });
    events.keypress('a');

    await expect(answer).rejects.toThrow('Error in keypress handler');
  });

  it('surface errors from async useKeypress handlers', async () => {
    const prompt = createPrompt(() => {
      useKeypress(async () => {
        await Promise.resolve();
        throw new Error('Error in async keypress handler');
      });

      return 'Question';
    });

    const { answer, events } = await render(prompt, { message: 'Question' });
    events.keypress('a');

    await expect(answer).rejects.toThrow('Error in async keypress handler');
  });

  it('surface errors from async useKeypress handlers after piped stdin ends', async () => {
    const validation = Promise.withResolvers<void>();
    const prompt = createPrompt(() => {
      useKeypress(async () => {
        await validation.promise;
      });

      return 'Question';
    });

    const input = new PassThrough();
    const output = new PassThrough();
    output.resume();
    const answer = prompt({ message: 'Question' }, { input, output });

    input.end('\r');
    await setImmediate();
    validation.reject(new Error('Error in async keypress handler'));

    await expect(answer).rejects.toThrow('Error in async keypress handler');
  });

  it('drops the closed readline error of async useKeypress handlers after piped stdin ends', async () => {
    const validation = Promise.withResolvers<void>();
    const prompt = createPrompt(() => {
      useKeypress(async () => {
        await validation.promise;
      });

      return 'Question';
    });

    const input = new PassThrough();
    const output = new PassThrough();
    output.resume();
    const abortController = new AbortController();
    const answer = prompt(
      { message: 'Question' },
      { input, output, signal: abortController.signal },
    );

    input.end('\r');
    await setImmediate();
    validation.reject(
      Object.assign(new Error('readline was closed'), { code: 'ERR_USE_AFTER_CLOSE' }),
    );

    // Writing to the closed readline is what the cleanup is expected to cause:
    // the error is dropped and the prompt stays pending.
    const outcome = await Promise.race([
      answer.then(
        () => 'resolved',
        () => 'rejected',
      ),
      setImmediate().then(() => 'pending'),
    ]);
    expect(outcome).toBe('pending');

    abortController.abort();
    await expect(answer).rejects.toThrow(AbortPromptError);
  });

  it('surface errors in useEffect cleanup functions', async () => {
    const prompt = createPrompt((_config: object, done: (value: string) => void) => {
      useEffect(() => {
        done('done');

        return () => {
          throw new Error('Error in useEffect cleanup');
        };
      }, []);

      return '';
    });

    const { answer } = await render(prompt, { message: 'Question' });

    await expect(answer).rejects.toThrow('Error in useEffect cleanup');
  });

  it('prevent returning promises from useEffect hook', async () => {
    const prompt = createPrompt((_config: object, done: (value: string) => void) => {
      // @ts-expect-error: Testing an invalid behavior.
      // oxlint-disable-next-line @typescript-eslint/require-await
      useEffect(async () => {
        done('done');
      }, []);

      return '';
    });

    const { answer } = await render(prompt, { message: 'Question' });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: useEffect return value must be a cleanup function or nothing.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it('useEffect throws outside prompt', () => {
    expect(() => {
      useEffect(() => {}, []);
    }).toThrowErrorMatchingInlineSnapshot(
      `[HookError: [Inquirer] Hook functions can only be called from within a prompt]`,
    );
    expect(() => {
      useEffect(() => {}, []);
    }).toThrow(HookError);
  });

  it('useKeypress throws outside prompt', () => {
    expect(() => {
      useKeypress(() => {});
    }).toThrowErrorMatchingInlineSnapshot(
      `[HookError: [Inquirer] Hook functions can only be called from within a prompt]`,
    );
    expect(() => {
      useKeypress(() => {});
    }).toThrow(HookError);
  });
});

describe('Separator', () => {
  it('detects separator class', () => {
    const separator = new Separator();
    expect(Separator.isSeparator(separator)).toEqual(true);
  });

  it('detects separator duck type', () => {
    const separator = { type: 'separator', separator: '----' };
    expect(Separator.isSeparator(separator)).toEqual(true);
  });

  it('renders separator', () => {
    expect(stripVTControlCharacters(new Separator().separator)).toMatchInlineSnapshot(
      '"──────────────"',
    );
    expect(new Separator('===').separator).toEqual('===');
  });
});

describe('makeTheme()', () => {
  it('keeps the default for theme keys set to undefined', async () => {
    const prompt = createPrompt(
      (
        config: { message: string; theme?: PartialDeep<Theme> },
        done: (value: string) => void,
      ) => {
        const theme = makeTheme(config.theme);
        const prefix = usePrefix({ theme });

        useKeypress((event: KeypressEvent) => {
          if (isEnterKey(event)) {
            done('done');
          }
        });

        return `${prefix} ${theme.style.message(config.message, 'idle')}`;
      },
    );

    const { answer, events, getScreen } = await render(prompt, {
      message: 'Question',
      theme: { prefix: undefined, style: { message: undefined } },
    });
    expect(getScreen()).toMatchInlineSnapshot(`"? Question"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('done');
  });

  it('composes the main line from the named parts in order, skipping absent and empty ones', () => {
    const { statusLine } = defaultTheme.style;

    // The canonical order, with every part present.
    expect(
      statusLine({
        prefix: 'p',
        message: 'm',
        defaultValue: 'd',
        answer: 'a',
      }),
    ).toBe('p m d a');

    // Absent parts are skipped without leaving separators behind.
    expect(statusLine({ prefix: 'p', message: 'm' })).toBe('p m');
    expect(statusLine({ prefix: 'p', message: 'm', defaultValue: 'd' })).toBe('p m d');

    // An empty-string part is skipped like an absent one.
    expect(statusLine({ prefix: 'p', message: '', defaultValue: 'd' })).toBe('p d');

    // The answer is what the user typed: its trailing spaces stay, so the
    // cursor lands after them.
    expect(statusLine({ prefix: 'p', message: 'm', answer: 'a  ' })).toBe('p m a  ');

    // An answer with no text is still the slot the cursor sits in: the
    // separator space before it stays.
    expect(statusLine({ prefix: 'p', message: 'm', answer: '' })).toBe('p m ');
    // With nothing to show before it, there is no slot to keep open.
    expect(statusLine({ prefix: '', message: '', answer: '' })).toBe('');
  });

  it('skips a part with no visible text, even when the theme styled it', () => {
    const { statusLine } = defaultTheme.style;
    // The default `style.answer()` wraps its text in escape codes: on a TTY an
    // empty answer is a pair of codes around nothing, which vitest's own
    // non-TTY stdout flattens to `''`. `validateStream: false` keeps the codes
    // so the case is exercised here.
    const styledAnswer = (text: string) =>
      styleText('cyan', text, { validateStream: false });
    const emptyAnswer = styledAnswer('');
    expect(emptyAnswer).not.toBe('');
    expect(stripVTControlCharacters(emptyAnswer)).toBe('');

    // The empty answer leaves the cursor slot behind it, not its escape codes.
    expect(statusLine({ prefix: 'p', message: 'm', answer: emptyAnswer })).toBe('p m ');
    // Nor an empty slot between the separators, wherever else it sits.
    expect(
      statusLine({ prefix: 'p', message: 'm', defaultValue: emptyAnswer, answer: 'a' }),
    ).toBe('p m a');
    expect(
      statusLine({
        prefix: 'p',
        message: 'm',
        answer: makeTheme({ style: { answer: styledAnswer } }).style.answer(''),
      }),
    ).toBe('p m ');

    // A styled part with visible text still appears, styling intact.
    const blue = styledAnswer('blue');
    expect(statusLine({ prefix: 'p', message: 'm', answer: blue })).toBe(`p m ${blue}`);
    expect(statusLine({ prefix: 'p', message: 'm', answer: blue })).not.toBe('p m blue');

    // Plain parts are unchanged: only the visible text decides.
    expect(statusLine({ prefix: 'p', message: 'm', answer: 'a  ' })).toBe('p m a  ');
    expect(statusLine({ prefix: 'p', message: 'm', answer: ' ' })).toBe('p m  ');
  });

  it('types StatusLineParts with every part optional', () => {
    // The type surfaces exactly the named parts a prompt can pass.
    expectTypeOf<StatusLineParts>().toEqualTypeOf<{
      prefix?: string | undefined;
      message?: string | undefined;
      defaultValue?: string | undefined;
      answer?: string | undefined;
    }>();

    // The slot is part of the default theme, so makeTheme() keeps it when a
    // user theme only overrides other keys.
    expectTypeOf(defaultTheme.style.statusLine).returns.toEqualTypeOf<string>();
    expectTypeOf<
      Parameters<typeof defaultTheme.style.statusLine>[0]
    >().toEqualTypeOf<StatusLineParts>();

    const theme = makeTheme({
      style: { statusLine: () => '> line' },
    } satisfies { style?: Partial<Theme['style']> });
    expectTypeOf<
      Parameters<typeof theme.style.statusLine>[0]
    >().toEqualTypeOf<StatusLineParts>();
  });
});

describe('keybindings', () => {
  it('supports vim keybindings when vim is in the keybindings array', () => {
    expect(isUpKey({ name: 'up', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isUpKey({ name: 'k', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isUpKey({ name: 'p', ctrl: true, shift: false }, ['vim'])).toBeFalsy(); // Ctrl+P is emacs, not vim

    expect(isDownKey({ name: 'down', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isDownKey({ name: 'j', ctrl: false, shift: false }, ['vim'])).toBeTruthy();
    expect(isDownKey({ name: 'n', ctrl: true, shift: false }, ['vim'])).toBeFalsy(); // Ctrl+N is emacs, not vim
  });

  it('supports emacs keybindings when emacs is in the keybindings array', () => {
    expect(isUpKey({ name: 'up', ctrl: false, shift: false }, ['emacs'])).toBeTruthy();
    expect(isUpKey({ name: 'k', ctrl: false, shift: false }, ['emacs'])).toBeFalsy(); // k is vim, not emacs
    expect(isUpKey({ name: 'p', ctrl: true, shift: false }, ['emacs'])).toBeTruthy();

    expect(
      isDownKey({ name: 'down', ctrl: false, shift: false }, ['emacs']),
    ).toBeTruthy();
    expect(isDownKey({ name: 'j', ctrl: false, shift: false }, ['emacs'])).toBeFalsy(); // j is vim, not emacs
    expect(isDownKey({ name: 'n', ctrl: true, shift: false }, ['emacs'])).toBeTruthy();
  });

  it('supports both vim and emacs keybindings when both are in the keybindings array', () => {
    expect(
      isUpKey({ name: 'up', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isUpKey({ name: 'k', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isUpKey({ name: 'p', ctrl: true, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();

    expect(
      isDownKey({ name: 'down', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isDownKey({ name: 'j', ctrl: false, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
    expect(
      isDownKey({ name: 'n', ctrl: true, shift: false }, ['vim', 'emacs']),
    ).toBeTruthy();
  });

  it('does not support vim and emacs bindings by default', () => {
    expect(isUpKey({ name: 'up', ctrl: false, shift: false })).toBeTruthy();
    expect(isUpKey({ name: 'k', ctrl: false, shift: false })).toBeFalsy();
    expect(isUpKey({ name: 'p', ctrl: true, shift: false })).toBeFalsy();

    expect(isDownKey({ name: 'down', ctrl: false, shift: false })).toBeTruthy();
    expect(isDownKey({ name: 'j', ctrl: false, shift: false })).toBeFalsy();
    expect(isDownKey({ name: 'n', ctrl: true, shift: false })).toBeFalsy();
  });

  it('adds default keybindings to themes', () => {
    vi.stubEnv('INQUIRER_KEYBINDINGS', 'vim emacs unknown vim');

    expect(makeTheme().keybindings).toEqual(['vim', 'emacs']);
    expect(makeTheme({ keybindings: [] }).keybindings).toEqual([]);
  });
});
