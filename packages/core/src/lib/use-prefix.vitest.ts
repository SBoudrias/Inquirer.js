import { describe, expect, it, vi } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  isEnterKey,
  makeTheme,
  useEffect,
  useKeypress,
  usePrefix,
  useState,
} from '../index.ts';
import type { Status } from '../index.ts';

const theme = makeTheme({ prefix: { idle: '>', done: '✔' } });

async function renderedPrefix(status: Status): Promise<string> {
  const prompt = createPrompt<string, { message: string }>((config, done) => {
    const prefix = usePrefix({ status, theme });
    useKeypress((key) => {
      if (isEnterKey(key)) done(prefix);
    });
    return `${prefix} ${config.message}`;
  });

  const { answer, events } = await render(prompt, { message: 'Question' });
  events.keypress('enter');
  return await answer;
}

describe('usePrefix()', () => {
  it('renders a frame of the new list when the frames shrink while spinning', async () => {
    vi.useFakeTimers();
    try {
      const prompt = createPrompt<string, { message: string }>((config, done) => {
        const [compact, setCompact] = useState(false);
        const spinner = compact
          ? { frames: ['x', 'y'], interval: 100 }
          : { frames: ['a', 'b', 'c'], interval: 100 };
        const prefix = usePrefix({ status: 'loading', theme: makeTheme({ spinner }) });
        useKeypress((key) => {
          if (isEnterKey(key)) done(prefix);
          else setCompact(true);
        });
        return `${prefix} ${config.message}`;
      });

      const { answer, events, getScreen } = await render(prompt, { message: 'Loading' });

      // The 300ms delay, then into the third frame: an index past the end of a
      // two-frame list.
      vi.advanceTimersByTime(600);
      expect(getScreen()).toBe('c Loading');

      events.keypress('space');
      expect(getScreen()).toBe('x Loading');
      vi.advanceTimersByTime(100);
      expect(getScreen()).toBe('y Loading');
      vi.advanceTimersByTime(100);
      expect(getScreen()).toBe('x Loading');

      events.keypress('enter');
      await answer;
    } finally {
      vi.useRealTimers();
    }
  });

  it('cycles at the new interval from the next tick when it changes while spinning', async () => {
    vi.useFakeTimers();
    try {
      const prompt = createPrompt<string, { message: string }>((config, done) => {
        const [fast, setFast] = useState(false);
        const spinner = { frames: ['a', 'b', 'c'], interval: fast ? 40 : 100 };
        const prefix = usePrefix({ status: 'loading', theme: makeTheme({ spinner }) });
        useKeypress((key) => {
          if (isEnterKey(key)) done(prefix);
          else setFast(true);
        });
        return `${prefix} ${config.message}`;
      });

      const { answer, events, getScreen } = await render(prompt, { message: 'Loading' });
      vi.advanceTimersByTime(600);
      expect(getScreen()).toBe('c Loading');

      // The tick already scheduled keeps the old 100ms interval; the ones after
      // it run at the new 40ms.
      events.keypress('space');
      vi.advanceTimersByTime(100);
      const first = getScreen();
      vi.advanceTimersByTime(40);
      const second = getScreen();
      expect(first).toBe('a Loading');
      expect(second).toBe('b Loading');

      events.keypress('enter');
      await answer;
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides the spinner and clears its timer when loading ends, then starts over', async () => {
    vi.useFakeTimers();
    try {
      const spinnerTheme = makeTheme({
        prefix: { idle: '>' },
        spinner: { frames: ['a', 'b', 'c'], interval: 100 },
      });
      const prompt = createPrompt<string, { message: string }>((config, done) => {
        const [status, setStatus] = useState<Status>('loading');
        const prefix = usePrefix({ status, theme: spinnerTheme });
        useKeypress((key) => {
          if (isEnterKey(key)) done(prefix);
          else setStatus(status === 'loading' ? 'idle' : 'loading');
        });
        return `${prefix} ${config.message}`;
      });

      const { answer, events, getScreen } = await render(prompt, { message: 'Question' });
      vi.advanceTimersByTime(400);
      expect(getScreen()).toBe('a Question');

      events.keypress('space');
      expect(getScreen()).toBe('> Question');
      expect(vi.getTimerCount()).toBe(0);

      events.keypress('space');
      expect(getScreen()).toBe('> Question');
      vi.advanceTimersByTime(299);
      expect(getScreen()).toBe('> Question');
      vi.advanceTimersByTime(1);
      expect(getScreen()).toBe('a Question');

      events.keypress('enter');
      await expect(answer).resolves.toBe('a');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not re-render on every tick for a one-frame spinner', async () => {
    vi.useFakeTimers();
    try {
      let renders = 0;
      const prompt = createPrompt<string, { message: string }>((config, done) => {
        renders += 1;
        const prefix = usePrefix({
          status: 'loading',
          theme: makeTheme({ spinner: { frames: ['*'], interval: 20 } }),
        });
        useKeypress((key) => {
          if (isEnterKey(key)) done(prefix);
        });
        return `${prefix} ${config.message}`;
      });

      const { answer, events, getScreen } = await render(prompt, { message: 'Loading' });
      vi.advanceTimersByTime(300);
      expect(getScreen()).toBe('* Loading');

      const shown = renders;
      vi.advanceTimersByTime(400);
      expect(renders).toBe(shown);

      events.keypress('enter');
      await answer;
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops its clock when a tick settles the prompt', async () => {
    vi.useFakeTimers();
    try {
      const prompt = createPrompt<string, { message: string }>((config, done) => {
        const prefix = usePrefix({
          status: 'loading',
          theme: makeTheme({ spinner: { frames: ['a', 'b'], interval: 40 } }),
        });
        useEffect(() => {
          if (prefix === 'a') done(prefix);
        }, [prefix]);
        return `${prefix} ${config.message}`;
      });

      const { answer } = await render(prompt, { message: 'Loading' });
      vi.advanceTimersByTime(300);
      await expect(answer).resolves.toBe('a');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the prefix of the status', async () => {
    await expect(renderedPrefix('idle')).resolves.toBe('>');
    await expect(renderedPrefix('done')).resolves.toBe('✔');
  });

  it('falls back to the idle prefix for a status named after an Object property', async () => {
    // `Status` is an open string type on the public API, so a caller can pass
    // `toString` or `__proto__`; those must not resolve an inherited
    // Object.prototype member as the prefix.
    for (const status of ['toString', '__proto__', 'constructor', 'valueOf']) {
      await expect(renderedPrefix(status)).resolves.toBe('>');
    }
  });
});
