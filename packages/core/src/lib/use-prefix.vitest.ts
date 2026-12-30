import { describe, expect, it, vi } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  isEnterKey,
  makeTheme,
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
  it('uses the current frames and interval when the spinner changes while loading', async () => {
    vi.useFakeTimers();
    try {
      const prompt = createPrompt<string, { message: string }>((config, done) => {
        const [compact, setCompact] = useState(false);
        const spinner = compact
          ? { frames: ['x', 'y'], interval: 40 }
          : { frames: ['a', 'b', 'c'], interval: 100 };
        const prefix = usePrefix({ status: 'loading', theme: makeTheme({ spinner }) });
        useKeypress((key) => {
          if (isEnterKey(key)) done(prefix);
          else setCompact(true);
        });
        return `${prefix} ${config.message}`;
      });

      const { answer, events, getScreen } = await render(prompt, { message: 'Loading' });
      vi.advanceTimersByTime(600);
      const before = getScreen();
      events.keypress('space');
      const switched = getScreen();
      vi.advanceTimersByTime(80);
      events.keypress('enter');
      const next = await answer;

      expect(before).toBe('c Loading');
      expect(switched).toBe('x Loading');
      expect(next).toBe('y');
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
