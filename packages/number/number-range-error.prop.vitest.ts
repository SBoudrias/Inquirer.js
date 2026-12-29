import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import number from './src/index.ts';

// A bound the config carries: a magnitude and a sign. `min` and `max` are
// drawn independently — either may be absent — because the range error may
// only name the bounds that were actually set: an absent one is an infinity
// inside the check, and no infinity belongs in a message a person reads.
// Zero is a magnitude like any other: `0` is a bound a config can set, and the
// falsy zero is the one a `if (config.min)` check would drop.
const bound = fc.tuple(fc.integer({ min: 0, max: 99 }), fc.boolean());

type RangeCase = { bounds: { min?: number; max?: number }; typed: number };

const rangeCase = fc
  .tuple(
    fc.option(bound, { nil: undefined }),
    fc.option(bound, { nil: undefined }),
    fc.integer({ min: 1, max: 99 }),
    fc.boolean(),
  )
  .filter(([min, max]) => min !== undefined || max !== undefined)
  .map(([min, max, offset, above]): RangeCase => {
    const bounds: { min?: number; max?: number } = {};
    // `0 - magnitude` rather than `-magnitude`: a zero bound has no sign, so a
    // failing case reads as `0` and not as the signed `-0`.
    if (min !== undefined) bounds.min = min[1] ? min[0] : 0 - min[0];
    if (max !== undefined) bounds.max = max[1] ? max[0] : 0 - max[0];

    // A value outside the range, on the side of a bound that is set — when
    // both are set, the side the last boolean picks.
    const typed =
      bounds.min !== undefined && (bounds.max === undefined || !above)
        ? bounds.min - offset
        : bounds.max! + offset;

    return { bounds, typed };
  })
  // Equal bounds would read the same number twice in the message, so those
  // configs say nothing about which bound is named.
  .filter(({ bounds }) => bounds.min !== bounds.max);

// Type the value, press enter, and report the error line the prompt shows.
async function errorLineFor(config: RangeCase): Promise<string> {
  const signal = new AbortController();
  const { answer, events, getScreen, nextRender } = await render(
    number,
    { message: 'How many', ...config.bounds },
    { signal: signal.signal },
  );

  events.type(String(config.typed));
  events.keypress('enter');
  await nextRender();
  const screen = getScreen();

  signal.abort();
  await answer.catch(() => {});

  // The prompt renders the status line first, then the error under it.
  return screen.split('\n').slice(1).join(' ').replace(/^>\s*/, '');
}

test.prop([rangeCase], { numRuns: 40 })(
  'the range error names exactly the bounds the config set, and never an infinity',
  async (config) => {
    const error = await errorLineFor(config);

    // What the config itself says the message may mention: the decimal form of
    // each bound that was set, and nothing else numeric.
    const setBounds = [config.bounds.min, config.bounds.max]
      .filter((bound) => bound !== undefined)
      .map(String);

    expect(error).not.toMatch(/infinity/iu);
    expect(error.match(/-?\d+(?:\.\d+)?/g) ?? []).toEqual(
      expect.arrayContaining(setBounds),
    );
    expect(new Set(error.match(/-?\d+(?:\.\d+)?/g) ?? [])).toEqual(new Set(setBounds));
  },
);
