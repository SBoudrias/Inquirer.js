import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AbortPromptError, ExitPromptError } from '@inquirer/core';
import { render } from '@inquirer/testing';
import { editAsync } from '@inquirer/external-editor';
import editor from './src/index.ts';

vi.mock('@inquirer/external-editor');

let resolveEdit: (value: string) => void;
let rejectEdit: (error: Error) => void;

beforeEach(() => {
  vi.mocked(editAsync).mockImplementation(
    (_text, _options) =>
      new Promise<string>((resolve, reject) => {
        resolveEdit = resolve;
        rejectEdit = reject;
      }),
  );
});

afterEach(() => {
  vi.mocked(editAsync).mockClear();
});

// Captures unhandled promise rejections for the current test, so a test can
// assert that none happened. Without this, an unhandled rejection would
// surface in whatever test runs next (or crash the worker outright), far
// from the code that caused it.
function withUnhandledRejections() {
  const reasons: unknown[] = [];
  const onUnhandled = (reason: unknown) => {
    reasons.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);
  return () => {
    process.removeListener('unhandledRejection', onUnhandled);
    return reasons;
  };
}

async function editorAction(error: undefined | Error, value?: string) {
  if (error) {
    rejectEdit(error);
  } else {
    resolveEdit(value ?? '');
  }
  // Two yields: first lets the .then()/.catch() fire (up to the first await
  // inside), second lets synchronous validate results continue.
  await Promise.resolve();
  await Promise.resolve();
}

