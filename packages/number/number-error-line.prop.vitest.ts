import { setImmediate } from 'node:timers/promises';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import number from './src/index.ts';

// The error line is a statement about the current state: it shows the last
// rejected submit, and nothing else. The model below is the state the prompt
// documents (the typed line, the untouched default, and whether the last
// submit was rejected); the screen has to agree with it after every key.

const REJECTED = 'not this number';

// Digits only, so every typed answer is a plain decimal the prompt parses:
// this is about the error line, not about what counts as a number.
const digits = fc.constantFrom('1', '2', '3');
// The text of one keystroke burst: at least one character, since a burst of
// nothing is no key at all.
const typedKeys = fc.string({ unit: digits, minLength: 1, maxLength: 2 });
// `default` as a config can state it: a valid number most runs, none at all
// in the rest so the prompt's empty-default branches are hit too.
const defaultOption = fc.oneof(
  { weight: 1, arbitrary: fc.constant<number | undefined>(undefined) },
  { weight: 4, arbitrary: fc.integer({ min: 0, max: 99 }) },
);

// The keys of the pattern: type, submit, remove a character, fill the default.
type Action =
  | { kind: 'type'; text: string }
  | { kind: 'enter' }
  | { kind: 'backspace' }
  | { kind: 'tab' };

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  { weight: 4, arbitrary: typedKeys.map((text): Action => ({ kind: 'type', text })) },
  { weight: 3, arbitrary: fc.constant<Action>({ kind: 'enter' }) },
  { weight: 3, arbitrary: fc.constant<Action>({ kind: 'backspace' }) },
  { weight: 3, arbitrary: fc.constant<Action>({ kind: 'tab' }) },
);

const scenarioArb = fc.record({
  defaultValue: defaultOption,
  // How many submits the validator rejects before it accepts one.
  rejections: fc.integer({ min: 0, max: 3 }),
  // The run starts with a submit, so the verdict on it is on screen for the
  // keys that follow to keep or clear.
  actions: fc
    .array(actionArb, { maxLength: 4 })
    .map((rest): Action[] => [{ kind: 'enter' }, ...rest]),
});

test.prop([scenarioArb], { numRuns: 50 })(
  'the error line shows a rejected submit until a key changes the answer, and never once accepted',
  async ({ defaultValue, rejections, actions }) => {
    let rejectionsLeft = rejections;
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      number,
      {
        message: 'How many',
        default: defaultValue,
        // Any step, so the only rejection left to see is `validate`'s.
        step: 'any',
        validate: () => {
          if (rejectionsLeft === 0) return true;
          rejectionsLeft -= 1;
          return REJECTED;
        },
      },
      { signal: signal.signal },
    );

    let accepted = false;
    void answer.then(
      () => {
        accepted = true;
      },
      () => {},
    );

    // The documented state: what the line holds, whether the default is still
    // offered, and whether the line shows a rejected submit.
    let value = '';
    let defaultLeft = defaultValue === undefined ? '' : String(defaultValue);
    let rejected = false;
    let rejectionsLeftInModel = rejections;

    try {
      for (const action of actions) {
        if (!accepted) {
          switch (action.kind) {
            case 'type': {
              events.type(action.text);
              value += action.text;
              rejected = false;
              break;
            }
            case 'backspace': {
              events.keypress('backspace');
              if (value !== '') {
                value = value.slice(0, -1);
                rejected = false;
              } else if (defaultLeft !== '') {
                defaultLeft = '';
                rejected = false;
              }
              break;
            }
            case 'tab': {
              events.keypress('tab');
              if (value === '' && defaultLeft !== '') {
                value = defaultLeft;
                defaultLeft = '';
                rejected = false;
              }
              break;
            }
            case 'enter': {
              events.keypress('enter');
              if (rejectionsLeftInModel === 0) {
                accepted = true;
                rejected = false;
              } else {
                rejectionsLeftInModel -= 1;
                rejected = true;
              }
              break;
            }
          }
        }
        await setImmediate();

        expect(getScreen().includes(REJECTED)).toBe(rejected && !accepted);
      }
    } finally {
      // Settle the prompt even when an assertion failed, so the failure is not
      // hidden behind an unsettled prompt and shrinking sees the real
      // counterexample.
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
