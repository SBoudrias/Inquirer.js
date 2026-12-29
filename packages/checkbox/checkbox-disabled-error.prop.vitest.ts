import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import checkbox from './src/index.ts';

// A short visible label, one per choice, so a screen line is easy to tell apart.
const label = fc.string({
  unit: fc.constantFrom(...'abcXYZ '.split('')),
  minLength: 1,
  maxLength: 5,
});

// The message a theme carries for a disabled choice: text with no surrounding
// whitespace and a leading word, so what the screen shows can be compared to
// it verbatim.
const customError = fc
  .string({
    unit: fc.constantFrom(...'abcXYZ019'.split('')),
    minLength: 1,
    maxLength: 12,
  })
  .map((text) => `nope ${text}`);

type Choice = { name: string; value: string; disabled: boolean };
type Case = {
  choices: Array<Choice>;
  pressed: string;
  error: string | undefined;
};

const caseArb: fc.Arbitrary<Case> = fc
  .tuple(
    // At least one disabled and one enabled choice: checkbox refuses a list
    // where nothing is selectable, and the digit has to land on a disabled one.
    fc.array(fc.tuple(label, fc.boolean()), { minLength: 2, maxLength: 5 }),
    fc.option(customError, { nil: undefined }),
  )
  .filter(
    ([[...items]]) =>
      items.some(([, disabled]) => disabled) && items.some(([, disabled]) => !disabled),
  )
  .map(([items, error]): Case => {
    const choices = items.map(([text, disabled], index) => ({
      name: `c${index}-${text}`,
      value: `v${index}`,
      disabled,
    }));
    const disabledIndex = choices.findIndex((choice) => choice.disabled);
    // Checkbox's number keys are 1-based over the whole choice list.
    return { choices, pressed: String(disabledIndex + 1), error };
  });

// Press the digit on a list and report the line the prompt shows that was not
// there before — `undefined` when the keypress changed nothing on screen.
async function errorLineShown(
  choices: ReadonlyArray<Choice>,
  pressed: string,
  error: string | undefined,
): Promise<string | undefined> {
  const signal = new AbortController();
  const { answer, events, getScreen } = await render(
    checkbox,
    error === undefined
      ? { message: 'Pick', choices }
      : { message: 'Pick', choices, theme: { i18n: { disabledError: error } } },
    { signal: signal.signal },
  );

  const idle = getScreen();
  events.keypress(pressed);
  const shown = getScreen();

  signal.abort();
  await answer.catch(() => {});

  return shown.split('\n').find((line) => !idle.includes(line));
}

// The error the shipped theme shows, read off a plain run of the same prompt so
// the English wording is not spelled out here.
let shippedError: Promise<string | undefined> | undefined;
function defaultError(): Promise<string | undefined> {
  shippedError ??= errorLineShown(
    [
      { name: 'c0-a', value: 'v0', disabled: false },
      { name: 'c1-b', value: 'v1', disabled: true },
    ],
    '2',
    undefined,
  );
  return shippedError;
}

test.prop([caseArb], { numRuns: 40 })(
  'a key on a disabled choice shows the disabled error the theme carries',
  async ({ choices, pressed, error }) => {
    // The line the shipped theme produces, read off the run without the theme.
    const shipped = await defaultError();
    expect(shipped).toBeTypeOf('string');

    const shown = await errorLineShown(choices, pressed, error);
    if (error === undefined) {
      // No theme: the prompt's own message, decoration and all.
      expect(shown).toBe(shipped);
    } else {
      // A theme's message is the one shown, in place of the shipped one.
      expect(shown).toContain(error);
      expect(shown).not.toBe(shipped);
    }
  },
);
