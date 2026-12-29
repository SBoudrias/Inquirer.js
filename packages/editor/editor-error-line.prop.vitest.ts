import { setImmediate } from 'node:timers/promises';
import { expect, vi } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import { editAsync } from '@inquirer/external-editor';
import editor from './src/index.ts';

// The editor hands its text to an external program, so the mock below stands
// in for the user's editor: it answers with the text the run edited. What the
// screen shows is the last validation's verdict, and nothing else — the error
// line of a rejected text goes away when the next round accepts it.

vi.mock('@inquirer/external-editor');

const REJECTED = 'not that text';

// The text the editor answers with: short, and never empty, so an edited
// round is always a new answer.
const textArb = fc.string({
  unit: fc.constantFrom('a', 'b', 'c'),
  minLength: 1,
  maxLength: 3,
});

const scenarioArb = fc.record({
  // `default` as a config can state it: the text the first round starts from.
  defaultValue: fc.option(textArb, { nil: undefined }),
  edited: textArb,
  // How many submits the validator rejects before it accepts one.
  rejections: fc.integer({ min: 0, max: 3 }),
  // Each Enter opens the editor again and submits what it answers.
  rounds: fc.integer({ min: 0, max: 4 }),
});

test.prop([scenarioArb], { numRuns: 50 })(
  'the error line shows a rejected text until the next round is accepted, and never once accepted',
  async ({ defaultValue, edited, rejections, rounds }) => {
    let rejectionsLeft = rejections;
    vi.mocked(editAsync).mockImplementation(() => Promise.resolve(edited));

    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      editor,
      {
        message: 'Description',
        default: defaultValue,
        validate: () => {
          if (rejectionsLeft === 0) return true;
          rejectionsLeft -= 1;
          return REJECTED;
        },
      },
      { signal: signal.signal },
    );

    let settled = false;
    void answer.then(
      () => {
        settled = true;
      },
      () => {},
    );

    // The documented state: whether the screen shows a rejected submit. A
    // round that the validator accepts settles the prompt, which takes the
    // error off the screen with the answer line.
    let rejected = false;
    let rejectionsLeftInModel = rejections;

    try {
      for (let round = 0; round < rounds; round++) {
        if (!settled) {
          events.keypress('enter');
          if (rejectionsLeftInModel === 0) {
            settled = true;
            rejected = false;
          } else {
            rejectionsLeftInModel -= 1;
            rejected = true;
          }
        }
        await setImmediate();

        expect(getScreen().includes(REJECTED)).toBe(rejected && !settled);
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
