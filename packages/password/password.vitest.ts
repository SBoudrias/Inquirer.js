import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { describe, it, expect } from 'vitest';
import { render } from '@inquirer/testing';
import { cursorHide, cursorShow, cursorTo } from '@inquirer/ansi';
import { ExitPromptError } from '@inquirer/core';
import { stripVTControlCharacters } from 'node:util';
import password from './src/index.ts';

describe('password prompt', () => {
  it('ignores Ctrl+D on the line of a TTY answer that validates', async () => {
    const { promise: validation, resolve } = Promise.withResolvers<boolean>();
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const answer = password(
      { message: 'Password', validate: () => validation },
      { input: stdin, output: new PassThrough() },
    );
    let settled = false;
    void answer.then(
      () => (settled = true),
      () => (settled = true),
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('John');
    stdin.write('\r');
    // On a line with text, Ctrl+D is an edit: a busy prompt keeps it away.
    stdin.write('\u0004');
    await setImmediate();
    expect(settled).toBe(false);

    resolve(true);
    await expect(answer).resolves.toBe('John');
  });

  it('ends the input on Ctrl+D on an empty line while the answer validates', async () => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const answer = password(
      { message: 'Password', validate: () => new Promise<boolean>(() => {}) },
      { input: stdin, output: new PassThrough() },
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('\r');
    stdin.write('\u0004');

    await expect(answer).rejects.toThrow(ExitPromptError);
  });

  it('ends the input on Ctrl+D on an empty line', async () => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const answer = password(
      { message: 'Password' },
      { input: stdin, output: new PassThrough() },
    );

    await setImmediate(); // Wait for the deferred first render on a TTY.
    stdin.write('\u0004');

    await expect(answer).rejects.toThrow(ExitPromptError);
  });

  it('discards keys typed during validation before restoring a rejected answer', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { answer, events, nextRender } = await render(password, {
      message: 'Value',
      validate: (value) => value !== '12' || promise,
    });

    events.type('12');
    events.keypress('enter');
    await nextRender();
    events.type('9');
    resolve('Try again');
    await nextRender();
    events.type('3');
    events.keypress('enter');

    await expect(answer).resolves.toBe('123');
  });

  it('keeps a trailing space after the message before the first character is typed', async () => {
    // Regression test for #2360: while the masked value is empty, the prompt
    // line must still claim the separator slot after the message, so the
    // cursor sits one column past it (as if a space was typed) instead of
    // right against the message. The renderer trims trailing spaces from the
    // visible line, so assert on the raw render's final cursor position.
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
    });

    const raw = getScreen({ raw: true });
    const promptLine = stripVTControlCharacters(raw).split('\n')[0] ?? '';
    expect(promptLine).toBe('? Enter your password');
    // The painted line trims the trailing space, so the raw cursor is what
    // shows the slot: one column past the visible message.
    expect(raw.endsWith(cursorTo(promptLine.length + 1))).toBe(true);

    events.type('J');
    const typedRaw = getScreen({ raw: true });
    const typedLine = stripVTControlCharacters(typedRaw).split('\n')[0] ?? '';
    expect(typedLine).toBe('? Enter your password *');
    // Once the value is non-empty, the mask character takes the cursor slot
    // and the cursor does not move.
    expect(typedRaw.endsWith(cursorTo(typedLine.length))).toBe(true);

    // Settle the prompt: leaving it pending makes the harness reject it with an
    // unhandled ExitPromptError when the test worker tears down (flaky CI runs).
    events.keypress('enter');
    await expect(answer).resolves.toEqual('J');
  });

  it('drops the cursor slot once an empty masked answer is settled', async () => {
    // On a color terminal `theme.style.answer('')` is a pair of SGR codes
    // around nothing, which the status line leaves out (#2652). The slot only
    // exists while the prompt takes input, so settling an empty answer must
    // not bring the space (or the empty codes) back.
    const { answer, events, getFullOutput } = await render(password, {
      message: 'Q',
      mask: true,
      toggleMask: false,
      theme: { style: { answer: (text: string) => `\u001b[36m${text}\u001b[39m` } },
    });

    events.keypress('enter');
    await expect(answer).resolves.toEqual('');
    const full = await getFullOutput({ raw: true });
    expect(full.endsWith('✔ Q\u001b[4G\n\u001b[G\u001b[?25h')).toBe(true);
    expect(full).not.toContain('\u001b[36m');
  });

  it('handle muted input', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password [input is masked]
      ctrl+t toggle visibility"
    `);

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password [input is masked]
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');

    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Enter your password"');
  });

  it('handle masked input', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password
      ctrl+t toggle visibility"
    `);

    events.type('J');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password *
      ctrl+t toggle visibility"
    `);

    events.type('ohn');
    events.keypress('enter');

    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Enter your password ****"');
  });

  it('handle custom masked input', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: '%',
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password %%%%
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');

    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Enter your password %%%%"');
  });

  it('handle synchronous validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(password, {
      message: 'Enter your password',
      mask: true,
      validate: (value: string) => value.length >= 8,
    });

    events.type('1');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password *
      > A valid value must be provided
      ctrl+t toggle visibility"
    `);

    events.type('2345678');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password ********
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('12345678');
  });

  it('clears the error when the same answer is accepted on resubmit', async () => {
    let validations = 0;
    const { answer, events, getScreen, nextRender } = await render(password, {
      message: 'Enter your password',
      mask: true,
      validate: () => ++validations > 1 || 'Server is not reachable',
    });

    events.type('1234');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Server is not reachable');

    events.keypress('enter');
    await expect(answer).resolves.toBe('1234');
    expect(getScreen()).toBe('✔ Enter your password ****');
  });

  it('disables reveal and its help line with toggleMask false (mask: true)', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
      toggleMask: false,
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot('"? Enter your password ****"');

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot('"? Enter your password ****"');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('disables reveal and its help line with toggleMask false (no mask)', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      toggleMask: false,
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(
      '"? Enter your password [input is masked]"',
    );

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(
      '"? Enter your password [input is masked]"',
    );

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('toggles on the theme.shortcuts.toggleMask chord instead of ctrl+t', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: { shortcuts: { toggleMask: { name: 'o', ctrl: true } } },
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password ****
      ctrl+o toggle visibility"
    `);

    // ctrl+t does not toggle.
    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toContain('****');

    events.keypress({ name: 'o', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password John
      ctrl+o toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('reads a toggle chord written as a string', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: { shortcuts: { toggleMask: 'ctrl+o' } },
    });

    events.type('John');
    expect(getScreen()).toContain('ctrl+o toggle visibility');
    events.keypress({ name: 'o', ctrl: true });
    expect(getScreen()).toContain('? Enter your password John');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('disables the toggle and its help line with theme.shortcuts.toggleMask null', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: { shortcuts: { toggleMask: null } },
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot('"? Enter your password ****"');

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot('"? Enter your password ****"');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('keeps a toggle chord on shift+enter, which does not submit', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: { shortcuts: { toggleMask: { name: 'enter', shift: true } } },
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password ****
      shift+⏎ toggle visibility"
    `);

    // Enter is matched unshifted only, so the chord reveals instead of
    // submitting.
    events.keypress({ name: 'enter', shift: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password John
      shift+⏎ toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it.each([
    { chord: { name: 'r' }, label: 'a printable letter', press: 'r' as const },
    { chord: { name: 'tab' }, label: 'tab', press: 'tab' as const },
    {
      chord: { name: 'u', ctrl: true },
      label: 'a readline line-editing chord',
      press: { name: 'u', ctrl: true },
    },
  ])(
    'keeps the typed value when the toggle chord is $label',
    async ({ chord, press }) => {
      const { answer, events, getScreen } = await render(password, {
        message: 'Enter your password',
        mask: true,
        theme: { shortcuts: { toggleMask: chord } },
      });

      events.type('abc');
      events.keypress(press);
      // The chord toggled the mask, and readline's edit of its own line (the
      // typed letter, the tab, the wiped line) did not reach the value.
      expect(getScreen()).toContain('abc');

      events.type('d');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('abcd');
    },
  );

  it('keeps the cursor in place when the toggle key types a character', async () => {
    const { answer, events } = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: { shortcuts: { toggleMask: 'r' } },
    });

    events.type('John');
    events.keypress('left');
    events.keypress('left');
    events.keypress('r');
    events.type('X');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('JoXhn');
  });

  it('keeps the cursor in place when the toggle key is a cursor move', async () => {
    const { answer, events } = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: { shortcuts: { toggleMask: { name: 'a', ctrl: true } } },
    });

    events.type('John');
    events.keypress('left');
    events.keypress({ name: 'a', ctrl: true });
    events.type('X');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('JohXn');
  });

  it('keeps a rejected answer on the line and out of the history', async () => {
    const { answer, events, nextRender } = await render(password, {
      message: 'Enter your password',
      validate: (value) => value !== 'ab' || 'Try again',
    });

    events.type('ab');
    events.keypress('left');
    events.keypress('enter');
    await nextRender();
    // The line and its cursor are as they were before enter.
    events.type('X');
    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    // Readline's history holds no rejected answer for up to recall.
    events.keypress('up');
    events.type('c');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('cb');
  });

  it('refuses a chord no terminal can send, with the reason', async () => {
    const { answer } = await render(password, {
      message: 'Enter your password',
      theme: { shortcuts: { toggleMask: { name: 'm', ctrl: true } } },
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [@inquirer/core] "ctrl+m" can never fire as a shortcut: the terminal sends the same byte as enter.]`,
    );
  });

  it('reveals by default and toggles on ctrl+t (mask: true)', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password ****
      ctrl+t toggle visibility"
    `);

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password John
      ctrl+t toggle visibility"
    `);

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password ****
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('reveals by default and toggles on ctrl+t (no mask)', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
    });

    events.type('John');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password [input is masked]
      ctrl+t toggle visibility"
    `);

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password John
      ctrl+t toggle visibility"
    `);

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password [input is masked]
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('shows the cursor while the value is revealed (no mask)', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
    });

    events.type('John');
    expect(getScreen({ raw: true })).toContain(cursorHide);

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password John
      ctrl+t toggle visibility"
    `);
    expect(getScreen({ raw: true })).toContain(cursorShow);
    // The cursor sits right after the revealed value ('? Enter your password John').
    expect(getScreen({ raw: true })).toContain(cursorTo(26));

    events.keypress({ name: 't', ctrl: true });
    expect(getScreen({ raw: true })).toContain(cursorHide);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
  });

  it('does not leak the revealed value or help past submission', async () => {
    const { answer, events, getScreen } = await render(password, {
      message: 'Enter your password',
      mask: true,
    });

    events.type('John');
    events.keypress({ name: 't', ctrl: true });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password John
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('John');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Enter your password ****"');
  });

  it('preserves reveal state and input through failed validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(password, {
      message: 'Enter your password',
      mask: true,
      validate: (value: string) => value.length >= 8,
    });

    events.type('123');
    events.keypress({ name: 't', ctrl: true });
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password 123
      > A valid value must be provided
      ctrl+t toggle visibility"
    `);

    events.type('45678');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter your password 12345678
      ctrl+t toggle visibility"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('12345678');
  });

  it('supports customizing or hiding the keyboard help line', async () => {
    const keys: [string, string][][] = [];
    const custom = await render(password, {
      message: 'Enter your password',
      mask: true,
      theme: {
        style: {
          keysHelpTip: (shortcuts: [string, string][]) => {
            keys.push(shortcuts);
            return shortcuts.map(([key, action]) => `${key}: ${action}`).join(' | ');
          },
        },
      },
    });

    expect(custom.getScreen()).toContain('ctrl+t: toggle visibility');
    custom.events.keypress({ name: 't', ctrl: true });
    expect(custom.getScreen()).toContain('ctrl+t: toggle visibility');
    expect(keys).toContainEqual([['ctrl+t', 'toggle visibility']]);

    custom.events.type('John');
    custom.events.keypress('enter');
    await expect(custom.answer).resolves.toEqual('John');

    const hidden = await render(password, {
      message: 'Enter your password',
      theme: { style: { keysHelpTip: () => {} } },
    });
    expect(hidden.getScreen()).toMatchInlineSnapshot(
      '"? Enter your password [input is masked]"',
    );

    hidden.events.type('John');
    hidden.events.keypress('enter');
    await expect(hidden.answer).resolves.toEqual('John');
  });

  // The displayed answer and readline's line must stay in sync: after any
  // handler rewrites the shown value, the next keystroke edits what is shown.
  // The masked display shows one character per keystroke, so the probe below
  // expects the mask shape, not the underlying letters.
  describe('the shown answer stays editable after the prompt rewrites it', () => {
    it('after a rejected answer', async () => {
      const { answer, events, getScreen, nextRender } = await render(password, {
        message: 'Enter your password',
        mask: true,
        validate: (value) => value !== 'ooh' || 'Try again',
      });

      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      events.type('ooh');
      await nextRender();
      events.keypress('enter');
      await nextRender();
      expect(promptLine()).toBe('? Enter your password ***');

      // Typing appends one more mask character to what is shown...
      events.type('a');
      await nextRender();
      expect(promptLine()).toBe('? Enter your password ****');

      // ...and Backspace removes exactly one.
      events.keypress('backspace');
      await nextRender();
      expect(promptLine()).toBe('? Enter your password ***');

      events.keypress('backspace');
      events.keypress('backspace');
      events.type('k');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('ok');
    });
  });
});
