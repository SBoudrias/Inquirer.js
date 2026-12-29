import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import type { Context } from '@inquirer/type';
import inquirer from 'inquirer';
import type { Answers, Question } from 'inquirer';
import select, { Separator } from '../src/index.ts';

// An entry of the config: an object choice, a primitive choice (a number, as
// the README documents, or a string) or a separator. Primitive choices are
// listed by their stringified name, so the model stringifies them too.
type Spec =
  | { kind: 'object'; name: string; disabled: boolean | string }
  | { kind: 'number'; raw: number }
  | { kind: 'string'; raw: string }
  | { kind: 'separator' };

type Item = {
  name: string;
  value: string | number;
  disabled: boolean | string;
};

// Half the names are number look-alikes — a line that outgrows the list's
// length, or sits below the first index, must search those names (#2642) —
// and half share a tiny alphabet so prefixes collide (first match wins).
const nameArb = fc.oneof(
  fc.constantFrom('0', '1', '2', '3', '10', '20', '2024', '2025'),
  fc.string({
    unit: fc.constantFrom(...'0123ab'.split('')),
    minLength: 1,
    maxLength: 4,
  }),
);

const disabledArb = fc.constantFrom<boolean | string>(
  false,
  false,
  false,
  true,
  'sold out',
  'closed',
);

const specArb: fc.Arbitrary<Spec> = fc.oneof(
  fc
    .tuple(nameArb, disabledArb)
    .map(([name, disabled]): Spec => ({ kind: 'object', name, disabled })),
  fc.integer({ min: 0, max: 40 }).map((raw): Spec => ({ kind: 'number', raw })),
  nameArb.map((raw): Spec => ({ kind: 'string', raw })),
  fc.constant<Spec>({ kind: 'separator' }),
);

// At least one selectable item: a list with none rejects at render, which
// `select-navigation.prop.vitest.ts` already covers.
const isSelectable = (row: Spec): boolean =>
  row.kind !== 'separator' && (row.kind !== 'object' || !row.disabled);

const rowsArb = fc
  .array(specArb, { minLength: 1, maxLength: 7 })
  .filter((rows) => rows.some(isSelectable));

// What a user could type: short lines over digits and letters, so a line can
// be an index, a prefix of a name, or both at different lengths.
const typedArb = fc.string({
  unit: fc.constantFrom(...'012a'.split('')),
  minLength: 1,
  maxLength: 4,
});

function toItems(rows: ReadonlyArray<Spec>): Array<Item> {
  const items: Array<Item> = [];
  for (const row of rows) {
    if (row.kind === 'separator') continue;
    if (row.kind === 'object') {
      items.push({ name: row.name, value: `v${items.length}`, disabled: row.disabled });
    } else if (row.kind === 'number') {
      items.push({ name: String(row.raw), value: row.raw, disabled: false });
    } else {
      items.push({ name: row.raw, value: row.raw, disabled: false });
    }
  }
  return items;
}

function toChoices(
  rows: ReadonlyArray<Spec>,
): Array<
  | { name: string; value: string | number; disabled: boolean | string }
  | string
  | number
  | Separator
> {
  const choices: Array<
    | { name: string; value: string | number; disabled: boolean | string }
    | string
    | number
    | Separator
  > = [];
  let itemIndex = 0;
  for (const row of rows) {
    if (row.kind === 'separator') {
      choices.push(new Separator());
      continue;
    }
    if (row.kind === 'object') {
      choices.push({ name: row.name, value: `v${itemIndex}`, disabled: row.disabled });
    } else {
      choices.push(row.raw);
    }
    itemIndex += 1;
  }
  return choices;
}

// The reference model of select's line handling, over the items the list
// renders (separators excluded from the digit index): the cursor starts on
// the first selectable item; each typed character either jumps to a 1-based
// index inside the list, or searches the selectable names from the start of
// the lowercased line, first match wins.
function modelActive(items: ReadonlyArray<Item>, typed: string): number {
  let active = items.findIndex((item) => !item.disabled);
  let line = '';
  for (const char of typed) {
    line += char;
    if (/^\d+$/.test(line)) {
      const index = Number(line) - 1;
      if (index >= 0 && index < items.length) {
        if (!items[index]!.disabled) active = index;
        continue;
      }
    }
    const term = line.toLowerCase().normalize();
    const match = items.findIndex(
      (item) => !item.disabled && item.name.toLowerCase().normalize().startsWith(term),
    );
    if (match !== -1) active = match;
  }
  return active;
}

function disabledLabel(disabled: boolean | string): string {
  return typeof disabled === 'string' ? disabled : '(disabled)';
}

test.prop([rowsArb, typedArb], { numRuns: 60 })(
  'a typed line highlights and settles on the choice the reference model picks',
  async (rows, typed) => {
    const items = toItems(rows);
    const active = modelActive(items, typed);

    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      select,
      { message: 'Pick', choices: toChoices(rows), theme: { icon: { cursor: '>' } } },
      { signal: signal.signal },
    );

    try {
      events.type(typed);

      const lines = getScreen()
        .split('\n')
        .map((line) => line.trim());
      // One cursor, on the modeled item.
      expect(lines.filter((line) => line.startsWith('> '))).toEqual([
        `> ${items[active]!.name}`,
      ]);
      // Every choice rendered under its stringified name, disabled ones marked
      // with their label.
      for (const [index, item] of items.entries()) {
        if (index === active) continue;
        expect(lines).toContain(
          item.disabled ? `- ${item.name} ${disabledLabel(item.disabled)}` : item.name,
        );
      }

      events.keypress('enter');
      await expect(answer).resolves.toBe(items[active]!.value);
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);

// --- the legacy adapter: primitive choices --------------------------------

// A prompt function that hands render()'s streams to the legacy adapter, so a
// session of questions runs through the same harness as the prompts.
function adapterPrompt(
  config: { questions: ReadonlyArray<Question> },
  context?: Context,
): Promise<Answers> {
  const promptModule = inquirer.createPromptModule({
    ...(context?.input ? { input: context.input } : {}),
    ...(context?.output ? { output: context.output } : {}),
    ...(context?.signal ? { signal: context.signal } : {}),
  });
  return promptModule(config.questions);
}

// Primitive choices, as the README documents them (numbers, and strings):
// their name is the stringified value, which is what the adapter must hand
// the prompt before it searches or renders the answer line (#2556).
const primitiveChoiceArb = fc.oneof(
  fc.integer({ min: 0, max: 2025 }),
  fc.constantFrom('0', '1', '2', '10', '20', 'a', 'ab'),
);

const primitiveRowsArb = fc
  .array(primitiveChoiceArb, { minLength: 1, maxLength: 5 })
  .filter(
    (rows) =>
      new Set(rows.map((row) => (typeof row === 'number' ? String(row) : row))).size ===
      rows.length,
  );

test.prop([primitiveRowsArb, typedArb], { numRuns: 40 })(
  'a select question in the legacy adapter searches primitive choices by their stringified name',
  async (rows, typed) => {
    const items: Array<Item> = rows.map((raw) => ({
      name: String(raw),
      value: raw,
      disabled: false,
    }));
    const active = modelActive(items, typed);

    const signal = new AbortController();
    const { answer, events } = await render(
      adapterPrompt,
      {
        questions: [
          {
            type: 'select',
            name: 'year',
            message: 'Year',
            choices: rows,
          },
        ],
      },
      { signal: signal.signal },
    );

    try {
      events.type(typed);
      events.keypress('enter');
      await expect(answer).resolves.toEqual({ year: items[active]!.value });
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
