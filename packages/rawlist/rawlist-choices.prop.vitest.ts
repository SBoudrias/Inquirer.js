import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import { ValidationError } from '@inquirer/core';
import rawlist, { Separator } from './src/index.ts';

// An entry of the config: an object choice (its name, key and short optional,
// its key allowed to carry surrounding whitespace), a primitive choice, or a
// separator.
type Spec =
  | {
      kind: 'object';
      name?: string;
      value: string;
      key?: string;
      short?: string;
      disabled: boolean | string;
    }
  | { kind: 'number'; raw: number }
  | { kind: 'string'; raw: string }
  | { kind: 'separator' };

type Item = {
  name: string;
  short: string;
  value: string | number;
  key: string;
  disabled: boolean | string;
};

const padArb = fc.constantFrom('', ' ', '  ');
// Keys that collide once trimmed: `a` and ` a ` are different keys that the
// trimmed-input fallback would confuse (#2622).
const keyArb = fc
  .tuple(padArb, fc.constantFrom('a', 'b', 'ab', '1'), padArb)
  .map(([before, base, after]) => `${before}${base}${after}`);

const nameArb = fc.constantFrom('one', 'two', 'three', 'four');

const disabledArb = fc.constantFrom<boolean | string>(
  false,
  false,
  false,
  true,
  'sold out',
);

const objectSpecArb: fc.Arbitrary<Spec> = fc
  .tuple(
    fc.option(nameArb, { nil: undefined }),
    fc.option(keyArb, { nil: undefined }),
    fc.option(nameArb, { nil: undefined }),
    disabledArb,
  )
  .map(([name, key, short, disabled]) => ({
    kind: 'object',
    ...(name === undefined ? {} : { name }),
    value: 'unused',
    ...(key === undefined ? {} : { key }),
    ...(short === undefined ? {} : { short }),
    disabled,
  }));

const specArb: fc.Arbitrary<Spec> = fc.oneof(
  objectSpecArb,
  fc.integer({ min: 0, max: 40 }).map((raw): Spec => ({ kind: 'number', raw })),
  nameArb.map((raw): Spec => ({ kind: 'string', raw })),
  fc.constant<Spec>({ kind: 'separator' }),
);

const rowsArb = fc
  .array(specArb, { minLength: 1, maxLength: 6 })
  .filter((rows) => rows.some((row) => row.kind !== 'separator'));

function toItems(rows: ReadonlyArray<Spec>): Array<Item> {
  const items: Array<Item> = [];
  for (const row of rows) {
    if (row.kind === 'separator') continue;
    const position = String(items.length + 1);
    if (row.kind === 'object') {
      const value = `v${items.length}`;
      const name = row.name ?? value;
      items.push({
        name,
        short: row.short ?? name,
        value,
        key: row.key ?? position,
        disabled: row.disabled,
      });
    } else {
      const name = String(row.raw);
      items.push({
        name,
        short: name,
        value: row.raw,
        key: position,
        disabled: false,
      });
    }
  }
  return items;
}

function toChoices(rows: ReadonlyArray<Spec>): Array<
  | {
      name?: string;
      value: string;
      key?: string;
      short?: string;
      disabled?: boolean | string;
    }
  | number
  | string
  | Separator
> {
  const choices: Array<
    | {
        name?: string;
        value: string;
        key?: string;
        short?: string;
        disabled?: boolean | string;
      }
    | number
    | string
    | Separator
  > = [];
  let itemIndex = 0;
  for (const row of rows) {
    if (row.kind === 'separator') {
      choices.push(new Separator());
      continue;
    }
    if (row.kind === 'object') {
      choices.push({
        ...(row.name === undefined ? {} : { name: row.name }),
        value: `v${itemIndex}`,
        ...(row.key === undefined ? {} : { key: row.key }),
        ...(row.short === undefined ? {} : { short: row.short }),
        disabled: row.disabled,
      });
    } else {
      choices.push(row.raw);
    }
    itemIndex += 1;
  }
  return choices;
}

// A typed line built from the list: one of its keys (exact, padded or
// trimmed), a plain digit line (an index in range, past the last, or below
// the first), or arbitrary short text.
const scenarioArb = rowsArb.chain((rows) => {
  const items = toItems(rows);
  const pickArb = fc.integer({ min: 0, max: items.length - 1 });
  return fc.tuple(
    fc.constant(rows),
    fc.oneof(
      pickArb.chain((index) => {
        const key = items[index]!.key;
        return fc.constantFrom(key, ` ${key}`, `${key} `, ` ${key} `, key.trim());
      }),
      fc.integer({ min: 0, max: items.length + 1 }).map(String),
      fc.string({
        unit: fc.constantFrom(...'ab 12'.split('')),
        minLength: 1,
        maxLength: 4,
      }),
    ),
  );
});

