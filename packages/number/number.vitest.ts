import { describe, it, expect, vi } from 'vitest';
import { render } from '@inquirer/testing';
import number from './src/index.ts';

describe('number prompt', () => {
  it('discards keys typed during validation before restoring a rejected answer', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { answer, events, nextRender } = await render(number, {
      message: 'Value',
      validate: (value?: number) => value !== 12 || promise,
    });

    events.type('12');
    events.keypress('enter');
    await nextRender();
    events.type('9');
    resolve('Try again');
    await nextRender();
    events.type('3');
    events.keypress('enter');

    await expect(answer).resolves.toBe(123);
  });

  it('accepts keys typed right after an answer fails the number checks', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'Value',
    });

    events.type('abc');
    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Value abc
      > You must provide a valid numeric value"
    `);

    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    events.type('5');
    events.keypress('enter');

    await expect(answer).resolves.toBe(5);
  });

  it('handle simple use case', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age"`);

    events.type('4');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age 4"`);

    events.type('2');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(42);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 42"`);
  });

  it('handle non numeric input', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'What is your age',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age"`);

    events.type('Twenty');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age Twenty"`);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? What is your age Twenty
      > You must provide a valid numeric value"
    `);

    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(2);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 2"`);
  });

  // `Number()` alone would accept these as hex, binary, octal and
  // underscore-separated literals; a person typing them almost certainly
  // does not mean 16, 3, 7 and 1000. `1e999` is a plain decimal form that
  // overflows to Infinity — a value the user could never type as a literal.
  it.each(['0x10', '0b11', '0o7', '1_000', 'Infinity', '1e999'])(
    'rejects the JS-only numeric literal %s',
    async (input) => {
      const abort = new AbortController();
      const { answer, events, getScreen, nextRender } = await render(
        number,
        { message: 'What is your age' },
        { signal: abort.signal },
      );

      events.type(input);
      events.keypress('enter');
      await nextRender();
      expect(getScreen()).toBe(
        `? What is your age ${input}\n> You must provide a valid numeric value`,
      );

      // Rejected input keeps the prompt open; close it through its signal.
      abort.abort();
      await answer.catch(() => {});
    },
  );

  it('accepts scientific notation as a plain decimal form', async () => {
    // Unlike radix literals, scientific notation is a legitimate way to
    // type a large number (and defaults stringify to it past 1e21).
    const { answer, events } = await render(number, {
      message: 'How big',
    });

    events.type('1e3');
    events.keypress('enter');

    await expect(answer).resolves.toEqual(1000);
  });

  it.each([
    { bound: { min: 5 }, typed: '4', error: 'Value must be at least 5' },
    { bound: { max: 5 }, typed: '6', error: 'Value must be at most 5' },
  ])('names only the bound that is set: $bound', async ({ bound, typed, error }) => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'How many',
      ...bound,
    });

    events.type(typed);
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toBe(`? How many ${typed}\n> ${error}`);

    events.keypress('backspace');
    events.type('5');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(5);
  });

  it('supports min/max options', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'What is your age',
      min: 16,
      max: 120,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age"`);

    events.type('14');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? What is your age 14
      > Value must be between 16 and 120"
    `);

    events.keypress('backspace');
    events.keypress('backspace');
    events.type('140');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? What is your age 140
      > Value must be between 16 and 120"
    `);

    events.keypress('backspace');
    events.keypress('backspace');
    events.keypress('backspace');
    events.type('30');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(30);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 30"`);
  });

  it('supports step option', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Enter an increment of 5',
      step: 5,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Enter an increment of 5"`);

    events.type('13');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter an increment of 5 13
      > Value must be a multiple of 5"
    `);

    events.keypress('backspace');
    events.keypress('backspace');
    events.type('15');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(15);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Enter an increment of 5 15"`);
  });

  it('supports step option from min', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Enter an increment of 5',
      step: 5,
      min: 3,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Enter an increment of 5"`);

    events.type('12');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Enter an increment of 5 12
      > Value must be a multiple of 5 starting from 3"
    `);

    events.keypress('backspace');
    events.keypress('backspace');
    events.type('13');

    events.keypress('enter');
    await expect(answer).resolves.toEqual(13);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Enter an increment of 5 13"`);
  });

  it('drops invalid default', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      min: 16,
      max: 120,
      default: 12,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age"`);

    events.type('22');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(22);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 22"`);
  });

  it('handle synchronous validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Answer 2 ===',
      validate: (value?: number) => value === 2,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 ==="`);

    events.type('1');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 1"`);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Answer 2 === 1
      > You must provide a valid numeric value"
    `);

    events.keypress('backspace');
    events.type('2');
    expect(getScreen()).toMatchInlineSnapshot(`"? Answer 2 === 2"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(2);
  });

  it('handle asynchronous validation', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Answer 2 ===',
      validate: (value?: number) =>
        new Promise<string | boolean>((resolve) => {
          if (value === 2) {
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
    await expect(answer).resolves.toEqual(2);
  });

  it('calls validate with undefined when an optional prompt is left empty', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'How many?',
      validate: (value?: number) => value !== undefined || 'Please enter a number',
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? How many?
      > Please enter a number"
    `);

    events.type('3');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(3);
  });

  it('does not call validate when a required prompt is left empty', async () => {
    const validate = vi.fn(() => true);
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'How many?',
      required: true,
      validate,
    });

    events.keypress('enter');
    await nextRender();
    expect(validate).not.toHaveBeenCalled();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? How many?
      > You must provide a valid numeric value"
    `);

    events.type('3');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(3);
    expect(validate).toHaveBeenCalledTimes(1);
  });

  it('calls validate with undefined before range checks when an optional prompt with min/max is left empty', async () => {
    const seen: Array<unknown[]> = [];
    const { answer, events, nextRender } = await render(number, {
      message: 'How many?',
      min: 5,
      max: 10,
      validate(value?: number) {
        seen.push([value]);
        return value !== undefined || 'Please enter a number';
      },
    });

    events.keypress('enter');
    await nextRender();
    expect(seen).toEqual([[undefined]]);

    events.type('7');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(7);
    expect(seen).toEqual([[undefined], [7]]);
  });

  it('handle default option', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: 35,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age (35)"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(35);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 35"`);
  });

  it('accepts explicit undefined as default', async () => {
    const defaultValue: number | undefined = undefined;
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: defaultValue,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age"`);

    events.type('20');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(20);
  });

  it('handle overwriting the default option', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: 35,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age (35)"`);

    events.type('37');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(37);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 37"`);
  });

  it('handle removing the default option', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: 35,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age (35)"`);

    events.keypress('backspace');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(undefined);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age"`);
  });

  it('handle removing the default option with required prompt', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'What is your age',
      default: 35,
      required: true,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age (35)"`);

    events.keypress('backspace');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? What is your age
      > You must provide a valid numeric value"
    `);

    events.type('1');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 1"`);
  });

  it('treats whitespace-only input as empty', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: 35,
    });

    events.type('  ');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(35);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 35"`);
  });

  it('rejects whitespace-only input when required', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'What is your age',
      required: true,
    });

    events.type('  ');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? What is your age
      > You must provide a valid numeric value"
    `);

    events.type('1');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(1);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 1"`);
  });

  it('handle editing the default option', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: 35,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age (35)"`);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age 35"`);

    events.type('1');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(351);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 351"`);
  });

  it('clears the error when tab fills in the answer', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Which port',
      default: 80,
      validate: (value: number | undefined) => value !== 80 || 'Port already in use',
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Port already in use');

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`"? Which port 80"`);

    events.type('8');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(808);
  });

  it('clears the error when backspace removes the default', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Which port',
      default: 80,
      validate: (value: number | undefined) => value !== 80 || 'Port already in use',
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Port already in use');

    events.keypress('backspace');
    expect(getScreen()).toBe('? Which port');

    events.type('808');
    events.keypress('enter');
    await expect(answer).resolves.toBe(808);
  });

  it('keeps the validation error when backspace has no default to remove', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Which port',
      required: true,
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('You must provide a valid numeric value');

    events.keypress('backspace');
    expect(getScreen()).toContain('You must provide a valid numeric value');

    events.type('808');
    events.keypress('enter');
    await expect(answer).resolves.toBe(808);
  });

  it('keeps the cursor in place when tab is ignored mid-answer', async () => {
    const { answer, events } = await render(number, { message: 'What is your age' });

    events.type('13');
    events.keypress('left');
    events.keypress('tab');
    events.type('2');
    events.keypress('enter');

    await expect(answer).resolves.toBe(123);
  });

  it('keeps the cursor in the slot after the message while the answer is empty', async () => {
    // Regression test: the status line drops a part with no visible text — the
    // empty answer — and with it the separator space the cursor sits in. The
    // screen trims trailing whitespace, so pin the raw frame's cursor column:
    // one past the message, not right after it.
    const { answer, events, getScreen } = await render(number, { message: 'Q' });

    expect(getScreen({ raw: true })).toBe('? Q\u001b[5G');

    // The first keystroke fills the slot instead of moving the gap.
    events.type('1');
    expect(getScreen({ raw: true }).endsWith('\u001b[6G')).toBe(true);
    expect(getScreen()).toBe('? Q 1');

    events.keypress('enter');
    await expect(answer).resolves.toBe(1);
  });

  it('keeps the cursor slot after a shown default', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'Q',
      default: 5,
    });

    expect(getScreen({ raw: true })).toBe('? Q (5)\u001b[9G');

    events.keypress('enter');
    await expect(answer).resolves.toBe(5);
  });

  it('drops the cursor slot once an empty answer is settled', async () => {
    // On a color terminal `theme.style.answer('')` is a pair of SGR codes
    // around nothing, which the status line leaves out (#2652). The slot only
    // exists while the prompt takes input, so settling an empty answer must
    // not bring the space (or the empty codes) back.
    const { answer, events, getFullOutput } = await render(number, {
      message: 'Q',
      theme: { style: { answer: (text: string) => `\u001b[36m${text}\u001b[39m` } },
    });

    events.keypress('enter');
    await expect(answer).resolves.toBeUndefined();
    const full = await getFullOutput({ raw: true });
    expect(full.endsWith('✔ Q\u001b[4G\n\u001b[G\u001b[?25h')).toBe(true);
    expect(full).not.toContain('\u001b[36m');
  });

  it('clears the error when the same answer is accepted on resubmit', async () => {
    let validations = 0;
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Which port',
      validate: () => ++validations > 1 || 'Server is not reachable',
    });

    events.type('80');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Server is not reachable');

    events.keypress('enter');
    await expect(answer).resolves.toBe(80);
    expect(getScreen()).toBe('✔ Which port 80');
  });

  it('clears the error when the empty answer is accepted after dropping the default', async () => {
    let validations = 0;
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Which port',
      default: 80,
      validate: () => ++validations > 1 || 'Port already in use',
    });

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Port already in use');

    events.keypress('backspace');
    events.keypress('enter');
    await expect(answer).resolves.toBeUndefined();
    expect(getScreen()).toBe('✔ Which port');
  });

  it('ignores tab when the input already has a value', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
      default: 35,
    });

    events.type('42');
    events.keypress('tab');
    expect(getScreen()).toBe('? What is your age 42');

    // Backspace deletes the last typed digit, not a hidden tab.
    events.keypress('backspace');
    expect(getScreen()).toBe('? What is your age 4');

    events.type('2');
    events.keypress('tab');
    events.type('1');
    expect(getScreen()).toBe('? What is your age 421');

    events.keypress('enter');
    await expect(answer).resolves.toBe(421);
  });

  it('ignores a second tab after filling a zero default', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'Offset',
      default: 0,
    });

    events.keypress('tab');
    expect(getScreen()).toBe('? Offset 0');

    events.keypress('tab');
    events.type('5');
    expect(getScreen()).toBe('? Offset 05');

    events.keypress('enter');
    await expect(answer).resolves.toBe(5);
  });

  it('keeps the validation error when tab has nothing to fill', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Which port',
      required: true,
      validate: (value: number | undefined) => value !== 80 || 'Port already in use',
    });

    // Empty with no default: tab does nothing and keeps the error.
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('You must provide a valid numeric value');
    events.keypress('tab');
    expect(getScreen()).toContain('You must provide a valid numeric value');

    // Non-empty rejected value: tab does nothing and keeps the error.
    events.type('80');
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('Port already in use');
    events.keypress('tab');
    expect(getScreen()).toContain('? Which port 80');
    expect(getScreen()).toContain('Port already in use');

    events.type('8');
    events.keypress('enter');
    await expect(answer).resolves.toBe(808);
  });

  it('handle editing the answer (properly tracks cursor position)', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'What is your age',
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age"`);

    events.type('123');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age 123"`);

    events.keypress('backspace');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age 12"`);

    events.keypress('left');
    events.keypress('left');
    events.type('3');
    expect(getScreen()).toMatchInlineSnapshot(`"? What is your age 312"`);

    events.keypress('enter');
    await expect(answer).resolves.toEqual(312);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ What is your age 312"`);
  });

  it('is theme-able', async () => {
    const { answer, events, getScreen, nextRender } = await render(number, {
      message: 'Answer must be: 2',
      validate: (value?: number) => value === 2,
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
      !! You must provide a valid numeric value !!"
    `);

    events.keypress('backspace');
    events.type('2');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(2);

    expect(getScreen()).toMatchInlineSnapshot(`"Q: Answer must be: 2 === _2_"`);
  });

  it('handle decimal steps', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'Enter a decimal number',
      min: 1,
      max: 100,
      step: 0.01,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Enter a decimal number"`);

    events.type('10.01');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(10.01);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Enter a decimal number 10.01"`);
  });

  it('accepts decimal steps without floating-point precision errors', async () => {
    const { answer, events, getScreen } = await render(number, {
      message: 'Enter a value',
      step: 0.001,
    });

    expect(getScreen()).toMatchInlineSnapshot(`"? Enter a value"`);

    events.type('1.001');
    events.keypress('enter');
    await expect(answer).resolves.toEqual(1.001);
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Enter a value 1.001"`);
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
      answer: number;
      validate?: (value?: number) => boolean | string;
      default?: number;
    }> = [
      {
        after: 'a rejected answer',
        steps: [{ type: '12' }, 'enter'],
        shown: '12',
        probe: '3',
        typed: '123',
        edited: '12',
        settle: [{ type: '3' }, 'enter'],
        answer: 123,
        validate: (value?: number) => value !== 12,
      },
      {
        after: 'the tab-completed default',
        steps: ['tab'],
        shown: '35',
        probe: '7',
        typed: '357',
        edited: '35',
        settle: ['enter'],
        answer: 35,
        default: 35,
      },
    ];

    it.each(cases)('after $after', async (row) => {
      const { answer, events, getScreen, nextRender } = await render(number, {
        message: 'What is your age',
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
      expect(promptLine()).toBe(`? What is your age ${row.shown}`);

      // Typing appends to the shown value...
      await send([{ type: row.probe }]);
      expect(promptLine()).toBe(`? What is your age ${row.typed}`);

      // ...and Backspace removes exactly one character.
      await send(['backspace']);
      expect(promptLine()).toBe(`? What is your age ${row.edited}`);

      await send(row.settle);
      await expect(answer).resolves.toBe(row.answer);
    });
  });
});
