import { describe, it, expect, expectTypeOf, vi, afterEach } from 'vitest';
import { render } from '@inquirer/testing';
import { ValidationError } from '@inquirer/core';
import select, { Separator } from '../src/index.ts';

const numberedChoices = [
  { value: 1 },
  { value: 2 },
  { value: 3 },
  { value: 4 },
  { value: 5 },
  { value: 6 },
  { value: 7 },
  { value: 8 },
  { value: 9 },
  { value: 10 },
  { value: 11 },
  { value: 12 },
] as const;

const complexStringChoices = [
  { name: '1 a', value: '1 a' },
  { name: '1 b', value: '1 b' },
  { name: '2', value: '2' },
  { name: '3', value: '3' },
  { name: '4 a', value: '4 a' },
  { name: '4 b', value: '4 b' },
  { name: '4 c', value: '4 c' },
  { name: '5', value: '5' },
  { name: '6', value: '6' },
  { name: '7.1', value: '7.1' },
  { name: '7.2', value: '7.2' },
  { name: '8', value: '8' },
] as const;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('select prompt', () => {
  it('use arrow keys to select an option', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2
        3
        4
        5
        6
        7

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1
        2
      ❯ 3
        4
        5
        6
        7

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 3"');

    await expect(answer).resolves.toEqual(3);
  });

  it('allow selecting the first option', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices.slice(0, 3),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2
        3

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);

    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 1"');
  });

  it('allow passing strings as choices', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select one',
      choices: ['Option A', 'Option B', 'Option C'],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select one
      ❯ Option A
        Option B
        Option C

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select one Option A"`);

    await expect(answer).resolves.toEqual('Option A');
  });

  it('use number key to select an option', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.type('4');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1
        2
        3
      ❯ 4
        5
        6
        7

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 4"');

    await expect(answer).resolves.toEqual(4);
  });

  it('use 2-digits number to select an option', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.type('12');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        6
        7
        8
        9
        10
        11
      ❯ 12

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 12"');

    await expect(answer).resolves.toEqual(12);
  });

  it('select an option with a mix of letters and digits by index (7th option)', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select an option',
      choices: complexStringChoices,
    });

    events.type('7');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select an option
        3
        4 a
        4 b
      ❯ 4 c
        5
        6
        7.1

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select an option 4 c"');

    await expect(answer).resolves.toEqual('4 c');
  });

  it('select an option with a mix of letters and digits by text starting with a number (7.)', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select an option',
      choices: complexStringChoices,
    });

    events.type('7.');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select an option
        4 b
        4 c
        5
        6
      ❯ 7.1
        7.2
        8

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select an option 7.1"');

    await expect(answer).resolves.toEqual('7.1');
  });

  it('searches the names when the typed number is past the last index', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a year',
      choices: [2023, 2024, 2025],
    });

    events.type('2025');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a year
        2023
        2024
      ❯ 2025

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a year 2025"');

    await expect(answer).resolves.toEqual(2025);
  });

  it('searches the names when the typed number is below the first index', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: ['1', '0'],
    });

    events.type('0');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1
      ❯ 0

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('0');
  });

  it('does not select an option by index when the line is not plain digits (2e1)', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: Array.from({ length: 25 }, (_, index) => ({ value: index + 1 })),
    });

    events.type('2e1');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1
      ❯ 2
        3
        4
        5
        6
        7

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a number 2"`);

    await expect(answer).resolves.toEqual(2);
  });

  it('allow setting a smaller page size', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 2,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
  });

  it('allow setting a bigger page size', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 10,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2
        3
        4
        5
        6
        7
        8
        9
        10

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
  });

  it('cycles through options', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 2,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('up');
    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        10
      ❯ 11

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(11);
  });

  it('does not scroll up beyond first item when not looping', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 2,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('up');
    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
  });

  it('does not scroll up beyond first selectable item when not looping', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: [new Separator(), ...numberedChoices],
      pageSize: 2,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ──────────────
      ❯ 1

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('up');
    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ──────────────
      ❯ 1

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
  });

  it('does not scroll down beyond last item when not looping', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 5,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2
        3
        4
        5

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        7
        8
      ❯ 9
        10
        11

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        8
        9
      ❯ 10
        11
        12

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        8
        9
        10
      ❯ 11
        12

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        8
        9
        10
        11
      ❯ 12

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        8
        9
        10
        11
      ❯ 12

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(numberedChoices.length);
  });

  it('does not scroll down beyond last item when not looping with separators', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: [new Separator(), ...numberedChoices, new Separator()],
      pageSize: 5,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ──────────────
      ❯ 1
        2
        3
        4

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        7
        8
      ❯ 9
        10
        11

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        8
        9
      ❯ 10
        11
        12

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        9
        10
      ❯ 11
        12
       ──────────────

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        9
        10
        11
      ❯ 12
       ──────────────

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        9
        10
        11
      ❯ 12
       ──────────────

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(numberedChoices.length);
  });

  it('does not scroll down beyond last selectable item when not looping', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: [...numberedChoices, new Separator()],
      pageSize: 3,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1
        2
        3

      ↑↓ navigate • ⏎ select"
    `);

    numberedChoices.forEach(() => events.keypress('down'));
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        11
      ❯ 12
       ──────────────

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(numberedChoices.length);
  });

  it('skip disabled options by arrow keys', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
      - Pineapple (disabled)
        Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        Ham
      - Pineapple (disabled)
      ❯ Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
      - Pineapple (disabled)
        Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');

    await expect(answer).resolves.toEqual('pepperoni');
  });

  it('skip disabled options by number key', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
      - Pineapple (disabled)
        Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('2');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
      - Pineapple (disabled)
        Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Ham"');

    await expect(answer).resolves.toEqual('ham');
  });

  it('allow customizing disabled label', async () => {
    const abortController = new AbortController();
    const { answer, getScreen } = await render(
      select,
      {
        message: 'Select a topping',
        choices: [
          { name: 'Ham', value: 'ham' },
          { name: 'Pineapple', value: 'pineapple', disabled: '*premium*' },
        ],
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
      - Pineapple *premium*

      ↑↓ navigate • ⏎ select"
    `);

    abortController.abort();
    await expect(answer).rejects.toBeInstanceOf(Error);
  });

  it('allow customizing short names after selection', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a commit',
      choices: [
        {
          name: '2cc9e311 (HEAD -> main) Fix(inquirer): Ensure no mutation of the question',
          value: '2cc9e311',
          short: '2cc9e311',
        },
        {
          name: '3272b94a (origin/main) Fix(inquirer): Fix close method not required',
          value: '3272b94a',
          short: '3272b94a',
        },
        {
          name: 'e4e10545 Chore(dev-deps): Bump dev-deps',
          value: 'e4e10545',
          short: 'e4e10545',
        },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a commit
      ❯ 2cc9e311 (HEAD -> main) Fix(inquirer): Ensure no mutation of the question
        3272b94a (origin/main) Fix(inquirer): Fix close method not required
        e4e10545 Chore(dev-deps): Bump dev-deps

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('2cc9e311');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a commit 2cc9e311"`);
  });

  it('throws if all choices are disabled', async () => {
    const { answer } = await render(select, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham', disabled: true },
        { name: 'Pineapple', value: 'pineapple', disabled: '*premium*' },
      ],
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [select prompt] No selectable choices. All choices are disabled.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it('skip separator by arrow keys', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        new Separator(),
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
       ──────────────
        Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        Ham
       ──────────────
      ❯ Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');

    await expect(answer).resolves.toEqual('pepperoni');
  });

  it('skip separator by number key', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        new Separator(),
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
       ──────────────
        Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('2');
    // The digit reaches the number-pick branch now (the harness writes the
    // key's byte, so it lands in rl.line): the separator is skipped and the
    // cursor moves to the 2nd choice, as the test name says it should.
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        Ham
       ──────────────
      ❯ Pepperoni

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');

    await expect(answer).resolves.toEqual('pepperoni');
  });

  it('Allow adding description to choices', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham', description: 'Our classic toping' },
        { name: 'Pineapple', value: 'pineapple', description: 'A Canadian delicacy' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯ Ham
        Pineapple

      Our classic toping
      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
        Ham
      ❯ Pineapple

      A Canadian delicacy
      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pineapple"');

    await expect(answer).resolves.toEqual('pineapple');
  });

  it('Allows setting a default value', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      default: numberedChoices[3].value,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        1
        2
        3
      ❯ 4
        5
        6
        7

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(4);
  });

  it('searches through the choice list', async () => {
    vi.useFakeTimers();
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: [
        { name: 'Canada', value: 'CA' },
        { name: 'China', value: 'ZH' },
        { name: 'United States', value: 'US' },
      ],
    });

    // Uppercase search
    events.type('UNIT');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        Canada
        China
      ❯ United States

      ↑↓ navigate • ⏎ select"
    `);

    vi.advanceTimersByTime(700);

    // Lowercase search
    events.type('c');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ Canada
        China
        United States

      ↑↓ navigate • ⏎ select"
    `);

    vi.advanceTimersByTime(400);
    events.type('h');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        Canada
      ❯ China
        United States

      ↑↓ navigate • ⏎ select"
    `);

    vi.advanceTimersByTime(400);
    // Search didn't restart yet. So we search for `chu`; no match.
    events.type('u');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        Canada
      ❯ China
        United States

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('backspace');
    events.type('u');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
        Canada
        China
      ❯ United States

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    vi.runAllTimers();
    await expect(answer).resolves.toEqual('US');
  });

  it('searches through styled choice names', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a recipe',
      choices: [
        { name: '\u001B[1mCarbonara\u001B[22m', value: 'carbonara' },
        { name: '\u001B[1mMargherita\u001B[22m', value: 'pizza' },
        { name: '\u001B[1mSalad\u001B[22m', value: 'salad' },
      ],
    });

    events.type('sal');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a recipe
        Carbonara
        Margherita
      ❯ Salad

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('salad');
  });

  it('searches through canonically equivalent choice names', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a pastry',
      choices: [
        { name: 'Eclair', value: 'plain' },
        // Composed form: the accent is a single code point.
        { name: '\u00C9clair', value: 'accented' },
        { name: 'Tea', value: 'tea' },
      ],
    });

    // Decomposed form, as some terminals send it: 'e' + combining accent.
    events.type('e\u0301');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a pastry
        Eclair
      ❯ \u00C9clair
        Tea

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('accented');

    // And the other way around: a decomposed name, a composed search term.
    const second = await render(select, {
      message: 'Select a pastry',
      choices: [
        { name: 'Eclair', value: 'plain' },
        { name: 'E\u0301clair', value: 'accented' },
      ],
    });

    second.events.type('\u00E9');
    second.events.keypress('enter');
    await expect(second.answer).resolves.toEqual('accented');
  });

  it.each(['left', 'right', 'home', 'end', 'pageup', 'pagedown', 'delete', 'escape'])(
    'keeps the cursor in place when pressing %s',
    async (key) => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { name: 'Canada', value: 'CA' },
          { name: 'China', value: 'ZH' },
          { name: 'United States', value: 'US' },
        ],
      });

      events.keypress('down');
      events.keypress('down');
      events.keypress(key);
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
          Canada
          China
        ❯ United States

        ↑↓ navigate • ⏎ select"
      `);

      events.keypress('enter');
      await expect(answer).resolves.toEqual('US');
    },
  );

  describe('theme: keysHelpTip', () => {
    const scrollTip = '↑↓ navigate • ⏎ select';

    it('keysHelpTip: show help by default', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: numberedChoices,
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ 1
          2
          3
          4
          5
          6
          7

        ↑↓ navigate • ⏎ select"
      `);
      expect(getScreen()).toContain(scrollTip);

      events.keypress('down');
      events.keypress('enter');
      await expect(answer).resolves.toEqual(2);
      expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 2"');
    });

    it('keysHelpTip: hide help when returning undefined', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: numberedChoices,
        theme: {
          style: {
            keysHelpTip: () => {},
          },
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ 1
          2
          3
          4
          5
          6
          7"
      `);
      expect(getScreen()).not.toContain(scrollTip);

      events.keypress('down');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
          1
        ❯ 2
          3
          4
          5
          6
          7"
      `);
      expect(getScreen()).not.toContain(scrollTip);

      events.keypress('enter');
      await expect(answer).resolves.toEqual(2);
      expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 2"');
    });

    it('keysHelpTip: custom help text', async () => {
      const customHelpText = 'Utilisez les flèches pour révéler plus de choix';
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: numberedChoices,
        theme: {
          style: {
            keysHelpTip: () => customHelpText,
          },
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ 1
          2
          3
          4
          5
          6
          7

        Utilisez les flèches pour révéler plus de choix"
      `);
      expect(getScreen()).toContain(customHelpText);

      events.keypress('down');
      events.keypress('enter');
      await expect(answer).resolves.toEqual(2);
      expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 2"');
    });
  });

  it('Displays the element index', async () => {
    const { answer, events, getScreen } = await render(select, {
      message: 'Select a number',
      choices: numberedChoices,
      theme: { indexMode: 'number' },
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯ 1. 1
        2. 2
        3. 3
        4. 4
        5. 5
        6. 6
        7. 7

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
  });

  describe('numeric selection with separators', () => {
    it('selects the correct item when separators are in the middle', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
          new Separator(),
          { value: 3, name: 'Three' },
          { value: 4, name: 'Four' },
          new Separator('---'),
          { value: 5, name: 'Five' },
          { value: 6, name: 'Six' },
        ],
        theme: {
          indexMode: 'number',
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ 1. One
          2. Two
         ──────────────
          3. Three
          4. Four
         ---
          5. Five

        ↑↓ navigate • ⏎ select"
      `);

      events.type('5');
      expect(getScreen()).toContain('❯ 5. Five');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(5);
    });

    it('selects the correct item when separators are at the beginning', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          new Separator(),
          new Separator('---'),
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
          { value: 3, name: 'Three' },
          { value: 4, name: 'Four' },
        ],
        theme: {
          indexMode: 'number',
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ──────────────
         ---
        ❯ 1. One
          2. Two
          3. Three
          4. Four

        ↑↓ navigate • ⏎ select"
      `);

      // Type '3' to select the 3rd selectable item (which is 'Three')
      events.type('3');

      expect(getScreen()).toContain('❯ 3. Three');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(3);
    });
  });

  describe('keybindings', () => {
    it('keeps number keys jumping to the nth choice with vim keybindings', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: numberedChoices,
        theme: {
          keybindings: ['vim'],
        },
      });

      // A digit is a direct jump to the nth choice, not a vim motion count.
      events.keypress('4');
      expect(getScreen()).toContain('❯ 4');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(4);
    });

    it.each([
      { stray: 'h', digits: ['4'], expected: 4 },
      { stray: 'l', digits: ['4'], expected: 4 },
      { stray: 'h', digits: ['1', '2'], expected: 12 },
    ])(
      'jumps to choice $expected after pressing $stray with vim keybindings',
      async ({ stray, digits, expected }) => {
        const { answer, events, getScreen } = await render(select, {
          message: 'Select a number',
          choices: numberedChoices,
          theme: {
            keybindings: ['vim'],
          },
        });

        events.keypress(stray);
        for (const digit of digits) events.keypress(digit);
        expect(getScreen()).toContain(`❯ ${expected}\n`);

        events.keypress('enter');
        await expect(answer).resolves.toEqual(expected);
      },
    );

    it('supports vim bindings when vim is in the keybindings array', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          new Separator(),
          new Separator('---'),
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
          { value: 3, name: 'Three' },
          { value: 4, name: 'Four' },
        ],
        theme: {
          indexMode: 'number',
          keybindings: ['vim'],
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ──────────────
         ---
        ❯ 1. One
          2. Two
          3. Three
          4. Four

        ↑↓ navigate • ⏎ select • gg/G first/last"
      `);

      // Vim bindings
      events.keypress('j');
      expect(getScreen()).toContain('❯ 2. Two');
      events.keypress('k');
      expect(getScreen()).toContain('❯ 1. One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(1);
    });

    it('supports emacs bindings when emacs is in the keybindings array', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          new Separator(),
          new Separator('---'),
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
          { value: 3, name: 'Three' },
          { value: 4, name: 'Four' },
        ],
        theme: {
          indexMode: 'number',
          keybindings: ['emacs'],
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ──────────────
         ---
        ❯ 1. One
          2. Two
          3. Three
          4. Four

        ↑↓ navigate • ⏎ select"
      `);

      // Emacs bindings
      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯ 2. Two');
      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯ 1. One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(1);
    });

    it('supports both vim and emacs bindings when both are in the keybindings array', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          new Separator(),
          new Separator('---'),
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
          { value: 3, name: 'Three' },
          { value: 4, name: 'Four' },
        ],
        theme: {
          indexMode: 'number',
          keybindings: ['vim', 'emacs'],
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ──────────────
         ---
        ❯ 1. One
          2. Two
          3. Three
          4. Four

        ↑↓ navigate • ⏎ select • gg/G first/last"
      `);

      // Vim bindings
      events.keypress('j');
      expect(getScreen()).toContain('❯ 2. Two');
      events.keypress('k');
      expect(getScreen()).toContain('❯ 1. One');

      // Emacs bindings
      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯ 2. Two');
      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯ 1. One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(1);
    });

    it('uses keybindings from INQUIRER_KEYBINDINGS by default', async () => {
      vi.stubEnv('INQUIRER_KEYBINDINGS', 'vim,emacs');
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
        ],
      });

      events.keypress('j');
      expect(getScreen()).toContain('❯ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯ One');

      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯ Two');

      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(1);
    });

    it('lets theme keybindings override INQUIRER_KEYBINDINGS', async () => {
      vi.stubEnv('INQUIRER_KEYBINDINGS', 'vim');
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
        ],
        theme: {
          keybindings: [],
        },
      });

      events.keypress('j');
      expect(getScreen()).toContain('❯ One');

      events.keypress('down');
      expect(getScreen()).toContain('❯ Two');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(2);
    });

    it('disables the search feature when vim keybindings are enabled', async () => {
      vi.useFakeTimers();
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { name: 'Canada', value: 'CA' },
          { name: 'China', value: 'ZH' },
          { name: 'United States', value: 'US' },
        ],
        theme: {
          keybindings: ['vim'],
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ Canada
          China
          United States

        ↑↓ navigate • ⏎ select • gg/G first/last"
      `);

      // No-op since search is disabled when vim bindings are enabled
      events.type('China');

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ Canada
          China
          United States

        ↑↓ navigate • ⏎ select • gg/G first/last"
      `);

      events.keypress('enter');
      vi.runAllTimers();
      await expect(answer).resolves.toEqual('CA');
    });

    it('keeps search feature enabled when only emacs keybindings are enabled', async () => {
      vi.useFakeTimers();
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { name: 'Canada', value: 'CA' },
          { name: 'China', value: 'ZH' },
          { name: 'United States', value: 'US' },
        ],
        theme: {
          keybindings: ['emacs'],
        },
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯ Canada
          China
          United States

        ↑↓ navigate • ⏎ select"
      `);

      // Search still works with emacs bindings
      events.type('ch');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
          Canada
        ❯ China
          United States

        ↑↓ navigate • ⏎ select"
      `);

      events.keypress('enter');
      vi.runAllTimers();
      await expect(answer).resolves.toEqual('ZH');
    });

    it('keeps search feature enabled when INQUIRER_KEYBINDINGS is set to emacs', async () => {
      vi.useFakeTimers();
      vi.stubEnv('INQUIRER_KEYBINDINGS', 'emacs');
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { name: 'Canada', value: 'CA' },
          { name: 'China', value: 'ZH' },
          { name: 'United States', value: 'US' },
        ],
      });

      events.type('ch');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
          Canada
        ❯ China
          United States

        ↑↓ navigate • ⏎ select"
      `);

      events.keypress('enter');
      vi.runAllTimers();
      await expect(answer).resolves.toEqual('ZH');
    });

    it.each([
      { motion: 'G', keys: ['G'], note: 'last', lands: '❯ Four', answer: 4 },
      { motion: 'gg', keys: ['G', 'g', 'g'], note: 'first', lands: '❯ One', answer: 1 },
    ])(
      'vim $motion jumps to the $note selectable choice, skipping separators and disabled choices',
      async ({ keys, lands, answer: picked }) => {
        const { answer, events, getScreen } = await render(select, {
          message: 'Select a number',
          choices: [
            new Separator(),
            { value: 0, name: 'Zero', disabled: true },
            { value: 1, name: 'One' },
            { value: 2, name: 'Two' },
            new Separator('---'),
            { value: 3, name: 'Three' },
            { value: 4, name: 'Four' },
            { value: 5, name: 'Five', disabled: true },
            new Separator(),
          ],
          theme: {
            keybindings: ['vim'],
          },
        });

        expect(getScreen()).toContain('❯ One');

        for (const key of keys) {
          events.keypress(key);
        }
        expect(getScreen()).toContain(lands);

        events.keypress('enter');
        await expect(answer).resolves.toEqual(picked);
      },
    );

    it('cancels a pending vim g when another key arrives, without a timeout', async () => {
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a number',
        choices: [
          { value: 1, name: 'One' },
          { value: 2, name: 'Two' },
          { value: 3, name: 'Three' },
          { value: 4, name: 'Four' },
        ],
        theme: {
          keybindings: ['vim'],
        },
      });

      events.keypress('G');
      expect(getScreen()).toContain('❯ Four');

      // An unrelated key between the two g presses cancels the sequence:
      // the following g starts a new one instead of completing gg.
      events.keypress('g');
      events.keypress('x');
      events.keypress('g');
      expect(getScreen()).toContain('❯ Four');

      events.keypress('g');
      expect(getScreen()).toContain('❯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(1);
    });

    it('does not trigger vim gg or G when vim keybindings are not enabled', async () => {
      vi.useFakeTimers();
      const { answer, events, getScreen } = await render(select, {
        message: 'Select a fruit',
        choices: [
          { value: 'apple', name: 'Apple' },
          { value: 'grape', name: 'Grape' },
          { value: 'mango', name: 'Mango' },
        ],
      });

      // Without vim keybindings, G acts as normal type-to-search (matches Grape, not Mango)
      events.keypress('G');
      expect(getScreen()).toContain('❯ Grape');

      events.keypress('enter');
      vi.runAllTimers();
      await expect(answer).resolves.toEqual('grape');
    });
  });

  describe('type inference', () => {
    it('infers string type when choices is string[]', async () => {
      const { answer, events } = await render(select, {
        message: 'Select one',
        choices: ['Option A', 'Option B', 'Option C'],
      });

      // This test verifies that the return type is properly inferred as string
      // when string[] is passed as choices (issue #1929)
      expectTypeOf(answer).resolves.toExtend<string>();

      events.keypress('enter');
      await expect(answer).resolves.toEqual('Option A');
    });

    it('infers Value type when choices is Choice<Value>[]', async () => {
      const { answer, events } = await render(select, {
        message: 'Select a number',
        choices: [{ value: 1 }, { value: 2 }, { value: 3 }],
      });

      expectTypeOf(answer).resolves.toExtend<number>();

      events.keypress('enter');
      await expect(answer).resolves.toEqual(1);
    });

    it('preserves string literal union when called directly with inline choices', async () => {
      const abortController = new AbortController();
      abortController.abort();
      const answer = select(
        { message: 'Select one', choices: ['1', '2'] },
        { signal: abortController.signal },
      );

      expectTypeOf(answer).resolves.toEqualTypeOf<'1' | '2'>();
      await expect(answer).rejects.toThrow();
    });
  });
});
