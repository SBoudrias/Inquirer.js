import { afterEach, describe, it, expect, expectTypeOf, vi } from 'vitest';
import { render } from '@inquirer/testing';
import { ValidationError } from '@inquirer/core';
import checkbox, { Separator } from './src/index.ts';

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
];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('checkbox prompt', () => {
  it('use arrow keys to select an option', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('down');
    events.keypress('space');
    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 1
       ◉ 2
      ❯◉ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([2, 3]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 2, 3"');
  });

  it('works with string choices', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: ['Option A', 'Option B', 'Option C'],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ Option A
       ◯ Option B
       ◯ Option C

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ Option A
      ❯◉ Option B
       ◯ Option C

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['Option B']);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a number Option B"`);
  });

  it('does not scroll up beyond first item when not looping', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('up');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◉ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([1]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 1"');
  });

  it('does not scroll up beyond first selectable item when not looping', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: [new Separator(), ...numberedChoices],
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ──────────────
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('up');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ──────────────
      ❯◉ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([1]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 1"');
  });

  it('does not scroll down beyond last option when not looping', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    numberedChoices.forEach(() => events.keypress('down'));
    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 6
       ◯ 7
       ◯ 8
       ◯ 9
       ◯ 10
       ◯ 11
      ❯◉ 12

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([12]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 12"');
  });

  it('does not scroll down beyond last selectable option when not looping', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: [...numberedChoices, new Separator()],
      loop: false,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    numberedChoices.forEach(() => events.keypress('down'));
    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 7
       ◯ 8
       ◯ 9
       ◯ 10
       ◯ 11
      ❯◉ 12
       ──────────────

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([12]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 12"');
  });

  it('use number key to select an option', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.keypress('4');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 1
       ◯ 2
       ◯ 3
      ❯◉ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([4]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 4"');
  });

  it('allow preselecting an option', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: [{ value: 1 }, { value: 2, checked: true }],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◉ 2

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([2]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 2"');
  });

  it('allow preselecting and changing that selection', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: [{ value: 1 }, { value: 2, checked: true }],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◉ 2

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('space');
    events.keypress('down');
    events.keypress('space');

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◉ 1
      ❯◯ 2

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([1]);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a number 1"');
  });

  it('allow setting a smaller page size', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 2,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('allow setting a bigger page size', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 10,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7
       ◯ 8
       ◯ 9
       ◯ 10

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('cycles through options', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      pageSize: 2,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('up');
    events.keypress('space');
    events.keypress('up');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 10
      ❯◉ 11

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([11, 12]);
  });

  it('skips disabled options by arrow keys', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯◯ Ham
       - Pineapple (disabled)
       ◯ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    // Down skips disabled Pineapple and lands directly on Pepperoni
    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
       ◯ Ham
       - Pineapple (disabled)
      ❯◉ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['pepperoni']);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');
  });

  it('includes disabled+checked choice in the answer', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true, checked: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['pineapple']);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pineapple"');
  });

  it('renders disabled+checked choice with checked icon', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true, checked: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯◯ Ham
       ◎ Pineapple (disabled)
       ◯ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await answer;
  });

  it('excludes disabled+unchecked choice from the answer', async () => {
    const { answer, events } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(['ham']);
  });

  it('cannot toggle a disabled+checked choice', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true, checked: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    // Number key targeting disabled+checked Pineapple shows error and leaves it checked
    events.keypress('2');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯◯ Ham
       ◎ Pineapple (disabled)
       ◯ Pepperoni

      > This option is disabled and cannot be toggled.
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['pineapple']);
  });

  it('shows the disabled error when a number key lands on a disabled choice', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        { name: 'Pineapple', value: 'pineapple', disabled: true },
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯◯ Ham
       - Pineapple (disabled)
       ◯ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    // Pressing 2 targets the disabled Pineapple; the same error the space
    // key shows appears, and the cursor and selection are left untouched.
    events.keypress('2');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯◯ Ham
       - Pineapple (disabled)
       ◯ Pepperoni

      > This option is disabled and cannot be toggled.
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    // A number key landing on a selectable choice clears the error.
    events.keypress('3');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
       ◯ Ham
       - Pineapple (disabled)
      ❯◉ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['pepperoni']);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');
  });

  it('skip separator by arrow keys', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a topping',
      choices: [
        { name: 'Ham', value: 'ham' },
        new Separator(),
        { name: 'Pepperoni', value: 'pepperoni' },
      ],
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
      ❯◯ Ham
       ──────────────
       ◯ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a topping
       ◯ Ham
       ──────────────
      ❯◉ Pepperoni

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['pepperoni']);
    expect(getScreen()).toMatchInlineSnapshot('"✔ Select a topping Pepperoni"');
  });

  it('allow select all', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.keypress('4');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 1
       ◯ 2
       ◯ 3
      ❯◉ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('a');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◉ 1
       ◉ 2
       ◉ 3
      ❯◉ 4
       ◉ 5
       ◉ 6
       ◉ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('a');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 1
       ◯ 2
       ◯ 3
      ❯◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('a');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(numberedChoices.map(({ value }) => value));
  });

  it('allow deselect all', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    events.keypress('4');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 1
       ◯ 2
       ◯ 3
      ❯◉ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('a');
    events.keypress('a');
    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('allow inverting selection', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
    });

    const unselect = [2, 4, 6, 7, 8, 11];
    unselect.forEach((value) => {
      events.keypress(String(value));
    });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 5
       ◉ 6
       ◉ 7
      ❯◉ 8
       ◯ 9
       ◯ 10
       ◯ 11

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('i');
    events.keypress('enter');
    await expect(answer).resolves.not.toContain(unselect);
  });

  it('throws if all choices are disabled', async () => {
    const { answer } = await render(checkbox, {
      message: 'Select a number',
      choices: [
        { value: 1, disabled: true },
        { value: 2, disabled: true },
      ],
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [checkbox prompt] No selectable choices. All choices are disabled.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws if all choices are separators', async () => {
    const { answer } = await render(checkbox, {
      message: 'Select a number',
      choices: [new Separator(), new Separator()],
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [checkbox prompt] No selectable choices. All choices are disabled.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it('shows validation message if user did not select any choice', async () => {
    const { answer, events, getScreen, nextRender } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      required: true,
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      > At least one choice must be selected
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◉ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([1]);
  });

  it('does not validate an empty selection when a choice is required', async () => {
    const validate = vi.fn(
      (choices: ReadonlyArray<{ value: string }>) => choices[0]!.value === 'ham',
    );
    const { answer, events, getScreen, nextRender } = await render(checkbox, {
      message: 'Pick toppings',
      choices: ['ham', 'olives'],
      required: true,
      validate,
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Pick toppings
      ❯◯ ham
       ◯ olives

      > At least one choice must be selected
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);
    expect(validate).not.toHaveBeenCalled();

    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(['ham']);
  });

  it('ignores keypresses while validation is pending', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const validate = vi.fn(() => validation);
    const { answer, events, getScreen, nextRender } = await render(checkbox, {
      message: 'Select packages',
      choices: ['alpha', 'beta'],
      validate,
    });

    events.keypress('space');
    events.keypress('enter');
    await nextRender();

    // While validation is pending, the prompt shows its loading state.
    vi.advanceTimersByTime(380);
    expect(getScreen()).toMatchInlineSnapshot(`
      "⠋ Select packages
      ❯◉ alpha
       ◯ beta

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    // None of these keypresses change the selection or trigger another
    // validation while one is already pending.
    events.keypress('down');
    events.keypress('space');
    events.keypress('a');
    events.keypress('i');
    events.keypress('2');
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "⠋ Select packages
      ❯◉ alpha
       ◯ beta

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    vi.useRealTimers();
    resolveValidation(true);

    await expect(answer).resolves.toEqual(['alpha']);
    expect(validate).toHaveBeenCalledOnce();
  });

  it('keeps the submitted answer when keys are pressed while validation is pending', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Pick modules',
      choices: ['parser', 'writer'],
      validate: () => validation,
    });

    events.keypress('space');
    events.keypress('enter');
    events.keypress('down');
    events.keypress('space');
    resolveValidation(true);

    await expect(answer).resolves.toEqual(['parser']);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Pick modules parser"`);
  });

  it('allows selecting a choice after a pending validation rejects an empty selection', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const validate = vi.fn().mockReturnValueOnce(validation).mockReturnValueOnce(true);
    const { answer, events, getScreen, nextRender } = await render(checkbox, {
      message: 'Pick modules',
      choices: ['parser', { value: 'locked', disabled: true }],
      validate,
    });

    events.keypress('enter');
    // Ignored while validation is pending
    events.keypress('space');
    resolveValidation(false);
    await nextRender();

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Pick modules
      ❯◯ parser
       - locked (disabled)

      > You must select a valid value
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(['parser']);
  });

  it('includes disabled checked choices while validation is pending', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const validate = vi.fn(() => validation);
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Pick modules',
      choices: [
        { value: 'locked', disabled: true, checked: true },
        { value: 'parser', checked: true },
      ],
      required: true,
      validate,
    });

    events.keypress('enter');
    resolveValidation(true);

    await expect(answer).resolves.toEqual(['locked', 'parser']);
    expect(validate).toHaveBeenCalledWith([
      expect.objectContaining({ value: 'locked', disabled: true, checked: true }),
      expect.objectContaining({ value: 'parser', checked: true }),
    ]);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Pick modules locked, parser"`);
  });

  it('can abort while validation is pending', async () => {
    const controller = new AbortController();
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const { answer, events } = await render(
      checkbox,
      { message: 'Pick modules', choices: ['parser'], validate: () => validation },
      { signal: controller.signal },
    );

    events.keypress('space');
    events.keypress('enter');
    const rejected = expect(answer).rejects.toThrow();
    controller.abort();
    await rejected;
    resolveValidation(true);
  });

  it('allows changing the selection after a pending validation fails', async () => {
    const { promise: validation, resolve: resolveValidation } = Promise.withResolvers<
      boolean | string
    >();
    const validate = vi.fn().mockReturnValueOnce(validation).mockReturnValueOnce(true);
    const { answer, events, nextRender } = await render(checkbox, {
      message: 'Select packages',
      choices: ['alpha', 'beta'],
      validate,
    });

    events.keypress('space');
    events.keypress('enter');
    resolveValidation('Choose beta instead');
    await nextRender();

    events.keypress('space');
    events.keypress('down');
    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(['beta']);
    expect(validate).toHaveBeenCalledTimes(2);
  });

  it('shows description of the highlighted choice', async () => {
    const choices = [
      { value: 'Stark', description: 'Winter is coming' },
      { value: 'Lannister', description: 'Hear me roar' },
      { value: 'Targaryen', description: 'Fire and blood' },
    ];

    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a family',
      choices,
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
      ❯◯ Stark
       ◯ Lannister
       ◯ Targaryen

      Winter is coming
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
       ◯ Stark
      ❯◯ Lannister
       ◯ Targaryen

      Hear me roar
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('space');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
       ◯ Stark
      ❯◉ Lannister
       ◯ Targaryen

      Hear me roar
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['Lannister']);
  });

  it('uses custom validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      validate: (items: ReadonlyArray<unknown>) => {
        if (items.length !== 1) {
          return 'Please select only one choice';
        }
        return true;
      },
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      > Please select only one choice
      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toEqual([1]);
  });

  describe('theme: icon', () => {
    it('checked/unchecked', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select a number',
        choices: numberedChoices,
        theme: {
          icon: {
            checked: '√',
            unchecked: 'x',
          },
        },
      });
      events.keypress('space');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯√ 1
         x 2
         x 3
         x 4
         x 5
         x 6
         x 7

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);
      events.keypress('enter');
      await answer;
    });

    it('cursor', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select a number',
        choices: numberedChoices,
        theme: {
          icon: {
            cursor: '>',
          },
        },
      });
      events.keypress('space');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        >◉ 1
         ◯ 2
         ◯ 3
         ◯ 4
         ◯ 5
         ◯ 6
         ◯ 7

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);
      events.keypress('enter');
      await answer;
    });
  });

  describe('theme: style.renderSelectedChoices', () => {
    it('renderSelectedChoices', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select your favourite number.',
        choices: numberedChoices,
        theme: {
          style: {
            renderSelectedChoices: (selected: { value: number }[]) => {
              if (selected.length > 1) {
                return `You have selected ${selected[0]!.value} and ${selected.length - 1} more.`;
              }
              return `You have selected ${selected
                .slice(0, 1)
                .map((c) => c.value)
                .join(', ')}.`;
            },
          },
        },
      });

      events.keypress('space');
      events.keypress('down');
      events.keypress('space');
      events.keypress('down');
      events.keypress('space');
      events.keypress('enter');

      await answer;
      expect(getScreen()).toMatchInlineSnapshot(
        '"✔ Select your favourite number. You have selected 1 and 2 more."',
      );
    });

    it('allow customizing short names after selection', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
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
        ❯◯ 2cc9e311 (HEAD -> main) Fix(inquirer): Ensure no mutation of the question
         ◯ 3272b94a (origin/main) Fix(inquirer): Fix close method not required
         ◯ e4e10545 Chore(dev-deps): Bump dev-deps

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);

      events.keypress('space');
      events.keypress('down');
      events.keypress('space');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a commit
         ◉ 2cc9e311 (HEAD -> main) Fix(inquirer): Ensure no mutation of the question
        ❯◉ 3272b94a (origin/main) Fix(inquirer): Fix close method not required
         ◯ e4e10545 Chore(dev-deps): Bump dev-deps

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['2cc9e311', '3272b94a']);
      expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a commit 2cc9e311, 3272b94a"`);
    });

    it('using allChoices parameter', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select your favourite number.',
        choices: numberedChoices,
        theme: {
          style: {
            renderSelectedChoices: (
              selected: { value: number }[],
              all: ({ value: number } | Separator)[],
            ) => `You have selected ${selected.length} out of ${all.length} options.`,
          },
        },
      });

      events.keypress('space');
      events.keypress('down');
      events.keypress('down');
      events.keypress('space');
      events.keypress('enter');

      await answer;
      expect(getScreen()).toMatchInlineSnapshot(
        '"✔ Select your favourite number. You have selected 2 out of 12 options."',
      );
    });

    it('passes isolated, cloneable choice data to validate and renderSelectedChoices without separators', async () => {
      let clonedFromValidate: unknown;
      let includesSelected = false;
      let totalChoices = 0;

      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Pick items',
        choices: [new Separator(), 'a', 'b'],
        validate: (selected: ReadonlyArray<{ value: string; short: string }>) => {
          clonedFromValidate = structuredClone(selected);
          // Mutating the delivered choice inside validate must not affect the prompt.
          selected[0]!.short = 'tampered';
          return true;
        },
        theme: {
          style: {
            renderSelectedChoices: (
              selected: ReadonlyArray<{ value: string; short: string }>,
              all: ReadonlyArray<{ value: string; short: string }>,
            ) => {
              includesSelected = all.includes(selected[0]!);
              totalChoices = all.length;
              return `${selected.map((c) => c.short).join(', ')} (${selected.length}/${all.length})`;
            },
          },
        },
      });

      events.keypress('space');
      events.keypress('enter');
      await expect(answer).resolves.toEqual(['a']);

      expect(clonedFromValidate).toEqual([
        {
          value: 'a',
          name: 'a',
          short: 'a',
          checkedName: 'a',
          disabled: false,
          checked: true,
        },
      ]);
      expect(totalChoices).toBe(2);
      expect(includesSelected).toBe(true);
      expect(getScreen()).toContain('a (1/2)');
    });
  });

  describe('theme: keysHelpTip', () => {
    const scrollTip = '↑↓ navigate • space select • a all • i invert • ⏎ submit';

    it('keysHelpTip: show help by default', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select a number',
        choices: numberedChoices,
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
        ❯◯ 1
         ◯ 2
         ◯ 3
         ◯ 4
         ◯ 5
         ◯ 6
         ◯ 7

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);
      expect(getScreen()).toContain(scrollTip);

      events.keypress('down');
      events.keypress('space');
      events.keypress('enter');
      await expect(answer).resolves.toEqual([2]);
      expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a number 2"`);
    });

    it('keysHelpTip: hide help when returning undefined', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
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
        ❯◯ 1
         ◯ 2
         ◯ 3
         ◯ 4
         ◯ 5
         ◯ 6
         ◯ 7"
      `);
      expect(getScreen()).not.toContain(scrollTip);

      events.keypress('down');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ◯ 1
        ❯◯ 2
         ◯ 3
         ◯ 4
         ◯ 5
         ◯ 6
         ◯ 7"
      `);
      expect(getScreen()).not.toContain(scrollTip);

      events.keypress('space');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ◯ 1
        ❯◉ 2
         ◯ 3
         ◯ 4
         ◯ 5
         ◯ 6
         ◯ 7"
      `);
      expect(getScreen()).not.toContain(scrollTip);

      events.keypress('enter');
      await expect(answer).resolves.toEqual([2]);
      expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a number 2"`);
    });

    it('keysHelpTip: custom help text', async () => {
      const customHelpText = 'Pulse <space> para seleccionar, y <enter> para continuar';
      const { answer, events, getScreen } = await render(checkbox, {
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
        ❯◯ 1
         ◯ 2
         ◯ 3
         ◯ 4
         ◯ 5
         ◯ 6
         ◯ 7

        Pulse <space> para seleccionar, y <enter> para continuar"
      `);
      expect(getScreen()).toContain(customHelpText);

      events.keypress('down');
      events.keypress('space');
      events.keypress('enter');
      await expect(answer).resolves.toEqual([2]);
      expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a number 2"`);
    });
  });

  describe('shortcuts', () => {
    it('allow select all with customized key', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select a number',
        choices: numberedChoices,
        shortcuts: {
          all: 'b',
        },
      });

      events.keypress('4');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ◯ 1
         ◯ 2
         ◯ 3
        ❯◉ 4
         ◯ 5
         ◯ 6
         ◯ 7

        ↑↓ navigate • space select • b all • i invert • ⏎ submit"
      `);

      events.keypress('b');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ◉ 1
         ◉ 2
         ◉ 3
        ❯◉ 4
         ◉ 5
         ◉ 6
         ◉ 7

        ↑↓ navigate • space select • b all • i invert • ⏎ submit"
      `);

      events.keypress('b');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select a number
         ◯ 1
         ◯ 2
         ◯ 3
        ❯◯ 4
         ◯ 5
         ◯ 6
         ◯ 7

        ↑↓ navigate • space select • b all • i invert • ⏎ submit"
      `);

      events.keypress('b');
      events.keypress('enter');
      await expect(answer).resolves.toEqual(numberedChoices.map(({ value }) => value));
    });
  });

  it('allow inverting selection with customized key', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      shortcuts: {
        invert: 'j',
      },
    });

    const unselect = [2, 4, 6, 7, 8, 11];
    unselect.forEach((value) => {
      events.keypress(String(value));
    });
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a number
       ◯ 5
       ◉ 6
       ◉ 7
      ❯◉ 8
       ◯ 9
       ◯ 10
       ◯ 11

      ↑↓ navigate • space select • a all • j invert • ⏎ submit"
    `);

    events.keypress('j');
    events.keypress('enter');
    await expect(answer).resolves.not.toContain(unselect);
  });

  it('disable `all` and `invert` keys', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select a number',
      choices: numberedChoices,
      shortcuts: {
        all: null,
        invert: null,
      },
    });

    // All options are deselected and should not change if default shortcuts are pressed
    const expectedScreen = getScreen();
    expect(expectedScreen).toMatchInlineSnapshot(`
      "? Select a number
      ❯◯ 1
       ◯ 2
       ◯ 3
       ◯ 4
       ◯ 5
       ◯ 6
       ◯ 7

      ↑↓ navigate • space select • ⏎ submit"
    `);

    events.keypress('a');
    expect(getScreen()).toBe(expectedScreen);

    events.keypress('i');
    expect(getScreen()).toBe(expectedScreen);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('reads a shortcut as a string chord, and a plain letter is not the chord', async () => {
    // #2677: a shortcut written `ctrl+a` must not fire on a plain `a` (and the
    // other way around: `a` must not fire on ctrl+a).
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'ctrl+a', invert: 'i' },
    });

    expect(getScreen()).toContain(
      '↑↓ navigate • space select • ctrl+a all • i invert • ⏎ submit',
    );

    events.keypress('a');
    expect(getScreen()).toContain('❯◯ one');
    expect(getScreen()).not.toContain('◉');

    events.keypress({ name: 'a', ctrl: true });
    expect(getScreen()).toContain('◉ one');
    expect(getScreen()).toContain('◉ two');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['one', 'two']);
  });

  it('takes the shortcut from the theme slice, with config.shortcuts winning', async () => {
    const fromTheme = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      theme: { shortcuts: { all: 'ctrl+a' } },
    });

    expect(fromTheme.getScreen()).toContain('ctrl+a all • i invert');
    fromTheme.events.keypress({ name: 'a', ctrl: true });
    expect(fromTheme.getScreen()).toContain('◉ one');
    fromTheme.events.keypress('enter');
    await expect(fromTheme.answer).resolves.toEqual(['one', 'two']);

    const fromConfig = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'ctrl+b' },
      theme: { shortcuts: { all: 'ctrl+a' } },
    });

    expect(fromConfig.getScreen()).toContain('ctrl+b all');
    expect(fromConfig.getScreen()).not.toContain('ctrl+a');
    fromConfig.events.keypress({ name: 'b', ctrl: true });
    expect(fromConfig.getScreen()).toContain('◉ one');
    fromConfig.events.keypress('enter');
    await expect(fromConfig.answer).resolves.toEqual(['one', 'two']);
  });

  it('writes a shortcut in the object form too', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      theme: { shortcuts: { invert: { name: 'o', ctrl: true } } },
    });

    expect(getScreen()).toContain('a all • ctrl+o invert');

    events.keypress('o');
    expect(getScreen()).not.toContain('◉');

    events.keypress({ name: 'o', ctrl: true });
    expect(getScreen()).toContain('◉ one');
    expect(getScreen()).toContain('◉ two');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['one', 'two']);
  });

  it('turns one shortcut off with null in the theme slice', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      theme: { shortcuts: { invert: null } },
    });

    expect(getScreen()).toContain('a all • ⏎ submit');
    expect(getScreen()).not.toContain('invert');

    events.keypress('i');
    expect(getScreen()).not.toContain('◉');

    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('refuses two actions on the same key, naming both', async () => {
    const { answer } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'x', invert: 'x' },
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [checkbox prompt] The "all" and "invert" shortcuts are both "x". Give each action its own key.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses shortcuts that fire on the same key, even printed differently', async () => {
    // `{ shift: 'any' }` matches `shift+tab` too, so `invert` could never fire:
    // the two collide, and the error prints each the way a user writes it.
    const { answer } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: { name: 'tab', shift: 'any' }, invert: 'shift+tab' },
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [checkbox prompt] The "all" and "invert" shortcuts collide: "tab" and "shift+tab" share a keypress. Give each action its own key.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it('keeps a plain letter and its shifted one apart', async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'a', invert: 'A' },
    });

    // Both modifiers are strict: `a` is the plain letter and `A` is shift+a,
    // so the two shortcuts are distinct keys.
    expect(getScreen()).toContain('a all • A invert');

    events.keypress('a');
    expect(getScreen()).toContain('❯◉ one');
    expect(getScreen()).toContain('◉ two');

    events.keypress('A');
    expect(getScreen()).toContain('❯◯ one');
    expect(getScreen()).toContain('◯ two');

    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('refuses a chord no terminal can send, with the reason', async () => {
    const { answer } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'ctrl+i' },
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [@inquirer/core] "ctrl+i" can never fire as a shortcut: the terminal sends the same byte as tab.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it("drops a shortcut the prompt's own keys shadow, with its help line", async () => {
    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'space' },
    });

    // Space is the prompt's own key: it wins, and the line does not advertise
    // a shortcut that can never run.
    expect(getScreen()).toContain('space select • i invert • ⏎ submit');
    expect(getScreen()).not.toContain('space all');

    events.keypress('space');
    expect(getScreen()).toContain('❯◉ one');
    expect(getScreen()).toContain('◯ two');

    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });

  it('refuses a shortcut on Enter, which submits', async () => {
    const { answer } = await render(checkbox, {
      message: 'Select items',
      choices: ['one', 'two'],
      shortcuts: { all: 'enter' },
    });

    await expect(answer).rejects.toThrowErrorMatchingInlineSnapshot(
      `[ValidationError: [@inquirer/core] "⏎" can never fire as a shortcut: the prompt reads enter to submit.]`,
    );
    await expect(answer).rejects.toBeInstanceOf(ValidationError);
  });

  it.each(['a', 'i', '1'])(
    'clears the required error when toggling with the %s shortcut',
    async (key) => {
      const { answer, events, nextRender, getScreen } = await render(checkbox, {
        message: 'Pick modules',
        choices: ['parser', 'lexer'],
        required: true,
      });

      events.keypress('enter');
      await nextRender();
      expect(getScreen()).toContain('At least one choice must be selected');

      events.keypress(key);
      expect(getScreen()).not.toContain('At least one choice must be selected');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(
        key === '1' ? ['parser'] : ['parser', 'lexer'],
      );
    },
  );

  it('clears a validation error when toggling with a shortcut', async () => {
    let attempts = 0;
    const { answer, events, nextRender, getScreen } = await render(checkbox, {
      message: 'Pick modules',
      choices: ['parser', 'lexer'],
      validate: () => ++attempts > 1 || 'Pick at least two modules',
    });

    events.keypress('1');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Pick at least two modules');

    events.keypress('a');
    expect(getScreen()).not.toContain('Pick at least two modules');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(['parser', 'lexer']);
  });

  describe('numeric selection with separators', () => {
    it('toggles the correct item when separators are in the middle', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
          new Separator(),
          { value: 'three', name: 'Three' },
          { value: 'four', name: 'Four' },
          new Separator('---'),
          { value: 'five', name: 'Five' },
          { value: 'six', name: 'Six' },
        ],
      });

      // Press '5' to toggle the 5th selectable item (which is 'Five')
      events.keypress('5');
      expect(getScreen()).toContain('❯◉ Five');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['five']);
    });

    it('toggles the correct item when separators are at the beginning', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          new Separator(),
          new Separator('---'),
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
          { value: 'three', name: 'Three' },
          { value: 'four', name: 'Four' },
        ],
      });

      // Press '3' to toggle the 3rd selectable item (which is 'Three')
      events.keypress('3');

      expect(getScreen()).toContain('❯◉ Three');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['three']);
    });

    it('toggles the correct item when some items are disabled', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two', disabled: true },
          new Separator(),
          { value: 'three', name: 'Three' },
          { value: 'four', name: 'Four', disabled: 'Not available' },
          new Separator('---'),
          { value: 'five', name: 'Five' },
          { value: 'six', name: 'Six' },
        ],
      });

      // Press '3' to toggle the 3rd selectable item (which is 'Five')
      // Selectable items are One, Three, Five, Six (Two and Four are disabled)
      events.keypress('3');

      expect(getScreen()).toContain('❯◉ Three');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['three']);
    });

    it('displays checkedName when option is selected', async () => {
      const choices = [
        { name: 'npm', value: 'npm', checkedName: 'Node Package Manager' },
        { name: 'yarn', value: 'yarn', checkedName: 'Yet Another Resource Negotiator' },
        new Separator(),
        { name: 'jspm', value: 'jspm' },
        { name: 'pnpm', value: 'pnpm', disabled: '(pnpm is not available)' },
      ];

      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select package managers',
        choices,
      });

      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select package managers
        ❯◯ npm
         ◯ yarn
         ──────────────
         ◯ jspm
         - pnpm (pnpm is not available)

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);

      events.keypress('space');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select package managers
        ❯◉ Node Package Manager
         ◯ yarn
         ──────────────
         ◯ jspm
         - pnpm (pnpm is not available)

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);
      events.keypress('down');
      events.keypress('space');
      expect(getScreen()).toMatchInlineSnapshot(`
        "? Select package managers
         ◉ Node Package Manager
        ❯◉ Yet Another Resource Negotiator
         ──────────────
         ◯ jspm
         - pnpm (pnpm is not available)

        ↑↓ navigate • space select • a all • i invert • ⏎ submit"
      `);
      events.keypress('enter');
      await expect(answer).resolves.toEqual(['npm', 'yarn']);
      expect(getScreen()).toMatchInlineSnapshot(`"✔ Select package managers npm, yarn"`);
    });
  });

  describe('keybindings', () => {
    it.each([
      { key: 'j', shortcuts: { invert: 'j' }, expected: ['two'] },
      { key: 'k', shortcuts: { all: 'k' }, expected: ['one', 'two'] },
    ])(
      'honors the $key shortcut with vim keybindings',
      async ({ key, shortcuts, expected }) => {
        const { answer, events } = await render(checkbox, {
          message: 'Select items',
          choices: [{ value: 'one', checked: true }, { value: 'two' }],
          shortcuts,
          theme: { keybindings: ['vim'] },
        });

        events.keypress(key);
        events.keypress('enter');
        await expect(answer).resolves.toEqual(expected);
      },
    );

    it.each([
      { name: 'all shortcut', shortcuts: { all: 'k' } },
      { name: 'invert shortcut', shortcuts: { invert: 'j' } },
    ])('keeps arrow keys moving with a vim-motion $name', async ({ shortcuts }) => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts,
        theme: { keybindings: ['vim'] },
      });

      events.keypress('down');
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress('up');
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });

    it.each([
      { name: 'all shortcut', shortcuts: { all: 'k' } },
      { name: 'invert shortcut', shortcuts: { invert: 'j' } },
    ])('keeps emacs chords moving with a vim-motion $name', async ({ shortcuts }) => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts,
        theme: { keybindings: ['vim', 'emacs'] },
      });

      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });

    it.each([
      { name: 'all', shortcuts: { all: 'k' }, motion: 'j' },
      { name: 'invert', shortcuts: { invert: 'j' }, motion: 'k' },
    ])(
      'turns both vim motions off when the $name shortcut holds one of them',
      async ({ shortcuts, motion }) => {
        const { answer, events, getScreen } = await render(checkbox, {
          message: 'Select items',
          choices: [
            { value: 'one', name: 'One' },
            { value: 'two', name: 'Two' },
          ],
          shortcuts,
          theme: { keybindings: ['vim'] },
        });

        // The prompt drops vim as a whole, so the motion the shortcut does not
        // claim is off too.
        events.keypress(motion);
        expect(getScreen()).toContain('❯◯ One');
        expect(getScreen()).not.toContain('❯◯ Two');

        events.keypress('enter');
        await expect(answer).resolves.toEqual([]);
      },
    );

    it('keeps vim motions when no shortcut holds a j or k', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One', checked: true },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { invert: 'x' },
        theme: { keybindings: ['vim'] },
      });

      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯◉ One');

      events.keypress('x');
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['two']);
    });

    it('keeps vim motions when a shortcut names another key', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        // `backspace` holds a `k` but names a whole key, not the motion.
        shortcuts: { invert: 'backspace' },
        theme: { keybindings: ['vim'] },
      });

      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('backspace');
      expect(getScreen()).toContain('❯◉ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    });

    it('keeps vim motions when the shortcuts are disabled', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { all: null, invert: null },
        theme: { keybindings: ['vim'] },
      });

      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });

    it('keeps vim on for a shortcut on the J shift chord of a motion', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { all: 'J' },
        theme: { keybindings: ['vim'] },
      });

      // Both modifiers are strict: the vim motion is the plain `j`, so a
      // shortcut on `J` does not steal it and vim keeps moving.
      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress('J');
      expect(getScreen()).toContain('◉ One');
      expect(getScreen()).toContain('❯◉ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯◉ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    });

    it('keeps vim on for a shortcut on a ctrl chord of a motion', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { all: 'ctrl+k' },
        theme: { keybindings: ['vim'] },
      });

      // ctrl is strict: the vim motion no longer fires on ctrl+k, so the
      // shortcut does not steal it and the motion keeps moving.
      events.keypress({ name: 'k', ctrl: true });
      expect(getScreen()).toContain('❯◉ One');
      expect(getScreen()).toContain('◉ Two');

      events.keypress('j');
      expect(getScreen()).toContain('❯◉ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯◉ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    });

    it('keeps emacs on for a shortcut on the shift chord of its ctrl+p motion', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { all: 'ctrl+P' },
        theme: { keybindings: ['emacs'] },
      });

      // Both modifiers are strict: the emacs motion is `ctrl+p` with no shift,
      // so a shortcut on `ctrl+shift+p` does not steal it and emacs keeps
      // moving.
      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress({ name: 'p', ctrl: true, shift: true });
      expect(getScreen()).toContain('◉ One');
      expect(getScreen()).toContain('❯◉ Two');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    });

    it('turns emacs off for a shortcut on its ctrl+p/ctrl+n motion', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { invert: 'ctrl+n' },
        theme: { keybindings: ['emacs'] },
      });

      // Navigation no longer steals ctrl+n: the shortcut runs, and the other
      // emacs motion is off with it.
      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯◉ One');
      expect(getScreen()).toContain('◉ Two');

      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◉ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    });

    it('keeps emacs chords when a shortcut is a plain letter', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        shortcuts: { invert: 'n' },
        theme: { keybindings: ['emacs'] },
      });

      // A plain `n` is not emacs' ctrl+n: the chords keep moving.
      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('n');
      expect(getScreen()).toContain('❯◉ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    });

    it('keeps number keys toggling the nth choice with vim keybindings', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select a topping',
        choices: [
          { name: 'Ham', value: 'ham' },
          { name: 'Pineapple', value: 'pineapple', disabled: true },
          { name: 'Pepperoni', value: 'pepperoni' },
        ],
        theme: {
          keybindings: ['vim'],
        },
      });

      // A digit targets the nth choice directly: landing on the disabled
      // Pineapple shows the same error the space key shows.
      events.keypress('2');
      expect(getScreen()).toContain('> This option is disabled and cannot be toggled.');

      // A digit landing on a selectable choice toggles it and clears the error.
      events.keypress('3');
      expect(getScreen()).toContain('❯◉ Pepperoni');
      expect(getScreen()).not.toContain(
        '> This option is disabled and cannot be toggled.',
      );

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['pepperoni']);
    });

    it('supports vim keybindings when vim is in the keybindings array', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        theme: {
          keybindings: ['vim'],
        },
      });

      // Down
      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      // Up
      events.keypress('k');
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });

    it('supports emacs keybindings when emacs is in the keybindings array', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        theme: {
          keybindings: ['emacs'],
        },
      });

      // Down
      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯◯ Two');

      // Up
      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });

    it('supports both vim and emacs keybindings when both are in the keybindings array', async () => {
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
        theme: {
          keybindings: ['vim', 'emacs'],
        },
      });

      // Vim: Down
      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      // Vim: Up
      events.keypress('k');
      expect(getScreen()).toContain('❯◯ One');

      // Emacs: Down
      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯◯ Two');

      // Emacs: Up
      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });

    it('uses keybindings from INQUIRER_KEYBINDINGS by default', async () => {
      vi.stubEnv('INQUIRER_KEYBINDINGS', 'vim,emacs');
      const { answer, events, getScreen } = await render(checkbox, {
        message: 'Select items',
        choices: [
          { value: 'one', name: 'One' },
          { value: 'two', name: 'Two' },
        ],
      });

      events.keypress('j');
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress('k');
      expect(getScreen()).toContain('❯◯ One');

      events.keypress({ name: 'n', ctrl: true });
      expect(getScreen()).toContain('❯◯ Two');

      events.keypress({ name: 'p', ctrl: true });
      expect(getScreen()).toContain('❯◯ One');

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    });
  });

  it('clears readline line buffer across repeated toggles', async () => {
    const cursorColumn = (raw: string) =>
      raw
        .split('\u001B[')
        .findLast((part) => /^\d+G/.test(part))
        ?.match(/^(\d+)G/)?.[1];

    const { answer, events, getScreen } = await render(checkbox, {
      message: 'Select items',
      choices: ['One', 'Two'],
    });

    const initialCursorCol = cursorColumn(getScreen({ raw: true }));
    expect(initialCursorCol).toBeDefined();

    for (let i = 0; i < 100; i++) {
      events.keypress('space');
      events.keypress('a');
      events.keypress('i');
    }

    const afterCursorCol = cursorColumn(getScreen({ raw: true }));
    expect(afterCursorCol).toBe(initialCursorCol);

    events.keypress('enter');
    await expect(answer).resolves.toEqual([]);
  });
});

describe('checkbox types', () => {
  it('infers exact string union from hardcoded string choices', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      checkbox,
      { message: 'test', choices: ['foo', 'bar'] },
      { signal: abortController.signal },
    );
    expectTypeOf(answer).resolves.toExtend<('foo' | 'bar')[]>();
    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('infers number[] from Choice<number> choices', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      checkbox,
      { message: 'test', choices: [{ value: 1 }, { value: 2 }] },
      { signal: abortController.signal },
    );
    expectTypeOf(answer).resolves.toExtend<number[]>();
    abortController.abort();
    await expect(answer).rejects.toThrow();
  });
});