// The visible text a key or a typed line compares as: styling is display
// only, and the screen composes what it paints.
function visible(text: string): string {
  return stripVTControlCharacters(text).normalize();
}

// The reference model of rawlist's lookup: an exact key first, then a key
// matching the trimmed line, then a 1-based index into the choices; disabled
// choices resolve but cannot be submitted.
function resolve(
  items: ReadonlyArray<Item>,
  input: string,
): { item: Item | undefined; index: number } {
  const exact = items.findIndex((item) => visible(item.key) === input.normalize());
  if (exact !== -1) return { item: items[exact], index: exact };
  const trimmed = input.trim();
  const byTrimmed = items.findIndex((item) => visible(item.key) === trimmed.normalize());
  if (byTrimmed !== -1) return { item: items[byTrimmed], index: byTrimmed };
  if (/^\d+$/.test(trimmed)) {
    const index = Number.parseInt(trimmed, 10) - 1;
    return { item: items[index], index };
  }
  return { item: undefined, index: -1 };
}

function disabledLabel(disabled: boolean | string): string {
  return typeof disabled === 'string' ? disabled : '(disabled)';
}

test.prop([scenarioArb], { numRuns: 60 })(
  'a typed line settles on the choice the reference model picks, exact key before trimmed',
  async ([rows, typed]) => {
    // Only lists with a selectable choice render: an all-disabled list is
    // the separate property below.
    if (!toItems(rows).some((item) => !item.disabled)) return;

    const items = toItems(rows);
    const model = resolve(items, typed);

    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      rawlist,
      { message: 'Pick', choices: toChoices(rows) },
      { signal: signal.signal },
    );

    let settled: { value: string | number } | undefined;
    void answer.then(
      (value) => {
        settled = { value };
      },
      () => {},
    );

    try {
      events.type(typed);

      // The listed rows are the normalized choices: their key, their stringified
      // name and the disabled label. Only trailing whitespace is trimmed: the
      // key itself may carry surrounding spaces.
      const lines = getScreen()
        .split('\n')
        .map((line) => line.trimEnd());
      for (const item of items) {
        const row = `  ${item.key}) ${item.name}`;
        expect(lines).toContain(
          item.disabled ? `${row} ${disabledLabel(item.disabled)}` : row,
        );
      }

      events.keypress('enter');
      await setImmediate();
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }

    // A disabled or unknown choice can never settle the prompt.
    const shouldSettle = model.item !== undefined && !model.item.disabled;
    if (shouldSettle) {
      expect(settled, `"${typed}" must settle on the modeled choice`).toEqual({
        value: model.item!.value,
      });
    } else {
      expect(settled, `"${typed}" must not settle the prompt`).toBeUndefined();
    }
  },
);

// A list whose choices are all disabled must be rejected at render instead of
// rendering a prompt nothing can answer (#2494).
test.prop(
  [
    fc
      .array(fc.constantFrom('disabled', 'disabled', 'separator'), {
        minLength: 1,
        maxLength: 5,
      })
      .filter((kinds) => kinds.includes('disabled')),
  ],
  { numRuns: 30 },
)('a list with only disabled choices rejects with a ValidationError', async (kinds) => {
  const choices: Array<
    { value: string; name: string; disabled: boolean | string } | Separator
  > = [];
  for (const [index, kind] of kinds.entries()) {
    if (kind === 'separator') {
      choices.push(new Separator());
      continue;
    }
    choices.push({
      value: `v${index}`,
      name: `c${index}`,
      disabled: index % 2 === 0 ? true : 'closed',
    });
  }

  const { answer } = await render(rawlist, { message: 'Pick', choices });

  // The rejection is immediate: an unresolvable prompt would stay pending.
  const outcome = await Promise.race([
    answer.then(
      (value) => ({ status: 'resolved' as const, value }),
      (error: unknown) => ({ status: 'rejected' as const, error }),
    ),
    setImmediate().then(() => ({ status: 'waiting' as const })),
  ]);
  expect(outcome.status).toBe('rejected');
  if (outcome.status === 'rejected') {
    expect(outcome.error).toBeInstanceOf(ValidationError);
  }
});
