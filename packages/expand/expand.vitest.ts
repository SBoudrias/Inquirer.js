import { describe, it, expect, expectTypeOf } from 'vitest';
import { render } from '@inquirer/testing';
import expand, { Separator } from './src/index.ts';

const overwriteChoices = [
  {
    key: 'y' as const,
    name: 'Overwrite',
    value: 'overwrite',
  },
  {
    key: 'a' as const,
    name: 'Overwrite this one and all next',
    value: 'overwrite_all',
  },
  {
    key: 'd' as const,
    name: 'Show diff',
    value: 'diff',
  },
  {
    key: 'x' as const,
    name: 'Abort',
    value: 'abort',
  },
];

const overwriteChoicesWithoutValue = overwriteChoices.map((choice) => ({
  key: choice.key,
  name: choice.name,
}));

const overwriteChoicesWithoutName = overwriteChoices.map((choice) => ({
  key: choice.key,
  value: choice.value,
}));

describe('expand prompt', () => {
  it('keeps the cursor in the slot after the key list while the typed key is empty', async () => {
    // Regression test: the status line drops a part with no visible text — the
    // empty typed key — and with it the separator space the cursor sits in.
    // The screen trims trailing whitespace, so pin the raw frame's cursor
    // column: one past the last part, not right after it.
    const { answer, events, getScreen } = await render(expand, {
      message: 'Q',
      choices: [{ key: 'a', name: 'Alpha', value: 'alpha' }],
    });

    expect(getScreen({ raw: true })).toBe('? Q (aH)\u001b[10G');

    // The first keystroke fills the slot instead of moving the gap.
    events.type('a');
    expect(getScreen({ raw: true }).endsWith('\u001b[11G')).toBe(true);
    expect(getScreen()).toContain('? Q (aH) a');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('alpha');
  });

  it('selects in collapsed mode', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (yadxH)"');

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) y
      >> Overwrite"
    `);

    events.keypress('backspace');
    events.type('a');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) a
      >> Overwrite this one and all next"
    `);

    events.keypress('backspace');
    events.type('d');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) d
      >> Show diff"
    `);

    events.keypress('backspace');
    events.type('x');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) x
      >> Abort"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Overwrite this file? Abort"`);

    await expect(answer).resolves.toEqual('abort');
  });

  it('selects in expanded mode', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (yadxH)"');

    events.type('h');
    events.keypress('enter');
    // The typed "h" doesn't stay on the line after expanding the help, so
    // the next keystroke starts fresh instead of appending to it.
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file?
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort"
    `);

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? y
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort
      >> Overwrite"
    `);

    events.keypress('backspace');
    events.type('a');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? a
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort
      >> Overwrite this one and all next"
    `);

    events.keypress('backspace');
    events.type('d');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? d
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort
      >> Show diff"
    `);

    events.keypress('backspace');
    events.type('x');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? x
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort
      >> Abort"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Overwrite this file? Abort"`);

    await expect(answer).resolves.toEqual('abort');
  });

  it('supports separators', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: [
        {
          value: 'Yarn',
          key: 'y',
        },
        new Separator(),
        {
          value: 'npm',
          key: 'n',
        },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Overwrite this file? (ynH)"`);

    events.type('h');
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file?
        y) Yarn
       ──────────────
        n) npm"
    `);

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? y
        y) Yarn
       ──────────────
        n) npm
      >> Yarn"
    `);

    events.keypress('backspace');
    events.type('n');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? n
        y) Yarn
       ──────────────
        n) npm
      >> npm"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Overwrite this file? npm"`);

    await expect(answer).resolves.toEqual('npm');
  });

  it('selects without value', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoicesWithoutValue,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (yadxH)"');

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) y
      >> Overwrite"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Overwrite this file? Overwrite"');

    await expect(answer).resolves.toEqual('Overwrite');
  });

  it('selects without name', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoicesWithoutName,
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (yadxH)"');

    events.type('y');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) y
      >> overwrite"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Overwrite this file? overwrite"');

    await expect(answer).resolves.toEqual('overwrite');
  });

  it('handles empty selection', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen } = await render(
      expand,
      {
        message: 'Overwrite this file?',
        choices: overwriteChoices,
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (yadxH)"');

    // The help option is selected by default. so we'll go in expand mode first
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file?
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file?
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort
      > Please input a value"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('ignores surrounding whitespace', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
    });

    events.type(' y ');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH)  y
      >> Overwrite"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Overwrite this file? Overwrite"`);

    await expect(answer).resolves.toEqual('overwrite');
  });

  it('highlights the choice matching an input with surrounding whitespace', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
      expanded: true,
      theme: { style: { highlight: (text: string) => `> ${text.trim()}` } },
    });

    events.type(' d ');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file?  d
        y) Overwrite
        a) Overwrite this one and all next
      > d) Show diff
        x) Abort
      >> Show diff"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('diff');
  });

  it('handles non-existing selection', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen } = await render(
      expand,
      {
        message: 'Overwrite this file?',
        choices: overwriteChoices,
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (yadxH)"');

    events.type('4');
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) 4
      > "4" isn't an available option"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('lets the user edit the rejected choice with Backspace', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
    });

    events.type('yq');
    events.keypress('enter');
    expect(getScreen()).toContain('"yq" isn\'t an available option');

    // The rejected input stays on the line, so typing appends to it and
    // Backspace edits it instead of starting over.
    events.type('z');
    expect(getScreen()).toContain('? Overwrite this file? (yadxH) yqz');

    events.keypress('backspace');
    events.keypress('backspace');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file? (yadxH) y
      >> Overwrite"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toBe('overwrite');
  });

  it('selects without name', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
      default: 'y',
    });

    expect(getScreen()).toMatchInlineSnapshot('"? Overwrite this file? (Yadxh)"');

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Overwrite this file? Overwrite"`);

    await expect(answer).resolves.toEqual('overwrite');
  });

  it('can defaults to expanded', async () => {
    const abortController = new AbortController();
    const { answer, getScreen } = await render(
      expand,
      {
        message: 'Overwrite this file?',
        choices: overwriteChoices,
        expanded: true,
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Overwrite this file?
        y) Overwrite
        a) Overwrite this one and all next
        d) Show diff
        x) Abort"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  // The displayed answer and readline's line must stay in sync: after any
  // handler rewrites the shown value, the next keystroke edits what is shown
  // — typing appends, Backspace removes one character. The rejection path is
  // covered above ("lets the user edit the rejected choice with Backspace").
  it('starts the answer fresh after the help is expanded', async () => {
    const { answer, events, getScreen } = await render(expand, {
      message: 'Overwrite this file?',
      choices: overwriteChoices,
    });

    events.type('h');
    events.keypress('enter');
    expect(getScreen().split('\n')[0]).toBe('? Overwrite this file?');

    // Typing after expanding doesn't append to a stale "h"...
    events.type('y');
    expect(getScreen().split('\n')[0]).toBe('? Overwrite this file? y');

    // ...and Backspace removes exactly one character.
    events.keypress('backspace');
    expect(getScreen().split('\n')[0]).toBe('? Overwrite this file?');

    events.type('d');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('diff');
  });

  // A styled key is a plain key once its escape sequences are read past: the
  // user types the letter they read, and the listed line keeps the styling.
  describe('styled choice keys', () => {
    const bold = (text: string) => `\u001B[1m${text}\u001B[22m`;
    const green = (text: string) => `\u001B[32m${text}\u001B[39m`;

    // The key type only spells out the plain letter the user types, so a
    // styled or composed key needs a cast to be passed at all.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const asKey = (key: string) => key as 'a';

    const styledChoices = (style: (text: string) => string) => [
      { key: asKey(style('a')), name: 'Alpha', value: 'A' },
      { key: 'b' as const, name: 'Beta', value: 'B' },
    ];

    it.each([
      { style: bold, styled: 'bold' },
      { style: green, styled: 'colored' },
    ])('selects a $styled key typed as its visible text', async ({ style }) => {
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: styledChoices(style),
      });

      events.type('a');
      expect(getScreen()).toContain('>> Alpha');

      events.keypress('enter');
      expect(getScreen()).toContain('✔ Pick Alpha');
      await expect(answer).resolves.toEqual('A');
    });

    it('selects a styled key in a prompt that starts collapsed', async () => {
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: styledChoices(bold),
        expanded: false,
      });

      expect(getScreen()).toContain('(abH)');

      events.type('a');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('A');
    });

    it('keeps the styling of a key in the listed choices', async () => {
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: styledChoices(bold),
        expanded: true,
      });

      expect(getScreen({ raw: true })).toContain(`  ${bold('a')}) Alpha`);
      expect(getScreen()).toContain('a) Alpha');

      events.type('a');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('A');
    });

    it('highlights the choice of a styled key on its visible text', async () => {
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: styledChoices(bold),
        expanded: true,
        theme: { style: { highlight: (text: string) => `> ${text.trim()}` } },
      });

      events.type('a');
      expect(getScreen()).toContain('> a) Alpha');
      expect(getScreen()).toContain('>> Alpha');

      events.keypress('enter');
      await expect(answer).resolves.toEqual('A');
    });

    it('selects a styled default key on Enter', async () => {
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: styledChoices(bold),
        default: 'a',
      });

      // The default letter is the one the user reads, shown uppercased.
      expect(getScreen()).toContain('(Abh)');

      events.keypress('enter');
      await expect(answer).resolves.toEqual('A');
    });

    it('selects a styled choice whose styled key is also the default', async () => {
      // A caller may reuse the same styled key for the choice and the default.
      const keyA = asKey(bold('a'));
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: [
          { key: keyA, name: 'Alpha', value: 'A' },
          { key: 'b' as const, name: 'Beta', value: 'B' },
        ],
        default: keyA,
      });

      expect(getScreen()).toContain('(Abh)');

      events.keypress('enter');
      await expect(answer).resolves.toEqual('A');
    });

    // The terminal may send either canonical form of an accent, so the typed
    // key is compared to the stored one in the same form.
    it.each([
      { stored: '\u00E1', typed: 'a\u0301', label: 'composed key, decomposed input' },
      { stored: 'a\u0301', typed: '\u00E1', label: 'decomposed key, composed input' },
    ])('matches a styled $label', async ({ stored, typed }) => {
      const { answer, events, getScreen } = await render(expand, {
        message: 'Pick',
        choices: [
          { key: asKey(bold(stored)), name: 'Alpha', value: 'A' },
          { key: 'b' as const, name: 'Beta', value: 'B' },
        ],
        expanded: true,
      });

      events.type(typed);
      expect(getScreen()).toContain('>> Alpha');

      events.keypress('enter');
      await expect(answer).resolves.toEqual('A');
    });
  });
});

describe('expand types', () => {
  it('infers boolean from Choice<boolean> choices', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      expand,
      {
        message: 'test',
        choices: [
          { key: 'y' as const, name: 'Yes', value: true },
          { key: 'n' as const, name: 'No', value: false },
        ],
      },
      { signal: abortController.signal },
    );
    expectTypeOf(answer).resolves.toExtend<boolean>();
    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('infers string literal union from name-only choices', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      expand,
      {
        message: 'test',
        choices: [
          { key: 'y' as const, name: 'Yes' },
          { key: 'n' as const, name: 'No' },
        ],
      },
      { signal: abortController.signal },
    );
    expectTypeOf(answer).resolves.toEqualTypeOf<'Yes' | 'No'>();
    abortController.abort();
    await expect(answer).rejects.toThrow();
  });
});
