import { setImmediate } from 'node:timers/promises';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import rawlist from './src/index.ts';

// The error line is a statement about the current state: it reports what was
// wrong with the line the user submitted, and nothing else. Picking a choice
// with the arrow keys is a new answer, so it takes the rejected one's error
// off the screen; so does any edit to the line, and settling the prompt.

// The keys the listed choices advertise. Letters only, so a typed digit can
// never be read as an index into the list.
const KEYS = ['a', 'b', 'c'];
const EMPTY_ERROR = 'Please input a value';
const UNKNOWN_ERROR = "isn't an available option";

// The keys of the pattern: type, submit, remove a character, pick with the
// arrows.
type Action =
  | { kind: 'type'; text: string }
  | { kind: 'enter' }
  | { kind: 'backspace' }
  | { kind: 'up' }
  | { kind: 'down' };

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc
      .constantFrom('a', 'b', 'x', ' ')
      .map((text): Action => ({ kind: 'type', text })),
  },
  { weight: 3, arbitrary: fc.constant<Action>({ kind: 'enter' }) },
  { weight: 1, arbitrary: fc.constant<Action>({ kind: 'backspace' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: 'up' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: 'down' }) },
);

const scenarioArb = fc.record({
  size: fc.integer({ min: 1, max: 3 }),
  // `default` as a config can state it: the value of one of the choices.
  defaultIndex: fc.option(fc.integer({ min: 0, max: 2 }), { nil: undefined }),
  loop: fc.boolean(),
  // The run starts with a submit, so any error on it is on screen for the
  // keys that follow to keep or clear.
  actions: fc
    .array(actionArb, { maxLength: 4 })
    .map((rest): Action[] => [{ kind: 'enter' }, ...rest]),
});

test.prop([scenarioArb], { numRuns: 50 })(
  'the error line shows a rejected submit until a key picks or edits an answer, and never once accepted',
  async ({ size, defaultIndex, loop, actions }) => {
    const keys = KEYS.slice(0, size);
    const choices = keys.map((key, index) => ({ key, value: index, name: `c${index}` }));
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      rawlist,
      {
        message: 'Pick',
        choices,
        loop,
        ...(defaultIndex === undefined ? {} : { default: defaultIndex % size }),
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

    // The documented state: the line the user composed, the key the prompt
    // shows (`default` offers one without writing it on the line), and which
    // error the screen shows. A line is a choice's key, exact or with
    // surrounding whitespace.
    let line = '';
    let value = defaultIndex === undefined ? '' : keys[defaultIndex % size]!;
    let error: 'empty' | 'unknown' | undefined;
    const choiceAt = (key: string): number => {
      const exact = keys.indexOf(key);
      return exact === -1 ? keys.indexOf(key.trim()) : exact;
    };

    try {
      for (const action of actions) {
        if (!settled) {
          switch (action.kind) {
            case 'type': {
              events.type(action.text);
              line += action.text;
              value = line;
              error = undefined;
              break;
            }
            case 'backspace': {
              events.keypress('backspace');
              line = line.slice(0, -1);
              value = line;
              error = undefined;
              break;
            }
            case 'up':
            case 'down': {
              events.keypress(action.kind);
              error = undefined;
              const up = action.kind === 'up';
              const at = choiceAt(value);
              if (at === -1) {
                value = up ? keys.at(-1)! : keys[0]!;
              } else if (loop || (up ? at !== 0 : at !== size - 1)) {
                const offset = up ? -1 : 1;
                value = keys[(at + offset + size) % size]!;
              }
              // The picked key replaces the line, which is what the next
              // keystroke edits.
              line = value;
              break;
            }
            case 'enter': {
              events.keypress('enter');
              if (choiceAt(value) !== -1) {
                settled = true;
                error = undefined;
              } else {
                error = value === '' ? 'empty' : 'unknown';
                // The rejected line is handed back for the user to fix.
                line = value;
              }
              break;
            }
          }
        }
        await setImmediate();

        const screen = getScreen();
        expect(screen.includes(EMPTY_ERROR)).toBe(error === 'empty');
        expect(screen.includes(UNKNOWN_ERROR)).toBe(error === 'unknown');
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
