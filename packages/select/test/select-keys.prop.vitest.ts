import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import select from '../src/index.ts';

type Choice = { name: string; value: string };

// Keys a list prompt does not handle: they type nothing into readline's line,
// so they must leave the highlighted choice where it is.
const noopKeys = [
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
  'delete',
  'escape',
] as const;

const choicesOf = (count: number): Choice[] =>
  Array.from({ length: count }, (_, index) => ({
    name: `c${index}`,
    value: `v${index}`,
  }));

// A list of at least two choices, a walk down it to a choice that is not the
// first (where a jump back to the top would show), and a key to press there.
const scenarioArb = fc.integer({ min: 2, max: 8 }).chain((count) =>
  fc.record({
    choices: fc.constant(choicesOf(count)),
    downs: fc.integer({ min: 1, max: count - 1 }),
    key: fc.constantFrom(...noopKeys),
  }),
);

// The prompt's screen just before Enter, and the choice it answers with.
async function pick(
  choices: ReadonlyArray<Choice>,
  keys: ReadonlyArray<string>,
  config: { loop?: boolean } = {},
): Promise<{ screen: string; value: string }> {
  const { answer, events, getScreen } = await render(select, {
    message: 'Pick',
    choices,
    ...config,
  });

  for (const key of keys) {
    events.keypress(key);
  }
  const screen = getScreen();
  events.keypress('enter');
  return { screen, value: await answer };
}

test.prop([scenarioArb], { numRuns: 40 })(
  'a key that types nothing leaves the highlighted choice and the screen alone',
  async ({ choices, downs, key }) => {
    const walked = Array.from({ length: downs }, () => 'down');
    const without = await pick(choices, walked);
    const pressed = await pick(choices, [...walked, key]);

    // The oracle: the same run without the key.
    expect(pressed.screen).toBe(without.screen);
    expect(pressed.value).toBe(without.value);
    // The walk itself lands on the choice the arrows count to.
    expect(pressed.value).toBe(`v${downs}`);
  },
);

test.prop([fc.integer({ min: 2, max: 8 }), fc.constantFrom('up', 'down')], {
  numRuns: 40,
})(
  'an arrow stopped at the edge of a list that does not loop leaves the highlighted choice and the screen alone',
  async (count, key) => {
    const choices = choicesOf(count);
    // With `loop: false` the list stops at its first choice going up and its
    // last one going down.
    const walked = Array.from({ length: count - 1 }, () =>
      key === 'up' ? 'up' : 'down',
    );
    const without = await pick(choices, walked, { loop: false });
    const pressed = await pick(choices, [...walked, key], { loop: false });

    expect(pressed.screen).toBe(without.screen);
    expect(pressed.value).toBe(without.value);
    expect(pressed.value).toBe(key === 'up' ? 'v0' : `v${count - 1}`);
  },
);