describe('editor prompt', () => {
  it('open editor after pressing enter', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
    });

    expect(getScreen()).toMatchInlineSnapshot(
      `
      "? Add a description
      ⏎ launch your editor"
    `,
    );
    expect(editAsync).not.toHaveBeenCalled();

    events.keypress('enter');
    expect(editAsync).toHaveBeenLastCalledWith('', { postfix: '.txt' });

    await editorAction(undefined, 'value from editor');

    await expect(answer).resolves.toEqual('value from editor');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('opens one editor when enter is pressed twice', async () => {
    const { answer, events } = await render(editor, {
      message: 'Add a description',
      validate: (value) => value !== 'first',
    });

    // Both keys can arrive in one chunk, before pausing the readline has an effect.
    events.keypress('enter');
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(1);

    // Once it is closed, enter opens the editor again.
    await editorAction(undefined, 'first');
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);

    await editorAction(undefined, 'second');
    await expect(answer).resolves.toEqual('second');
  });

  it('accepts explicit undefined as default', async () => {
    const defaultValue: string | undefined = undefined;
    const { answer, events } = await render(editor, {
      message: 'Add a description',
      default: defaultValue,
    });

    events.keypress('enter');
    expect(editAsync).toHaveBeenLastCalledWith('', { postfix: '.txt' });

    await editorAction(undefined, 'value from editor');

    await expect(answer).resolves.toEqual('value from editor');
  });

  it('open editor immediately', async () => {
    const { answer, getScreen } = await render(editor, {
      message: 'Add a description',
      waitForUserInput: false,
    });
    expect(editAsync).toHaveBeenLastCalledWith('', { postfix: '.txt' });

    await editorAction(undefined, 'value from editor');

    await expect(answer).resolves.toEqual('value from editor');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('allow setting a default value & postfix', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      default: 'default description',
      postfix: '.md',
    });

    expect(editAsync).not.toHaveBeenCalled();

    events.keypress('enter');
    expect(editAsync).toHaveBeenLastCalledWith('default description', {
      postfix: '.md',
    });

    await editorAction(undefined, 'value from editor');

    await expect(answer).resolves.toEqual('value from editor');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('allow setting temp file options', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      file: {
        postfix: '.md',
        dir: '/tmp',
      },
    });

    expect(editAsync).not.toHaveBeenCalled();

    events.keypress('enter');
    expect(editAsync).toHaveBeenLastCalledWith('', {
      postfix: '.md',
      dir: '/tmp',
    });

    await editorAction(undefined, 'value from editor');

    await expect(answer).resolves.toEqual('value from editor');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('handles validation', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      validate: (value: string) => {
        switch (value) {
          case '1': {
            return true;
          }
          case '2': {
            return '"2" is not an allowed value';
          }
          default: {
            return false;
          }
        }
      },
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');

    // Test default error message
    const editPromise = editorAction(undefined, '3');
    events.type('foo'); // Ignored events while validation runs
    await editPromise;
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      > A valid value must be provided
      ⏎ launch your editor"
    `);

    expect(editAsync).toHaveBeenCalledOnce();
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);
    // Previous answer is passed in the second time for editing
    expect(editAsync).toHaveBeenLastCalledWith('3', { postfix: '.txt' });

    // Test user defined error message
    await editorAction(undefined, '2');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      > "2" is not an allowed value
      ⏎ launch your editor"
    `);

    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(3);

    await editorAction(undefined, '1');
    await expect(answer).resolves.toEqual('1');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('clear value on failed validation', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      validate: (value: string) => {
        switch (value) {
          case '1': {
            return true;
          }
          case '2': {
            return '"2" is not an allowed value';
          }
          default: {
            return false;
          }
        }
      },
      theme: {
        validationFailureMode: 'clear',
      },
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');

    expect(editAsync).toHaveBeenCalledOnce();
    expect(editAsync).toHaveBeenLastCalledWith('', { postfix: '.txt' });
    await editorAction(undefined, 'foo bar');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      > A valid value must be provided
      ⏎ launch your editor"
    `);

    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);
    // Because we clear, the second call goes back to an empty string
    expect(editAsync).toHaveBeenLastCalledWith('', { postfix: '.txt' });

    await editorAction(undefined, '1');
    await expect(answer).resolves.toEqual('1');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('goes back to default value on failed validation', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      default: 'default value',
      validate: (value: string) => {
        switch (value) {
          case '1': {
            return true;
          }
          case '2': {
            return '"2" is not an allowed value';
          }
          default: {
            return false;
          }
        }
      },
      theme: {
        validationFailureMode: 'clear',
      },
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');

    expect(editAsync).toHaveBeenCalledOnce();
    expect(editAsync).toHaveBeenLastCalledWith('default value', { postfix: '.txt' });
    await editorAction(undefined, 'foo bar');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      > A valid value must be provided
      ⏎ launch your editor"
    `);

    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);
    // Because we clear, the second call goes back to the default value
    expect(editAsync).toHaveBeenLastCalledWith('default value', { postfix: '.txt' });

    await editorAction(undefined, '1');
    await expect(answer).resolves.toEqual('1');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('ignores keypresses while validation is running', async () => {
    let resolveValidation: () => void;
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      validate: () =>
        new Promise<boolean>((resolve) => {
          resolveValidation = () => resolve(true);
        }),
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledOnce();

    await editorAction(undefined, 'value from editor');

    // The prompt is now in the loading state, waiting on validate()
    expect(getScreen()).toMatchInlineSnapshot(`"? Add a description"`);

    // Neither enter nor typed input should launch the editor again
    events.type('foo');
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledOnce();

    resolveValidation!();

    await expect(answer).resolves.toEqual('value from editor');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('surfaces external-editor errors', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');

    await editorAction(new Error('$EDITOR failed!'), '');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      > Error: $EDITOR failed!
      ⏎ launch your editor"
    `);

    expect(editAsync).toHaveBeenCalledOnce();
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);

    // Test user defined error message
    await editorAction(undefined, 'new value');

    await expect(answer).resolves.toEqual('new value');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('displays a custom help legend', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      theme: {
        style: {
          keysHelpTip: () => 'hit enter to edit',
        },
      },
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      hit enter to edit"
    `);

    expect(editAsync).not.toHaveBeenCalled();

    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledOnce();

    await editorAction(undefined, 'test value with waiting message');

    await expect(answer).resolves.toEqual('test value with waiting message');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('displays custom validationError', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      validate: (value: string) => value === 'ok',
      theme: {
        style: {
          validationError: 'Nope',
        },
      },
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');

    const editPromise = editorAction(undefined, 'not ok');
    events.type('foo'); // Ignored events while validation runs
    await editPromise;
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Add a description
      > Nope
      ⏎ launch your editor"
    `);

    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);

    await editorAction(undefined, 'ok');
    await expect(answer).resolves.toEqual('ok');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Add a description"`);
  });

  it('ignores Ctrl+D while the edited answer is validating', async () => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const stdout = new PassThrough();
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const answer = editor(
      { message: 'Add a description', validate: () => validation },
      { input: stdin, output: stdout },
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('\r'); // Launch the editor.
    await setImmediate();
    resolveEdit('value from editor');
    await setImmediate(); // The prompt is now in the 'Validating...' phase.

    stdin.write('\u0004');
    await setImmediate();

    resolveValidation(true);
    await expect(answer).resolves.toBe('value from editor');
  });

  it('keeps the process alive when a validate throw races an abort', async () => {
    // An abort while the edited answer validates settles the prompt and closes
    // the readline. If the pending validate() then throws, nothing may resume
    // the closed readline: an ERR_USE_AFTER_CLOSE out of the fire-and-forget
    // startEditor() would crash the process after the caller handled the abort.
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const controller = new AbortController();
    let rejectValidate!: (error: Error) => void;
    const unhandled = withUnhandledRejections();
    const answer = editor(
      {
        message: 'Add a description',
        validate: () =>
          new Promise<boolean>((_resolve, reject) => {
            rejectValidate = reject;
          }),
      },
      { input: stdin, output: new PassThrough(), signal: controller.signal },
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('\r'); // Launch the editor.
    await setImmediate();
    resolveEdit('value from editor');
    await setImmediate(); // The prompt is now in the 'Validating...' phase.

    const onAbort = expect(answer).rejects.toThrow(AbortPromptError);
    controller.abort();
    await onAbort;

    rejectValidate(new Error('Validator crashed'));
    await setImmediate();
    await setImmediate();
    expect(unhandled()).toEqual([]);
  });

  it.each([
    ['exits', () => resolveEdit('value from editor')],
    ['fails', () => rejectEdit(new Error('Editor crashed'))],
  ])(
    'keeps the process alive when aborted while the editor is open (editor %s)',
    async (_, finish) => {
      // An abort closes the readline while it is paused for the editor. When
      // the editor then returns, resuming the closed readline would throw an
      // unhandled ERR_USE_AFTER_CLOSE out of the fire-and-forget startEditor().
      const stdin = Object.assign(new PassThrough(), { isTTY: true });
      const controller = new AbortController();
      const unhandled = withUnhandledRejections();
      const validate = vi.fn(() => true);
      const answer = editor(
        { message: 'Add a description', validate },
        { input: stdin, output: new PassThrough(), signal: controller.signal },
      );

      await setImmediate(); // Wait for the deferred first render on a TTY.
      stdin.write('\r'); // Launch the editor.
      await setImmediate();
      expect(editAsync).toHaveBeenCalledTimes(1);

      const onAbort = expect(answer).rejects.toThrow(AbortPromptError);
      controller.abort();
      await onAbort;

      finish();
      await setImmediate();
      await setImmediate();
      expect(unhandled()).toEqual([]);
      // The prompt settled while the editor was open, so the edited text is
      // moot: it is not validated.
      expect(validate).not.toHaveBeenCalled();
    },
  );

  it('resolves when piped stdin ends while the editor is open', async () => {
    const stdin = new PassThrough();
    const unhandled = withUnhandledRejections();
    const answer = editor(
      { message: 'Add a description' },
      { input: stdin, output: new PassThrough() },
    );

    stdin.end('\n'); // Launch the editor, then the pipe closes the readline.
    await setImmediate();
    expect(editAsync).toHaveBeenCalledTimes(1);

    resolveEdit('value from editor');
    await expect(answer).resolves.toEqual('value from editor');
    expect(unhandled()).toEqual([]);
  });

  it('keeps the user edits when validate throws', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      default: 'default value',
      validate: (value: string) => {
        if (value === 'edited value') {
          throw new Error('Validator crashed');
        }
        return true;
      },
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');
    expect(editAsync).toHaveBeenLastCalledWith('default value', { postfix: '.txt' });

    await editorAction(undefined, 'edited value');
    expect(getScreen()).toContain('Error: Validator crashed');

    // The default validationFailureMode ('keep') preserves the user's edits:
    // the editor reopens with the edited value, not the previous (default) one.
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);
    expect(editAsync).toHaveBeenLastCalledWith('edited value', { postfix: '.txt' });

    await editorAction(undefined, 'new value');
    await expect(answer).resolves.toEqual('new value');
  });

  it('goes back to the default value when validate throws in clear mode', async () => {
    const { answer, events, getScreen } = await render(editor, {
      message: 'Add a description',
      default: 'default value',
      validate: (value: string) => {
        if (value === 'edited value') {
          throw new Error('Validator crashed');
        }
        return true;
      },
      theme: {
        validationFailureMode: 'clear',
      },
    });

    expect(editAsync).not.toHaveBeenCalled();
    events.keypress('enter');
    expect(editAsync).toHaveBeenLastCalledWith('default value', { postfix: '.txt' });

    await editorAction(undefined, 'edited value');
    expect(getScreen()).toContain('Error: Validator crashed');

    // validationFailureMode 'clear' resets to the configured default.
    events.keypress('enter');
    expect(editAsync).toHaveBeenCalledTimes(2);
    expect(editAsync).toHaveBeenLastCalledWith('default value', { postfix: '.txt' });

    await editorAction(undefined, 'new value');
    await expect(answer).resolves.toEqual('new value');
  });

  it(
    'rejects with ExitPromptError when Ctrl+D follows typed keys on a TTY',
    { timeout: 1000 },
    async () => {
      const stdin = Object.assign(new PassThrough(), { isTTY: true });
      const answer = editor(
        { message: 'Add a description' },
        { input: stdin, output: new PassThrough() },
      );

      await setImmediate(); // Wait for the deferred first render on a TTY.
      stdin.write('abc ');
      stdin.write('\u0004');

      await expect(answer).rejects.toThrow(ExitPromptError);
    },
  );

  it('ignores Ctrl+D arriving in the same chunk after Enter launches the editor', async () => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const answer = editor(
      { message: 'Add a description' },
      { input: stdin, output: new PassThrough() },
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('\r\u0004');
    await setImmediate();
    expect(editAsync).toHaveBeenCalledTimes(1);

    resolveEdit('value from editor');
    await expect(answer).resolves.toBe('value from editor');
  });
});
