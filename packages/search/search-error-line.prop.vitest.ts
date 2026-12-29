import { setImmediate } from 'node:timers/promises';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import search from './src/index.ts';

// The error line is a statement about the current state: it shows the choice
// the validator rejected, and nothing else. Moving the cursor to another
// choice leaves the rejected one behind, so the error goes with it, and the
// prompt never shows one once it settled.

const REJECTED = 'not this choice';

// Short names a user could type: lowercase letters only, so nothing in them
// is special to readline or to a style wrapper.
const nameArb = fc
  .string({ unit: fc.constantFrom('a', 'b', 'c'), minLength: 1, maxLength: 2 })
  .map((name) => `n${name}`);

// The keys of the pattern: submit, and pick with the arrows.
type Action = { kind: 'enter' } | { kind: 'up' } | { kind: 'down' };

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<Action>({ kind: 'enter' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: 'up' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: 'down' }) },
);

const scenarioArb = fc.record({
  names: fc.uniqueArray(nameArb, { minLength: 1, maxLength: 3 }),
  // The query the prompt starts with: one of the names, or nothing at all.
  initialIndex: fc.option(fc.integer({ min: 0, max: 2 }), { nil: undefined }),
  // How many submits the validator rejects before it accepts one.
  rejections: fc.integer({ min: 0, max: 3 }),
  actions: fc.array(actionArb, { maxLength: 5 }),
});

test.prop([scenarioArb], { numRuns: 50 })(
  'the error line shows a rejected choice until the cursor moves, and never once accepted',
  async ({ names, initialIndex, rejections, actions }) => {
    let rejectionsLeft = rejections;
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      search,
      {
        message: 'Pick',
        ...(initialIndex === undefined
          ? {}
          : { initialValue: names[initialIndex % names.length]! }),
        // A fixed batch for any query: the only error this prompt can show is
        // the validator's.
        source: () => names.map((name) => ({ name, value: name })),
        validate: () => {
          if (rejectionsLeft === 0) return true;
          rejectionsLeft -= 1;
          return REJECTED;
        },
      },
      { signal: signal.signal },
    );
    // Let the source settle its first batch before the user touches the keys.
    await setImmediate();

    let settled = false;
    void answer.then(
      () => {
        settled = true;
      },
      () => {},
    );

    // The documented state: the query, the choice the cursor is on, and
    // whether the screen shows a rejected submit. A query equal to the active
    // choice is what submitting it means; any other query is completed with
    // that name first.
    let term = initialIndex === undefined ? '' : names[initialIndex % names.length]!;
    let active = 0;
    let rejected = false;
    let rejectionsLeftInModel = rejections;

    try {
      for (const action of actions) {
        if (!settled) {
          switch (action.kind) {
            case 'enter': {
              events.keypress('enter');
              if (rejectionsLeftInModel === 0) {
                settled = true;
                rejected = false;
              } else {
                rejectionsLeftInModel -= 1;
                if (names[active] === term) {
                  rejected = true;
                } else {
                  // Filling the query with the active name starts a new batch,
                  // which puts the cursor back on the first choice.
                  term = names[active]!;
                  active = 0;
                  rejected = false;
                }
              }
              break;
            }
            case 'up':
            case 'down': {
              events.keypress(action.kind);
              const offset = action.kind === 'up' ? -1 : 1;
              const target = (active + offset + names.length) % names.length;
              if (target !== active) {
                active = target;
                rejected = false;
              }
              break;
            }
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
