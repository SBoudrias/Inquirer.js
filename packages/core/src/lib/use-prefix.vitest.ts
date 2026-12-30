import { describe, expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  makeTheme,
  matchKeypress,
  useKeypress,
  usePrefix,
} from '../index.ts';
import type { Status } from '../index.ts';

const theme = makeTheme({ prefix: { idle: '>', done: '✔' } });

async function renderedPrefix(status: Status): Promise<string> {
  const prompt = createPrompt<string, { message: string }>((config, done) => {
    const prefix = usePrefix({ status, theme });
    useKeypress((key) => {
      if (matchKeypress(key, 'enter')) done(prefix);
    });
    return `${prefix} ${config.message}`;
  });

  const { answer, events } = await render(prompt, { message: 'Question' });
  events.keypress('enter');
  return await answer;
}

describe('usePrefix()', () => {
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
