import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import password from './src/index.ts';

// The mask toggle edits nothing: whatever key it is bound to, pressing it
// anywhere in a run leaves readline's line and cursor as the run without it.

type Key = string | { name: string; ctrl: true };

// Letters, cursor moves and readline's editing chords: kill (ctrl+w, ctrl+u),
// yank (ctrl+y), home and end (ctrl+a, ctrl+e).
const keys: ReadonlyArray<Key> = [
  'a',
  'b',
  'r',
  'left',
  'right',
  'backspace',
  'tab',
  { name: 'a', ctrl: true },
  { name: 'e', ctrl: true },
  { name: 'u', ctrl: true },
  { name: 'w', ctrl: true },
  { name: 'y', ctrl: true },
];

// Keys a toggle can be bound to, each one an edit when it is not the toggle.
const toggles: ReadonlyArray<Key> = [
  { name: 't', ctrl: true },
  'r',
  'tab',
  { name: 'a', ctrl: true },
  { name: 'u', ctrl: true },
  { name: 'w', ctrl: true },
];

const sameKey = (a: Key, b: Key) => JSON.stringify(a) === JSON.stringify(b);

const scenarioArb = fc.constantFrom(...toggles).chain((toggle) =>
  fc.record({
    toggle: fc.constant(toggle),
    // Each key with whether the toggle is pressed right before it.
    steps: fc.array(
      fc.record({
        key: fc.constantFrom(...keys.filter((key) => !sameKey(key, toggle))),
        toggleBefore: fc.boolean(),
      }),
      { maxLength: 8 },
    ),
    toggleAtEnd: fc.boolean(),
  }),
);

// Run the keys, then type a marker: the answer shows the line and, by where
// the marker landed, the cursor.
async function lineAndCursor(toggle: Key, run: ReadonlyArray<Key>): Promise<string> {
  const { answer, events } = await render(password, {
    message: 'Password',
    mask: true,
    theme: { shortcuts: { toggleMask: toggle } },
  });
  for (const key of run) {
    if (typeof key === 'string' && key.length === 1) events.type(key);
    else events.keypress(key);
  }
  events.type('|');
  events.keypress('enter');
  return answer;
}

test.prop([scenarioArb], { numRuns: 40 })(
  'pressing the toggle key anywhere leaves the line and the cursor as without it',
  async ({ toggle, steps, toggleAtEnd }) => {
    const withoutToggle = steps.map(({ key }) => key);
    const withToggle = steps.flatMap(({ key, toggleBefore }) =>
      toggleBefore ? [toggle, key] : [key],
    );
    if (toggleAtEnd) withToggle.push(toggle);

    expect(await lineAndCursor(toggle, withToggle)).toBe(
      await lineAndCursor(toggle, withoutToggle),
    );
  },
);
