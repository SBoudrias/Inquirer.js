import { setImmediate } from 'node:timers/promises';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import password from './src/index.ts';

// The error line is a statement about the current state: it shows the last
// rejected submit, and nothing else. A password is never displayed, so the
// only state the screen has to agree with is whether the last submit was
// rejected and whether the prompt has settled since.

const REJECTED = 'not this password';

// Lowercase letters only, so nothing in a password is special to readline.
const typedKeys = fc.string({
  unit: fc.constantFrom('a', 'b', 'c'),
  minLength: 1,
  maxLength: 2,
});

// The keys of the pattern: type, submit, remove a character, fill in from the
// browser (tab), and the mask toggle, which edits nothing.
type Action =
  | { kind: 'type'; text: string }
  | { kind: 'enter' }
  | { kind: 'backspace' }
  | { kind: 'tab' }
  | { kind: 'toggle' };

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  { weight: 4, arbitrary: typedKeys.map((text): Action => ({ kind: 'type', text })) },
  { weight: 3, arbitrary: fc.constant<Action>({ kind: 'enter' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: 'backspace' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: 'tab' }) },
  { weight: 1, arbitrary: fc.constant<Action>({ kind: 'toggle' }) },
);

const scenarioArb = fc.record({
  // How many submits the validator rejects before it accepts one.
  rejections: fc.integer({ min: 0, max: 3 }),
  toggleMask: fc.boolean(),
  mask: fc.boolean(),
  // The run starts with a submit, so the verdict on it is on screen for the
  // keys that follow to keep or clear.
  actions: fc
    .array(actionArb, { maxLength: 4 })
    .map((rest): Action[] => [{ kind: 'enter' }, ...rest]),
});

test.prop([scenarioArb], { numRuns: 50 })(
  'the error line shows a rejected submit until a key changes the answer, and never once accepted',
  async ({ rejections, toggleMask, mask, actions }) => {
    let rejectionsLeft = rejections;
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      password,
      {
        message: 'Password',
        mask,
        toggleMask,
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

    // The documented state: whether the line shows a rejected submit. Every
    // key but the mask toggle is an edit, and an edit clears the error.
    let rejected = false;
    let rejectionsLeftInModel = rejections;

    try {
      for (const action of actions) {
        if (!accepted) {
          switch (action.kind) {
            case 'type': {
              events.type(action.text);
              rejected = false;
              break;
            }
            case 'backspace': {
              events.keypress('backspace');
              rejected = false;
              break;
            }
            case 'tab': {
              events.keypress('tab');
              rejected = false;
              break;
            }
            case 'toggle': {
              events.keypress({ name: 't', ctrl: true });
              // The mask toggle is not an edit, so it leaves the error alone.
              // Without it, ctrl+t is an ordinary key on the line.
              if (!toggleMask) rejected = false;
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
