import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPrompt, matchKeypress, useKeypress, useState } from '@inquirer/core';
import input from '@inquirer/input';
import { render } from './index.ts';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('render()', () => {
  it('keeps keypress simulation working under TERM=dumb', async () => {
    // Node's readline disables line editing when TERM=dumb. `render()` must
    // not inherit that degraded mode, or backspace/arrow keypresses become
    // no-ops and the prompt state never updates.
    // @see https://github.com/SBoudrias/Inquirer.js/issues/2180
    vi.stubEnv('TERM', 'dumb');

    const { answer, events } = await render(input, { message: 'Question?' });
    expect(process.env['TERM']).toBe('dumb');

    events.type('12');
    events.keypress('backspace');
    events.type('3');
    events.keypress('enter');

    expect(await answer).toBe('13'); // backspace deleted the '2'
  });

  it('fires each typed keypress once', async () => {
    // events.type() must not emit a synthetic keypress on top of the ones
    // readline's input decoder fires from the written bytes — a prompt
    // handler would see every character twice.
    const presses: string[] = [];
    const prompt = createPrompt<string, { message: string }>((config, done) => {
      useKeypress((key) => {
        presses.push(key.name);
        if (matchKeypress(key, 'enter')) done('done');
      });
      return config.message;
    });

    const { answer, events } = await render(prompt, { message: 'Question?' });
    events.type('ab');
    expect(presses).toEqual(['a', 'b']);

    events.keypress('enter');
    await expect(answer).resolves.toBe('done');
  });

  it('passes the name of a synthetic key to the prompt', async () => {
    const prompt = createPrompt<string, { message: string }>((config, done) => {
      useKeypress((key) => done(key.name));
      return config.message;
    });

    const { answer, events } = await render(prompt, { message: 'Press a key' });
    events.keypress('escape');
    await expect(answer).resolves.toBe('escape');
  });

  it('passes a key named after an Object property to the prompt', async () => {
    // The harness looked the name up in a plain object table, so `constructor`
    // resolved to an inherited Object property and the write to the input
    // stream died on a non-Buffer chunk.
    const prompt = createPrompt<string, { message: string }>((config, done) => {
      useKeypress((key) => done(key.name));
      return config.message;
    });

    const { answer, events } = await render(prompt, { message: 'Press a key' });
    events.keypress('constructor');
    await expect(answer).resolves.toBe('constructor');
  });

  it("delivers special keys to the prompt's readline line", async () => {
    // keypress() sends the terminal's byte sequence, so space and tab reach
    // rl.line like a physical keystroke — the previous synthetic event
    // never did. Use a minimal prompt that forwards rl.line verbatim so the
    // test exercises the harness without depending on a prompt's tab handling.
    const prompt = createPrompt<string, { message: string }>((config, done) => {
      const [value, setValue] = useState('');
      useKeypress((key, rl) => {
        if (matchKeypress(key, 'enter')) done(value);
        else setValue(rl.line);
      });
      return `${config.message} ${value}`;
    });

    const { answer, events } = await render(prompt, { message: 'Question?' });

    events.type('ab');
    events.keypress('space');
    events.keypress('tab');
    events.type('c');

    events.keypress('enter');
    await expect(answer).resolves.toBe('ab \tc');
  });
});
