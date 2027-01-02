import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { describe, it, expect } from 'vitest';
import { ExitPromptError } from '@inquirer/core';
import type { Theme } from '@inquirer/core';
import { render } from '@inquirer/testing';
import input from './src/index.ts';

describe('input prompt', () => {
  it.each([
    {
      name: 'throws',
      validate: () => {
        throw new Error('validate failed');
      },
    },
    { name: 'rejects', validate: () => Promise.reject(new Error('validate failed')) },
  ])('rejects the prompt when validate $name', async ({ validate }) => {
    const { answer, events } = await render(input, { message: 'Name', validate });

    events.type('a');
    events.keypress('enter');

    await expect(answer).rejects.toThrow('validate failed');
  });

  it.each(['g', 'y', 'gy'])('preserves a supplied %s pattern cursor', async (flags) => {
    const pattern = new RegExp('^[0-9]+$', flags);
    pattern.lastIndex = 2;
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Number',
      pattern,
    });

    events.type('123');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('✔ Number 123');
    await expect(answer).resolves.toBe('123');
    expect(pattern.lastIndex).toBe(2);
  });

  it.each(['g', 'y', 'gy'])(
    'rechecks %s patterns after a validation failure',
    async (flags) => {
      const pattern = new RegExp('^[0-9]+$', flags);
      let validations = 0;
      const { answer, events, nextRender, getScreen } = await render(input, {
        message: 'Number',
        pattern,
        validate: () => ++validations > 1 || 'Try again',
      });

      events.type('123');
      events.keypress('enter');
      await nextRender();
      expect(getScreen()).toContain('Try again');

      // Resubmitting the same value passes both checks.
      events.keypress('enter');
      await expect(answer).resolves.toBe('123');
      expect(validations).toBe(2);
      // The failed attempt's error line is cleared on success.
      expect(getScreen()).toBe('✔ Number 123');
    },
  );

  it('handle simple use case', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.type('J');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name J"`);

    events.type('ohn');
    events.keypress('enter');

    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name John"`);
  });

  it(
    'rejects when Ctrl+D closes an empty terminal prompt',
    { timeout: 1000 },
    async () => {
      const stdin = Object.assign(new PassThrough(), { isTTY: true });
      const stdout = new PassThrough();
      const answer = input(
        { message: 'What is your name' },
        { input: stdin, output: stdout },
      );

      await setImmediate(); // Wait for the deferred first render on a TTY.
      stdin.write('\u0004');

      await expect(answer).rejects.toThrow(ExitPromptError);
      await expect(answer).rejects.toThrow('User force closed the prompt with EOF');
    },
  );

  it.each(['', 'John'])(
    'ignores Ctrl+D while a TTY answer is still validating (answer "%s")',
    async (typed) => {
      const stdin = Object.assign(new PassThrough(), { isTTY: true });
      const { promise: validation, resolve: resolveValidation } =
        Promise.withResolvers<boolean>();
      const answer = input(
        { message: 'What is your name', validate: () => validation },
        { input: stdin, output: new PassThrough() },
      );

      await setImmediate(); // Wait for the deferred first render on a TTY.
      stdin.write(typed);
      stdin.write('\r');
      // Ctrl+C interrupts a validation; Ctrl+D, even on an empty line, does not.
      stdin.write('\u0004');
      await setImmediate();

      resolveValidation(true);
      await expect(answer).resolves.toBe(typed);
    },
  );

  it('clears the whole line on Escape, restorable with Ctrl+Y', async () => {
    const { answer, events, getScreen } = await render(input, { message: 'Name' });

    events.type('John Doe');
    events.keypress('left');
    events.keypress('left');
    events.keypress('escape');
    expect(getScreen()).toMatchInlineSnapshot(`"? Name"`);

    events.keypress({ name: 'y', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`"? Name John Doe"`);

    events.keypress('enter');
    await expect(answer).resolves.toBe('John Doe');
  });

  it(
    'rejects when Escape reaches an empty terminal prompt',
    { timeout: 1000 },
    async () => {
      const stdin = Object.assign(new PassThrough(), { isTTY: true });
      const answer = input(
        { message: 'What is your name' },
        { input: stdin, output: new PassThrough() },
      );

      await setImmediate(); // Wait for the deferred first render on a TTY.
      // A lone Escape byte, which readline emits once no sequence follows it.
      stdin.write('\u001B');

      await expect(answer).rejects.toThrow(ExitPromptError);
    },
  );

  it('ignores Escape while a TTY answer is still validating', async () => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const answer = input(
      { message: 'What is your name', validate: () => validation },
      { input: stdin, output: new PassThrough() },
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('John\r');
    stdin.emit('keypress', null, { name: 'escape' });
    await setImmediate();

    resolveValidation(true);
    await expect(answer).resolves.toBe('John');
  });

  it('renders consecutive prompts on the same output stream', async () => {
    const stdout = new PassThrough();
    let screen = '';
    stdout.setEncoding('utf8').on('data', (chunk: string) => {
      screen += chunk;
    });

    for (const { message, value } of [
      { message: 'First name', value: 'Ada' },
      { message: 'Last name', value: 'Lovelace' },
    ]) {
      const stdin = new PassThrough();
      const answer = input({ message }, { input: stdin, output: stdout });
      stdin.end(`${value}\n`);
      await expect(answer).resolves.toBe(value);
      expect(screen).toContain(message);
      expect(stdout.listenerCount('drain')).toBe(0);
    }
  });

  it('accepts a piped answer when its validation completes after EOF', async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const answer = input(
      {
        message: 'What is your name',
        validate: async () => {
          await setImmediate();
          return true;
        },
      },
      { input: stdin, output: stdout },
    );

    stdin.end('John\n');

    await expect(answer).resolves.toBe('John');
  });

  it.each([
    { message: 'ABCDEF', columns: 9, expected: '? ABCDEF\n' },
    { message: '界界界', columns: 9, expected: '? 界界界\n' },
    { message: '界界界', columns: 5, expected: '? 界\n界界\n' },
    { message: '界界界界界界', columns: 7, expected: '? 界界\n界界界\n界' },
  ])(
    'wraps "$message" in $columns terminal columns',
    async ({ message, columns, expected }) => {
      const stdin = new PassThrough();
      const stdout = Object.assign(new PassThrough(), { columns });
      let screen = '';
      stdout.setEncoding('utf8').on('data', (chunk: string) => {
        screen += chunk;
      });

      const answer = input({ message }, { input: stdin, output: stdout });
      const initial = stripVTControlCharacters(screen);

      stdin.write('\r');
      await expect(answer).resolves.toEqual('');
      expect(initial).toBe(expected);
    },
  );

  // The cursor must return to the input row after each re-render. These cases
  // pin the row arithmetic through the raw escape sequences the prompt writes:
  // a wide character grows the prompt line across a terminal-edge wrap, and
  // every re-render moves the cursor back up by the rows below the input row.
  // The counts are whole-session totals (each typed character re-renders and
  // emits its own cursorUp), so they also pin the arithmetic's stability
  // across re-renders — on the old length-based row count they come out one
  // short (or wrong) for wide characters.
  it.each([
    {
      message: '界界界',
      columns: 5,
      typed: '界',
      validate: undefined as ((v: string) => string | boolean) | undefined,
      cursorUps: 2,
    },
    {
      message: '界界界',
      columns: 5,
      typed: '界',
      validate: (v: string) => v.length > 1 || 'err below',
      cursorUps: 2,
    },
    {
      message: 'ABCDE',
      columns: 7,
      typed: 'F a界b',
      validate: undefined as ((v: string) => string | boolean) | undefined,
      cursorUps: 5,
    },
  ])(
    'places the cursor back on the input row for "$message" in $columns columns',
    async ({ message, columns, typed, validate, cursorUps }) => {
      const controller = new AbortController();
      const stdin = new PassThrough();
      const stdout = Object.assign(new PassThrough(), { columns });
      let raw = '';
      stdout.setEncoding('utf8').on('data', (chunk: string) => {
        raw += chunk;
      });

      const answer = input(validate ? { message, validate } : { message }, {
        input: stdin,
        output: stdout,
        signal: controller.signal,
      });

      await setImmediate(); // Wait for the deferred first render on a TTY.
      // One write is one paste chunk, which the prompt paints once: type
      // character by character to get a render per keystroke.
      for (const char of typed) stdin.write(char);
      await setImmediate();

      // Every re-render emits exactly `cursorUps` total row-moves; a wrong
      // row count moves the cursor one row too few (or too many) somewhere.
      // The regex matches the raw CSI escape sequences on purpose.
      /* oxlint-disable-next-line eslint/no-control-regex */
      const ups = raw.match(/\u001B\[\d+A/g) ?? [];
      expect(ups).toHaveLength(cursorUps);

      controller.abort();
      await answer.catch(() => {});
    },
  );

  it('handle transformer', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      transformer: (value: string, { isFinal }: { isFinal: boolean }) =>
        isFinal ? 'Transformed' : `t+${value}`,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name t+"`);

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name t+John"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Transformed"`);
  });

  it('handle synchronous validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Answer 2 ===',
      validate: (value: string) => value === '2',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 ==="`);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 1"`);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Answer 2 === 1
      > A valid value must be provided"
    `);

    events.keypress('backspace');
    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('2');
  });

  it('can clear value when validation fail', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Answer 2 ===',
      validate: (value: string) => value === '2',
      theme: {
        validationFailureMode: 'clear',
      },
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 ==="`);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 1"`);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Answer 2 ===
      > A valid value must be provided"
    `);

    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('2');
  });

  it('handle asynchronous validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Answer 2 ===',
      validate: (value: string) =>
        new Promise<string | boolean>((resolve) => {
          if (value === '2') {
            resolve(true);
          } else {
            resolve('Answer must be 2');
          }
        }),
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 ==="`);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 1"`);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Answer 2 === 1
      > Answer must be 2"
    `);

    events.keypress('backspace');
    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('2');
  });

  it('ignores keys typed while asynchronous validation is pending', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<string>();
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Answer 2 ===',
      validate: (value: string) => value === '2' || validation,
    });

    events.type('1');
    events.keypress('enter');
    await nextRender();

    events.type('x');
    resolveValidation('Answer must be 2');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Answer 2 === 1
      > Answer must be 2"
    `);

    events.keypress('backspace');
    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('2');
  });

  it('ignores keys typed while asynchronous validation is pending when clearing the value', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<string>();
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Answer 2 ===',
      validate: (value: string) => value === '2' || validation,
      theme: {
        validationFailureMode: 'clear',
      },
    });

    events.type('1');
    events.keypress('enter');
    await nextRender();

    events.type('x');
    resolveValidation('Answer must be 2');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Answer 2 ===
      > Answer must be 2"
    `);

    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('2');
  });

  it('handle default option', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name (Mike)"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mike');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mike"`);
  });

  it('accepts explicit undefined as default', async () => {
    const defaultValue: string | undefined = undefined;
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: defaultValue,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.type('Mike');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mike');
  });

  it('handle numeric default option', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What port do you want to use?',
      // @ts-expect-error - testing runtime behavior with numeric default
      default: 3042,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What port do you want to use? (3042)"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('3042');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What port do you want to use? 3042"`);
  });

  it('handle overwriting the default option', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name (Mike)"`);

    events.type('John');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name John"`);
  });

  it('handle removing the default option', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name (Mike)"`);

    events.keypress('backspace');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name"`);
  });

  it('handle editing the default option when prefill is omitted (backwards compatible)', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name (Mike)"`);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    events.type('y');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mikey');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mikey"`);
  });

  it('clears the error when tab fills in the answer', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
      validate: (value) => value !== 'Mike' || 'Name already taken',
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Name already taken');

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    events.type('y');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mikey');
  });

  it('clears the error when backspace removes the default', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
      validate: (value) => value !== 'Mike' || 'Name already taken',
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Name already taken');

    events.keypress('backspace');
    expect(getScreen()).toBe('? What is your name');

    events.type('Mikey');
    events.keypress('enter');
    await expect(answer).resolves.toBe('Mikey');
  });

  it('keeps the validation error when backspace has no default to remove', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'What is your name',
      required: true,
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('A value must be provided');

    events.keypress('backspace');
    expect(getScreen()).toContain('A value must be provided');

    events.type('Mike');
    events.keypress('enter');
    await expect(answer).resolves.toBe('Mike');
  });

  it("handle editing the default option when prefill is set to 'tab'", async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
      prefill: 'tab',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name (Mike)"`);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    events.type('y');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mikey');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mikey"`);
  });

  it("handle default option as initial value when prefill is set to 'editable'", async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
      prefill: 'editable',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    events.keypress('tab'); // Does nothing when value is already present
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mikey"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mikey');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mikey"`);
  });

  it('keeps the cursor in place when tab is ignored mid-answer', async () => {
    const { answer, events } = await render(input, { message: 'What is your name' });

    events.type('Mke');
    events.keypress('left');
    events.keypress('left');
    events.keypress('tab');
    events.type('i');
    events.keypress('enter');

    await expect(answer).resolves.toBe('Mike');
  });

  it('ignores tab when the input already has a value', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Default',
    });

    events.type('Mik');
    events.keypress('tab');
    expect(getScreen()).toBe('? What is your name Mik');

    // Backspace deletes the last typed character, not a hidden tab.
    events.keypress('backspace');
    expect(getScreen()).toBe('? What is your name Mi');

    events.type('ke');
    events.keypress('tab');
    events.type('y');
    expect(getScreen()).toBe('? What is your name Mikey');

    events.keypress('enter');
    await expect(answer).resolves.toBe('Mikey');
  });

  it('keeps the validation error when tab has nothing to fill', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'What is your name',
      required: true,
      validate: (value) => value !== 'bad' || 'Name already taken',
    });

    // Empty with no default: tab does nothing and keeps the error.
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('A value must be provided');
    events.keypress('tab');
    expect(getScreen()).toContain('A value must be provided');

    // Non-empty rejected value: tab does nothing and keeps the error.
    events.type('bad');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Name already taken');
    events.keypress('tab');
    expect(getScreen()).toContain('? What is your name bad');
    expect(getScreen()).toContain('Name already taken');

    events.type('ger');
    events.keypress('enter');
    await expect(answer).resolves.toBe('badger');
  });

  it('submits an empty answer when the editable default is erased', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      default: 'Mike',
      prefill: 'editable',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    for (let i = 0; i < 'Mike'.length; i++) events.keypress('backspace');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name"`);
  });

  it('requires a new value when the editable default is erased', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Folder path',
      default: '.',
      prefill: 'editable',
      required: true,
    });

    events.keypress('backspace');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Folder path
      > A value must be provided"
    `);

    events.type('src');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('src');
  });

  it("show normal behaviour when prefill is 'editable' and no default value is provided", async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      prefill: 'editable',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.keypress('tab'); // Does nothing when prefill = 'editable' or no default value
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.type('Mikey');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mikey');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mikey"`);
  });

  it("show normal behaviour when prefill is 'tab' and no default value is provided", async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
      prefill: 'tab',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.keypress('tab'); // Does nothing when prefill = 'editable' or no default value
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.type('Mikey');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mikey');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mikey"`);
  });

  it('shows validation message if user did not provide any value', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: `What's your favorite food?`,
      required: true,
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? What's your favorite food?
      > A value must be provided"
    `);

    events.type('Quinoa');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Quinoa');
  });

  it('handle editing the answer (properly tracks cursor position)', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name"`);

    events.type('Mkey');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mkey"`);

    events.keypress('backspace');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mke"`);

    events.keypress('left');
    events.keypress('left');
    events.type('i');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your name Mike"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('Mike');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your name Mike"`);
  });

  it('moves the cursor past trailing spaces typed in the answer', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'What is your name',
    });
    // The cursor's 1-based column, read from the last cursor-move sequence
    // (CSI <n> G) of the raw render.
    const cursorColumn = () =>
      getScreen({ raw: true })
        .split('\u001B[')
        .findLast((part) => /^\d+G/.test(part))
        ?.match(/^(\d+)G/)?.[1];

    events.type('John');
    expect(cursorColumn()).toBe(String('? What is your name John'.length + 1));

    events.type('  ');
    expect(cursorColumn()).toBe(String('? What is your name John  '.length + 1));

    events.type('Doe');
    expect(cursorColumn()).toBe(String('? What is your name John  Doe'.length + 1));

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John  Doe');
  });

  it('keeps the cursor in the slot after the message while the answer is empty', async () => {
    // Regression test: the status line drops a part with no visible text — the
    // empty answer — and with it the separator space the cursor sits in. The
    // screen trims trailing whitespace, so pin the raw frame's cursor column:
    // one past the message, not right after it.
    const { answer, events, getScreen } = await render(input, { message: 'Q' });

    expect(getScreen({ raw: true })).toBe('? Q\u001b[5G');

    // The first keystroke fills the slot instead of moving the gap: the cursor
    // advances by the one character typed.
    events.type('a');
    const typedRaw = getScreen({ raw: true });
    expect(stripVTControlCharacters(typedRaw).trim()).toBe('? Q a');
    expect(typedRaw.endsWith('\u001b[6G')).toBe(true);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('a');
  });

  it('keeps the cursor slot after a shown default', async () => {
    const { answer, events, getScreen } = await render(input, {
      message: 'Q',
      default: 'abc',
    });

    expect(getScreen({ raw: true })).toBe('? Q (abc)\u001b[11G');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('abc');
  });

  it('does not add the slot to a line that already ends in a space', async () => {
    // A custom status line can render its own separator after the message;
    // the prompt must not double it (which would put the cursor one column
    // past the slot until the first keystroke caught it up).
    const { answer, events, getScreen } = await render(input, {
      message: 'Name',
      theme: {
        style: {
          statusLine: ({
            message,
            answer,
          }: Parameters<Theme['style']['statusLine']>[0]) =>
            `${message}: ${answer ?? ''}`,
        },
      },
    });

    expect(getScreen({ raw: true })).toBe('Name:\u001b[7G');

    events.type('a');
    expect(getScreen({ raw: true })).toBe('\u001b[2K\u001b[GName: a\u001b[8G');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('a');
  });

  it('adds no slot to a line with no parts at all', async () => {
    // With no prefix and no message the status line is empty; a lone slot
    // space there put the cursor one column in and painted typed text on top
    // of it. The screen manager writes nothing but a cursor move, so drive the
    // prompt through plain streams: `render()` waits for a visible chunk.
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    let raw = '';
    stdout.setEncoding('utf8').on('data', (chunk: string) => {
      raw += chunk;
    });

    const answer = input(
      { message: '', theme: { prefix: '' } },
      {
        input: stdin,
        output: stdout,
      },
    );
    await setImmediate();
    expect(raw).toBe('\n\u001b[1G');

    raw = '';
    stdin.write('a');
    await setImmediate();
    expect(raw).toBe('\u001b[2K\u001b[1A\u001b[2K\u001b[Ga\u001b[2G');

    stdin.write('\r');
    await expect(answer).resolves.toEqual('a');
  });

  it('drops the cursor slot once an empty answer is settled', async () => {
    // On a color terminal `theme.style.answer('')` is a pair of SGR codes
    // around nothing, which the status line leaves out (#2652). The slot only
    // exists while the prompt takes input, so settling an empty answer must
    // not bring the space (or the empty codes) back.
    const { answer, events, getFullOutput } = await render(input, {
      message: 'Q',
      theme: { style: { answer: (text: string) => `\u001b[36m${text}\u001b[39m` } },
    });

    events.keypress('enter');
    await expect(answer).resolves.toEqual('');
    const full = await getFullOutput({ raw: true });
    expect(full.endsWith('✔ Q\u001b[4G\n\u001b[G\u001b[?25h')).toBe(true);
    expect(full).not.toContain('\u001b[36m');
  });

  it('is theme-able', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Answer must be: 2',
      validate: (value?: string) => value === '2',
      theme: {
        prefix: 'Q:',
        style: {
          message: (text: string) => `${text} ===`,
          error: (text: string) => `!! ${text} !!`,
          answer: (text: string) => `_${text}_`,
        },
      },
    });

    expect(getScreen()).toMatchInlineSnapshot(`"Q: Answer must be: 2 ==="`);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`"Q: Answer must be: 2 === 1"`);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "Q: Answer must be: 2 === 1
      !! A valid value must be provided !!"
    `);

    events.keypress('backspace');
    events.type('2');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('2');

    expect(getScreen()).toMatchInlineSnapshot(`"Q: Answer must be: 2 === _2_"`);
  });

  it('supports pattern validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Enter a number',
      pattern: /^[0-9]*\.?[0-9]*$/,
    });

    events.type('123a');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter a number 123a
      > The value does not match the expected pattern"
    `);

    events.keypress('backspace');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('123');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Enter a number 123"`);
  });

  it('supports pattern validation with custom error message', async () => {
    const { answer, events, getScreen, nextRender } = await render(input, {
      message: 'Enter a number',
      pattern: /^[0-9]*\.?[0-9]*$/,
      patternError: 'Only numbers and a decimal point are allowed',
    });

    events.type('123a');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
    "? Enter a number 123a
    > Only numbers and a decimal point are allowed"
  `);

    events.keypress('backspace');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('123');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Enter a number 123"`);
  });

  // The displayed answer and readline's line must stay in sync: after any
  // handler rewrites the shown value, the next keystroke edits what is shown
  // — typing appends, Backspace removes one character.
  describe('the shown answer stays editable after the prompt rewrites it', () => {
    type Step = 'enter' | 'backspace' | 'tab' | { type: string };

    const cases: Array<{
      after: string;
      steps: Step[];
      shown: string;
      probe: string;
      typed: string;
      edited: string;
      settle: Step[];
      answer: string;
      validate?: (value: string) => string | boolean;
      default?: string;
    }> = [
      {
        after: 'a rejected answer',
        steps: [{ type: 'o' }, 'enter'],
        shown: 'o',
        probe: 'k',
        typed: 'ok',
        edited: 'o',
        settle: [{ type: 'k' }, 'enter'],
        answer: 'ok',
        validate: (value: string) => value === 'ok' || 'Try again',
      },
      {
        after: 'the tab-completed default',
        steps: ['tab'],
        shown: 'Mike',
        probe: 'y',
        typed: 'Mikey',
        edited: 'Mike',
        settle: ['enter'],
        answer: 'Mike',
        default: 'Mike',
      },
    ];

    it.each(cases)('after $after', async (row) => {
      const { answer, events, getScreen, nextRender } = await render(input, {
        message: 'What is your name',
        ...(row.validate === undefined ? {} : { validate: row.validate }),
        ...(row.default === undefined ? {} : { default: row.default }),
      });

      const send = async (steps: Step[]) => {
        for (const step of steps) {
          if (typeof step === 'string') events.keypress(step);
          else events.type(step.type);
          await nextRender();
        }
      };
      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      await send(row.steps);
      expect(promptLine()).toBe(`? What is your name ${row.shown}`);

      // Typing appends to the shown value...
      await send([{ type: row.probe }]);
      expect(promptLine()).toBe(`? What is your name ${row.typed}`);

      // ...and Backspace removes exactly one character.
      await send(['backspace']);
      expect(promptLine()).toBe(`? What is your name ${row.edited}`);

      await send(row.settle);
      await expect(answer).resolves.toEqual(row.answer);
    });
  });

  describe('theme.style.statusLine', () => {
    it('joins the parts with a custom separator', async () => {
      const { answer, events, getScreen } = await render(input, {
        message: 'What is your name',
        default: 'John',
        theme: {
          style: {
            statusLine: ({
              prefix,
              message,
              defaultValue,
              answer,
            }: Parameters<Theme['style']['statusLine']>[0]) =>
              [prefix, message, defaultValue, answer]
                .filter((part) => part !== undefined)
                .join('='),
          },
        },
      });

      expect(getScreen()).toBe('?=What is your name=(John)=');

      events.type('D');
      expect(getScreen()).toBe('?=What is your name=D');

      events.type('oe');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('Doe');
      expect(getScreen()).toBe('✔=What is your name=Doe');
    });

    it('reorders and drops parts', async () => {
      const { answer, events, getScreen } = await render(input, {
        message: 'What is your name',
        default: 'John',
        theme: {
          style: {
            statusLine: ({
              message,
              answer,
              prefix,
            }: Parameters<Theme['style']['statusLine']>[0]) =>
              `${answer ?? ''} / ${message} [${prefix ?? ''}]`,
          },
        },
      });

      expect(getScreen()).toBe('/ What is your name [?]');

      events.type('Doe');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('Doe');
      expect(getScreen()).toBe('Doe / What is your name [✔]');
    });
  });
});
