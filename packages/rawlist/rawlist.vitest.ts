import { afterEach, describe, expectTypeOf, it, expect, vi } from 'vitest';
import { render } from '@inquirer/testing';
import rawlist, { Separator } from './src/index.ts';

const numberedChoices = [
  { value: 1 },
  { value: 2 },
  { value: 3 },
  { value: 4 },
  { value: 5 },
];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('rawlist prompt', () => {
  it('keeps the cursor in the slot after the message while the typed filter is empty', async () => {
    // Regression test: the status line drops a part with no visible text — the
    // empty typed filter — and with it the separator space the cursor sits in.
    // The screen trims trailing whitespace, so pin the raw frame's cursor
    // column: one past the message, not right after it.
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Q',
      choices: ['a', 'b'],
    });

    expect(getScreen({ raw: true })).toBe('? Q\n  1) a\n  2) b\u001b[2A\u001b[5G');

    // The first keystroke fills the slot instead of moving the gap.
    events.type('1');
    expect(getScreen({ raw: true }).endsWith('\u001b[6G')).toBe(true);
    expect(getScreen()).toBe('? Q 1\n  1) a\n  2) b');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('a');
  });

  it('use number key to select an option', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.type('4');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number 4
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 4"');

    await expect(answer).resolves.toEqual(4);
  });

  it('works with string choices', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a number',
      choices: ['1', '2', '3', '4', '5'],
    });

    events.type('4');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number 4
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 4"');

    await expect(answer).resolves.toEqual('4');
  });

  it('uses custom `key`, and `short` once a value is selected', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a country',
      choices: [
        { key: 'C', value: 'CA', name: 'Canada', short: 'Can' },
        { key: 'M', value: 'MX', name: 'Mexico', short: 'Mex' },
        { key: 'U', value: 'US', name: 'United States of America', short: 'USA' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country
        C) Canada
        M) Mexico
        U) United States of America"
    `);

    events.type('M');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country M
        C) Canada
        M) Mexico
        U) United States of America"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('MX');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a country Mex"`);
  });

  it('skip separator by number key', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        new Separator(),
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        1) Ham
       ──────────────
        2) Pepperoni"
    `);

    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 2
        1) Ham
       ──────────────
        2) Pepperoni"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');

    await expect(answer).resolves.toEqual('pepperoni');
  });

  it('allow using arrow keys', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        new Separator(),
        { name: 'Pepperoni', value: 'pepperoni' },
        { name: 'Pineapple', value: 'pineapple' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    // Test up/down
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 1
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 2
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 1
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('backspace');

    // Test the loop option
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 1
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('backspace');
    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 3
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a topping Pineapple"`);

    await expect(answer).resolves.toEqual('pineapple');
  });

  it('allow using arrow keys with loop: false option', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        new Separator(),
        { name: 'Pepperoni', value: 'pepperoni' },
        { name: 'Pineapple', value: 'pineapple' },
      ],
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 3
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('backspace');

    events.keypress('up');
    events.keypress('up');
    events.keypress('up');
    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping 1
        1) Ham
       ──────────────
        2) Pepperoni
        3) Pineapple"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a topping Ham"`);

    await expect(answer).resolves.toEqual('ham');
  });

  it('picks a choice with a custom lowercase g key under vim keybindings', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a color',
      choices: [
        { key: 'r', name: 'Red', value: 'red' },
        { key: 'g', name: 'Green', value: 'green' },
        { key: 'b', name: 'Blue', value: 'blue' },
      ],
      theme: {
        keybindings: ['vim'],
      },
    });

    // g is a choice key here, not a pending gg motion: it must reach the
    // line and pick Green instead of being swallowed.
    events.keypress('g');
    expect(getScreen()).toContain('? Select a color g');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('green');
  });

  it('picks a choice with a custom uppercase G key under vim keybindings', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a color',
      choices: [
        { key: 'r', name: 'Red', value: 'red' },
        { key: 'G', name: 'Gold', value: 'gold' },
        { key: 'b', name: 'Blue', value: 'blue' },
      ],
      theme: {
        keybindings: ['vim'],
      },
    });

    // G is a choice key here, not the jump-to-last motion: typing it must
    // pick Gold, not move the cursor to the last choice.
    events.keypress('G');
    expect(getScreen()).toContain('? Select a color G');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('gold');
  });

  it.each([
    { key: 'j', name: 'Jump', value: 'jump' },
    { key: 'k', name: 'Keep', value: 'keep' },
    { key: 'K', name: 'Kill', value: 'kill' },
  ])('picks a choice with a custom $key key under vim keybindings', async (choice) => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select an action',
      choices: [
        { key: 'a', name: 'Add', value: 'add' },
        choice,
        { key: 'z', name: 'Zip', value: 'zip' },
      ],
      theme: {
        keybindings: ['vim'],
      },
    });

    // j and k move through the list under vim keybindings, but here the
    // letter is a choice key: typing it picks that choice.
    events.keypress(choice.key);
    expect(getScreen()).toContain(`? Select an action ${choice.key}`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(choice.value);
  });

  it('types j and k in a list whose keys collide with the vim motions', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select an action',
      choices: [
        { key: 'a', name: 'Add', value: 'add' },
        { key: 'k', name: 'Keep', value: 'keep' },
        { key: 'z', name: 'Zip', value: 'zip' },
      ],
      theme: {
        keybindings: ['vim'],
      },
    });

    // A k choice key turns the vim motions off for this list: the letters
    // reach the line instead of moving.
    events.keypress('j');
    expect(getScreen()).toContain('? Select an action j');

    events.keypress('backspace');
    events.keypress('k');
    expect(getScreen()).toContain('? Select an action k');

    // The arrows still navigate.
    events.keypress('up');
    expect(getScreen()).toContain('? Select an action a');

    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toContain('? Select an action z');

    events.keypress('up');
    expect(getScreen()).toContain('? Select an action k');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('keep');
  });

  it('types a choice key of several letters starting with j under vim keybindings', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select an action',
      choices: [
        { key: 'a', name: 'Add', value: 'add' },
        { key: 'jump', name: 'Jump', value: 'jump' },
        { key: 'z', name: 'Zip', value: 'zip' },
      ],
      theme: {
        keybindings: ['vim'],
      },
    });

    // The motion fires on the first keystroke, so `jump` starts with `j` and
    // turns the vim motions off: every letter reaches the line.
    events.type('jump');
    expect(getScreen()).toContain('? Select an action jump');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('jump');
  });

  it.each([
    { key: 'ok', name: 'Okay', value: 'okay' },
    { key: 'skip', name: 'Skip', value: 'skip' },
    { key: ' j', name: 'Jot', value: 'jot' },
  ])(
    'types a choice key holding j or k after its first letter under vim keybindings ($key)',
    async (choice) => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select an action',
        choices: [
          { key: 'a', name: 'Add', value: 'add' },
          choice,
          { key: 'z', name: 'Zip', value: 'zip' },
        ],
        theme: {
          keybindings: ['vim'],
        },
      });

      // Every keystroke of a typed key meets the vim motions, so a j or k
      // anywhere in a choice key turns them off for the list.
      events.type(choice.key);
      expect(getScreen()).toContain(`? Select an action ${choice.key}`);

      events.keypress('enter');
      await expect(answer).resolves.toEqual(choice.value);
    },
  );

  it('keeps the emacs chords moving when a vim choice key collides', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select an action',
      choices: [
        { key: 'a', name: 'Add', value: 'add' },
        { key: 'k', name: 'Keep', value: 'keep' },
        { key: 'z', name: 'Zip', value: 'zip' },
      ],
      theme: {
        keybindings: ['vim', 'emacs'],
      },
    });

    events.keypress('k');
    expect(getScreen()).toContain('? Select an action k');

    events.keypress({ name: 'p', ctrl: true });
    expect(getScreen()).toContain('? Select an action a');

    events.keypress({ name: 'n', ctrl: true });
    expect(getScreen()).toContain('? Select an action k');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('keep');
  });

  it('still moves with j and k under vim keybindings when no choice key collides', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a letter',
      choices: [
        { key: 'a', name: 'Alpha', value: 'alpha' },
        { key: 'b', name: 'Bravo', value: 'bravo' },
        { key: 'c', name: 'Charlie', value: 'charlie' },
      ],
      theme: {
        keybindings: ['vim'],
      },
    });

    events.keypress('j');
    expect(getScreen()).toContain('? Select a letter a');

    events.keypress('j');
    expect(getScreen()).toContain('? Select a letter b');

    events.keypress('k');
    expect(getScreen()).toContain('? Select a letter a');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('alpha');
  });

  it('uses keybindings from INQUIRER_KEYBINDINGS by default', async () => {
    vi.stubEnv('INQUIRER_KEYBINDINGS', 'vim,emacs');
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.keypress('j');
    expect(getScreen()).toContain('? Select a number 1');

    events.keypress({ name: 'n', ctrl: true });
    expect(getScreen()).toContain('? Select a number 2');

    events.keypress({ name: 'p', ctrl: true });
    expect(getScreen()).toContain('? Select a number 1');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
  });

  it('errors when no selected options', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen } = await render(
      rawlist,
      {
        message: 'Select a number',
        choices: numberedChoices,
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5
      > Please input a value"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('errors when selecting invalid option', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen } = await render(
      rawlist,
      {
        message: 'Select a number',
        choices: numberedChoices,
      },
      { signal: abortController.signal },
    );

    events.type('A');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number A
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number A
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5
      > "A" isn't an available option"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('errors when the input only starts with a valid index', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen } = await render(
      rawlist,
      {
        message: 'Select a number',
        choices: numberedChoices,
      },
      { signal: abortController.signal },
    );

    events.type('2x');
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number 2x
        1) 1
        2) 2
        3) 3
        4) 4
        5) 5
      > "2x" isn't an available option"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('clears the error when picking a choice with the arrow keys', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a color',
      choices: [
        { name: 'Blue', value: 'blue', description: 'A calming color' },
        { name: 'Red', value: 'red', description: 'A bold color' },
      ],
    });

    events.type('9');
    events.keypress('enter');
    expect(getScreen()).toContain(`"9" isn't an available option`);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a color 1
        1) Blue
        2) Red
      A calming color"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('blue');
  });

  it('lets the user edit the rejected choice with Backspace', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.type('2x');
    events.keypress('enter');
    expect(getScreen()).toContain('"2x" isn\'t an available option');

    // The rejected input stays on the line, so typing appends to it and
    // Backspace edits it instead of starting over.
    events.type('3');
    expect(getScreen()).toContain('? Select a number 2x3');

    // Backspace edits down to '2', which the plain-digit rule accepts.
    events.keypress('backspace');
    events.keypress('backspace');
    expect(getScreen()).toContain('? Select a number 2');

    events.keypress('enter');
    await expect(answer).resolves.toBe(2);
  });

  describe('disabled choices', () => {
    const toppings = [
      { name: 'Ham', value: 'ham' },
      { name: 'Pineapple', value: 'pineapple', disabled: true },
      { name: 'Pepperoni', value: 'pepperoni', disabled: '*premium*' },
      { name: 'Bacon', value: 'bacon' },
    ];

    it('renders disabled choices dimmed with a label', async () => {
      const abortController = new AbortController();
      const { answer, getScreen } = await render(
        rawlist,
        {
          message: 'Select a topping',
          choices: toppings,
          // The default style dims the row; make it visible in snapshots.
          theme: { style: { disabled: (text: string) => `*${text}*` } },
        },
        { signal: abortController.signal },
      );

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping
          1) Ham
        *  2) Pineapple (disabled)*
        *  3) Pepperoni *premium**
          4) Bacon"
      `);

      abortController.abort();
      await expect(answer).rejects.toThrow();
    });

    it('errors and clears the input when typing the number of a disabled choice', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a topping',
        choices: toppings,
      });

      events.type('2');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping 2
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon"
      `);

      events.keypress('enter');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon
        > This option is disabled and cannot be selected."
      `);

      events.type('4');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping 4
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon"
      `);

      events.keypress('enter');
      await expect(answer).resolves.toEqual('bacon');
    });

    it('errors when typing the custom key of a disabled choice', async () => {
      const abortController = new AbortController();
      const { answer, events, getScreen } = await render(
        rawlist,
        {
          message: 'Select a topping',
          choices: [
            { key: 'h', name: 'Ham', value: 'ham' },
            { key: 'p', name: 'Pineapple', value: 'pineapple', disabled: true },
          ],
        },
        { signal: abortController.signal },
      );

      events.type('p');
      events.keypress('enter');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping
          h) Ham
          p) Pineapple (disabled)
        > This option is disabled and cannot be selected."
      `);

      abortController.abort();
      await expect(answer).rejects.toThrow();
    });

    it('moves across disabled choices with arrow keys', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a topping',
        choices: toppings,
      });

      events.keypress('down');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping 1
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon"
      `);

      events.keypress('down');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping 2
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon"
      `);

      // Landing on a disabled choice with the arrows and pressing enter
      // shows the same error as typing its key.
      events.keypress('enter');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon
        > This option is disabled and cannot be selected."
      `);

      // Typing after the error still works.
      events.type('4');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('bacon');
    });

    it('clears the disabled error when moving to another choice with the arrow keys', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a topping',
        choices: toppings,
      });

      events.type('2');
      events.keypress('enter');
      expect(getScreen()).toContain('This option is disabled and cannot be selected.');

      // Pressing enter on a disabled choice resets the value to '', so the
      // arrow restarts from the end of the list.
      events.keypress('up');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping 4
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon"
      `);

      events.keypress('enter');
      await expect(answer).resolves.toEqual('bacon');
    });

    it('throws if all choices are disabled', async () => {
      const { answer } = await render(rawlist, {
        message: 'Select a topping',
        choices: [
          { name: 'Ham', value: 'ham', disabled: true },
          new Separator(),
          { name: 'Pineapple', value: 'pineapple', disabled: 'Sold out' },
        ],
      });

      await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
        `[ValidationError: [rawlist prompt] No selectable choices. All choices are disabled.]`,
      );
    });

    it('ignores a default value pointing at a disabled choice', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a topping',
        choices: toppings,
        default: 'pineapple',
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a topping
          1) Ham
          2) Pineapple (disabled)
          3) Pepperoni *premium*
          4) Bacon"
      `);

      events.type('4');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('bacon');
    });
  });

  it('allow setting custom keys', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a number',
      choices: [
        {
          key: 'y',
          name: 'Yes',
          value: 'yes',
        },
        {
          key: 'n',
          name: 'No',
          value: 'no',
        },
      ],
    });

    events.type('n');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number n
        y) Yes
        n) No"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number No"');

    await expect(answer).resolves.toEqual('no');
  });

  it('ignores surrounding whitespace around custom keys', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a number',
      choices: [
        {
          key: 'y',
          name: 'Yes',
          value: 'yes',
        },
        {
          key: 'n',
          name: 'No',
          value: 'no',
        },
      ],
      theme: { style: { highlight: (text: string) => `> ${text.trim()}` } },
    });

    events.type(' n ');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number  n
        y) Yes
      > n) No"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number No"');

    await expect(answer).resolves.toEqual('no');
  });

  describe('custom keys that differ only by surrounding whitespace', () => {
    const choices = [
      { key: 'a', value: 'first' },
      { key: ' a ', value: 'second' },
    ];

    it.each([
      ['a', 'first'],
      [' a ', 'second'],
      ['  a  ', 'first'],
    ])('resolves "%s" to the exact key before a trimmed match', async (key, expected) => {
      const { answer, events } = await render(rawlist, { message: 'Choose', choices });
      events.type(key);
      events.keypress('enter');
      await expect(answer).resolves.toBe(expected);
    });

    it('preselects the exact key of the default choice', async () => {
      const { answer, events } = await render(rawlist, {
        message: 'Choose',
        choices,
        default: 'second',
      });
      events.keypress('enter');
      await expect(answer).resolves.toBe('second');
    });

    it('reaches the second choice with the arrow keys', async () => {
      const { answer, events } = await render(rawlist, { message: 'Choose', choices });
      events.keypress('down');
      events.keypress('down');
      events.keypress('enter');
      await expect(answer).resolves.toBe('second');
    });
  });

  describe('custom keys compared to canonically equivalent input', () => {
    // The accent of "café" as one code point, then as the letter it sits on
    // followed by the combining accent some terminals and pastes send.
    const composed = 'caf\u00E9';
    const decomposed = 'cafe\u0301';

    it.each([
      { label: 'a composed key typed decomposed', key: composed, input: decomposed },
      { label: 'a decomposed key typed composed', key: decomposed, input: composed },
      { label: 'a plain ASCII key', key: 'c', input: 'c' },
    ])('selects the choice of $label', async ({ key, input }) => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Choose a drink',
        choices: [
          { key, name: 'Coffee', value: 'coffee' },
          { key: 't', name: 'Tea', value: 'tea' },
        ],
      });

      events.type(input);
      // The listed line shows the key, so typing it is not an error.
      expect(getScreen()).toContain(`${key.normalize()}) Coffee`);

      events.keypress('enter');
      await expect(answer).resolves.toBe('coffee');
    });

    it('navigates with the arrow keys from a canonically equivalent key', async () => {
      const { answer, events } = await render(rawlist, {
        message: 'Choose a drink',
        choices: [
          { key: composed, name: 'Coffee', value: 'coffee' },
          { key: 't', name: 'Tea', value: 'tea' },
        ],
      });

      // The arrow keys look the typed key up the same way Enter does.
      events.type(decomposed);
      events.keypress('down');
      events.keypress('enter');
      await expect(answer).resolves.toBe('tea');
    });

    // A key can carry terminal styling, which belongs to the listed line only:
    // what the user reads — and so what the prompt compares — is its plain text.
    describe('styled keys', () => {
      const bold = (text: string) => `\u001B[1m${text}\u001B[22m`;
      const green = (text: string) => `\u001B[32m${text}\u001B[39m`;

      it.each([
        { style: bold, styled: 'bold' },
        { style: green, styled: 'colored' },
      ])('selects a $styled key typed as its plain text', async ({ style }) => {
        const { answer, events, getScreen } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: style('c'), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
        });

        // The listed line shows the key unstyled, as the user types it.
        expect(getScreen()).toContain('c) Coffee');

        events.type('c');
        events.keypress('enter');
        await expect(answer).resolves.toBe('coffee');
      });

      it.each([
        { style: bold, styled: 'bold' },
        { style: green, styled: 'colored' },
      ])('navigates from a $styled key with the arrow keys', async ({ style }) => {
        const { answer, events } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: style('c'), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
        });

        // The arrow keys look the typed key up the same way Enter does, so
        // Down leaves the styled choice only if it was found there.
        events.type('c');
        events.keypress('down');
        events.keypress('enter');
        await expect(answer).resolves.toBe('tea');
      });

      it.each([
        { style: bold, styled: 'bold' },
        { style: green, styled: 'colored' },
      ])('selects the default choice of a $styled key on Enter', async ({ style }) => {
        const { answer, events } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: style('c'), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
          default: 'coffee',
        });

        // The preselect puts the key the user reads in the input line, so
        // Enter finds the styled choice it belongs to.
        events.keypress('enter');
        await expect(answer).resolves.toBe('coffee');
      });

      it.each([
        { style: bold, styled: 'bold' },
        { style: green, styled: 'colored' },
      ])('arrows down onto a $styled key and selects it', async ({ style }) => {
        const { answer, events } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: style('c'), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
        });

        events.keypress('down');
        events.keypress('enter');
        await expect(answer).resolves.toBe('coffee');
      });

      it.each([
        { style: bold, styled: 'bold' },
        { style: green, styled: 'colored' },
      ])('arrows across two $styled keys', async ({ style }) => {
        const { answer, events } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: style('c'), name: 'Coffee', value: 'coffee' },
            { key: style('t'), name: 'Tea', value: 'tea' },
          ],
        });

        // The second Down starts from the styled key it landed on: it finds it
        // again, so the highlight moves on instead of snapping back.
        events.keypress('down');
        events.keypress('down');
        events.keypress('enter');
        await expect(answer).resolves.toBe('tea');
      });

      it.each([
        { style: bold, styled: 'bold' },
        { style: green, styled: 'colored' },
      ])('edits a $styled key arrowed onto', async ({ style }) => {
        const { answer, events } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: style('c'), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
        });

        // A backspace deletes the key itself, not a byte of its styling.
        events.keypress('down');
        events.keypress('backspace');
        events.type('t');
        events.keypress('enter');
        await expect(answer).resolves.toBe('tea');
      });

      it('keeps the styling of a key in the listed choices', async () => {
        const { answer, events, getScreen } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: bold('c'), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
        });

        // The key keeps its escape sequences on the listed line, and the user
        // still reads the plain key they type.
        expect(getScreen({ raw: true })).toContain(bold('c'));
        expect(getScreen()).toContain('c) Coffee');

        events.type('c');
        events.keypress('enter');
        await expect(answer).resolves.toBe('coffee');
      });

      it('selects a styled composed key typed decomposed', async () => {
        const { answer, events } = await render(rawlist, {
          message: 'Choose a drink',
          choices: [
            { key: bold(composed), name: 'Coffee', value: 'coffee' },
            { key: 't', name: 'Tea', value: 'tea' },
          ],
        });

        // Both sides are compared as the plain, composed text the line shows.
        events.type(decomposed);
        events.keypress('enter');
        await expect(answer).resolves.toBe('coffee');
      });
    });
  });

  it('selects by index with surrounding whitespace when custom keys are set', async () => {
    const { answer, events } = await render(rawlist, {
      message: 'Select a number',
      choices: [
        { key: 'a', name: 'Alpha', value: 'A' },
        { key: 'b', name: 'Bravo', value: 'B' },
        { key: 'c', name: 'Charlie', value: 'C' },
      ],
    });

    events.type(' 2 ');
    events.keypress('enter');

    await expect(answer).resolves.toEqual('B');
  });

  it('allow using numeric keys (0, 1, 2)', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select an option',
      choices: [
        {
          key: '0',
          name: 'First option',
          value: 'first',
        },
        {
          key: '1',
          name: 'Second option',
          value: 'second',
        },
        {
          key: '2',
          name: 'Third option',
          value: 'third',
        },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select an option
        0) First option
        1) Second option
        2) Third option"
    `);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select an option 1
        0) First option
        1) Second option
        2) Third option"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select an option Second option"');

    await expect(answer).resolves.toEqual('second');
  });

  it('displays description when choice is selected', async () => {
    const { answer, events, getScreen } = await render(rawlist, {
      message: 'Select a color',
      choices: [
        { name: 'Blue', value: 'blue', description: 'A calming color' },
        { name: 'Red', value: 'red', description: 'A bold color' },
        { name: 'Green', value: 'green' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a color
        1) Blue
        2) Red
        3) Green"
    `);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a color 1
        1) Blue
        2) Red
        3) Green
      A calming color"
    `);

    events.keypress('backspace');
    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a color 2
        1) Blue
        2) Red
        3) Green
      A bold color"
    `);

    events.keypress('backspace');
    events.type('3');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a color 3
        1) Blue
        2) Red
        3) Green"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a color Green"');

    await expect(answer).resolves.toEqual('green');
  });

  describe('default', () => {
    it('preselects the default value', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a number',
        choices: numberedChoices,
        default: 2,
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number 2
          1) 1
          2) 2
          3) 3
          4) 4
          5) 5"
      `);

      events.keypress('enter');
      expectTypeOf(answer).resolves.toEqualTypeOf<number>();
      expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 2"');
      await expect(answer).resolves.toEqual(2);
    });

    it('preselects a choice whose value and default are both null', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a theme',
        choices: [
          { name: 'Dark', value: 'dark' },
          { name: 'Use system theme', value: null },
        ],
        default: null,
      });

      events.keypress('enter');
      expect(getScreen()).toContain('✔ Select a theme Use system theme');
      await expect(answer).resolves.toBeNull();
    });

    it('ignores default value if not found', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a fruit',
        choices: [
          { name: 'Apple', value: 'apple' },
          { name: 'Banana', value: 'banana' },
        ],
        // Forcing an invalid default value
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        default: 'Oops! not in the list' as 'banana',
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a fruit
          1) Apple
          2) Banana"
      `);

      events.type('1');
      events.keypress('enter');
      expectTypeOf(answer).resolves.toEqualTypeOf<'apple' | 'banana'>();
      await expect(answer).resolves.toEqual('apple');
    });
  });

  // The displayed answer and readline's line must stay in sync: after any
  // handler rewrites the shown value, the next keystroke edits what is shown
  // — typing appends, Backspace removes one character.
  describe('the shown answer stays editable after the prompt rewrites it', () => {
    type Step = 'up' | 'down' | 'enter' | 'backspace' | { type: string };

    const cases: Array<{
      after: string;
      steps: Step[];
      shown: string;
      probe: string;
      typed: string;
      edited: string;
      settle: Step[];
      answer: number;
      loop?: boolean;
      default?: number;
    }> = [
      {
        after: 'a rejected answer',
        steps: [{ type: '4x' }, 'enter'],
        shown: '4x',
        probe: '3',
        typed: '4x3',
        edited: '4x',
        settle: ['backspace', 'enter'],
        answer: 4,
      },
      {
        after: 'an arrow pick',
        steps: ['down'],
        shown: '1',
        probe: '0',
        typed: '10',
        edited: '1',
        settle: ['enter'],
        answer: 1,
      },
      {
        after: 'an arrow pick over typed input',
        steps: [{ type: '1' }, 'down'],
        shown: '2',
        probe: '0',
        typed: '20',
        edited: '2',
        settle: ['enter'],
        answer: 2,
      },
      {
        after: 'an arrow stopped at the list edge',
        steps: [{ type: '1' }, 'up'],
        shown: '1',
        probe: '0',
        typed: '10',
        edited: '1',
        settle: ['enter'],
        answer: 1,
        loop: false,
      },
      {
        // The default is a prefill, not line content, so typing replaces it
        // (the same semantics as input/number's default hint) — this row pins
        // that replace-on-type behavior on purpose.
        after: 'the default key is shown',
        steps: [],
        shown: '1',
        probe: '0',
        typed: '0',
        edited: '',
        settle: [{ type: '2' }, 'enter'],
        answer: 2,
        default: 1,
      },
    ];

    it.each(cases)('after $after', async (row) => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a number',
        choices: numberedChoices,
        ...(row.loop === undefined ? {} : { loop: row.loop }),
        ...(row.default === undefined ? {} : { default: row.default }),
      });

      const press = (steps: Step[]) => {
        for (const step of steps) {
          if (typeof step === 'string') events.keypress(step);
          else events.type(step.type);
        }
      };
      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      press(row.steps);
      expect(promptLine()).toBe(`? Select a number ${row.shown}`.trimEnd());

      // Typing appends to the shown value...
      press([{ type: row.probe }]);
      expect(promptLine()).toBe(`? Select a number ${row.typed}`.trimEnd());

      // ...and Backspace removes exactly one character.
      press(['backspace']);
      expect(promptLine()).toBe(`? Select a number ${row.edited}`.trimEnd());

      press(row.settle);
      await expect(answer).resolves.toBe(row.answer);
    });

    it('keeps the cursor when an arrow stops at the edge', async () => {
      const abortController = new AbortController();
      const { answer, events, getScreen } = await render(
        rawlist,
        {
          message: 'Select a letter',
          loop: false,
          choices: [
            { key: 'a', name: 'Alpha', value: 'alpha' },
            { key: 'b', name: 'Beta', value: 'beta' },
          ],
        },
        { signal: abortController.signal },
      );
      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      events.type('b');
      events.keypress('left');
      events.keypress('down');
      events.type('a');

      expect(promptLine()).toBe('? Select a letter ab');

      abortController.abort();
      await expect(answer).rejects.toThrow();
    });

    it('restores the shown key when an arrow recalls readline history', async () => {
      const abortController = new AbortController();
      const { answer, events, getScreen } = await render(
        rawlist,
        {
          message: 'Select a letter',
          loop: false,
          choices: [
            { key: 'a', name: 'Alpha', value: 'alpha' },
            { key: 'b', name: 'Beta', value: 'beta' },
          ],
        },
        { signal: abortController.signal },
      );
      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      // The rejected answer lands in readline's history; Up at the top edge
      // recalls it into the line even though the shown key stays 'a'.
      events.type('aa');
      events.keypress('enter');
      events.keypress('backspace');
      events.keypress('up');
      events.type('x');

      expect(promptLine()).toBe('? Select a letter ax');

      abortController.abort();
      await expect(answer).rejects.toThrow();
    });

    it('after an arrow pick of a multi-character key', async () => {
      const { answer, events, getScreen } = await render(rawlist, {
        message: 'Select a letter',
        choices: [
          { key: 'ab', name: 'Alpha', value: 'alpha' },
          { key: 'cd', name: 'Beta', value: 'beta' },
        ],
      });
      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      events.keypress('down');
      expect(promptLine()).toBe('? Select a letter ab');

      // Typing appends to the multi-character key...
      events.type('c');
      expect(promptLine()).toBe('? Select a letter abc');

      // ...and Backspace removes exactly one character.
      events.keypress('backspace');
      expect(promptLine()).toBe('? Select a letter ab');

      events.keypress('enter');
      await expect(answer).resolves.toBe('alpha');
    });
  });
});

describe('rawlist types', () => {
  it('preserves string literal union when called directly with inline choices', async () => {
    const abortController = new AbortController();
    abortController.abort();
    const answer = rawlist(
      { message: 'Select one', choices: ['1', '2'] },
      { signal: abortController.signal },
    );

    expectTypeOf(answer).resolves.toEqualTypeOf<'1' | '2'>();
    await expect(answer).rejects.toThrow();
  });
});
