import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import type { Context } from '@inquirer/type';
import inquirer from 'inquirer';
import type { Answers, Question } from 'inquirer';
import checkbox, { Separator } from './src/index.ts';

function disabledLabel(disabled: boolean | string): string {
  return typeof disabled === 'string' ? disabled : '(disabled)';
}

// The two checkbox glyphs: `◉` checked, `◯` unchecked, `◎` checked while
// disabled and `-` disabled unchecked.
function glyph(disabled: boolean | string, checked: boolean): string {
  if (disabled) return checked ? '◎' : '-';
  return checked ? '◉' : '◯';
}

// --- the checkbox prompt itself -------------------------------------------

// An entry of the config: an object choice, a primitive choice (a number, as
// the README documents, or a string) or a separator.
type Spec =
  | {
      kind: 'object';
      name?: string;
      value: string;
      disabled: boolean | string;
      checked: boolean;
    }
  | { kind: 'number'; raw: number }
  | { kind: 'string'; raw: string }
  | { kind: 'separator' };

type Item = {
  name: string;
  value: string | number;
  disabled: boolean | string;
  checked: boolean;
};

const nameArb = fc.string({
  unit: fc.constantFrom(...'abc'.split('')),
  minLength: 1,
  maxLength: 2,
});

const disabledArb = fc.constantFrom<boolean | string>(
  false,
  false,
  false,
  true,
  'sold out',
);

const specArb: fc.Arbitrary<Spec> = fc.oneof(
  fc
    .tuple(fc.option(nameArb, { nil: undefined }), disabledArb, fc.boolean())
    .map(([name, disabled, checked]): Spec => ({
      kind: 'object',
      ...(name === undefined ? {} : { name }),
      value: 'unused',
      disabled,
      checked,
    })),
  fc.integer({ min: 0, max: 40 }).map((raw): Spec => ({ kind: 'number', raw })),
  nameArb.map((raw): Spec => ({ kind: 'string', raw })),
  fc.constant<Spec>({ kind: 'separator' }),
);

// At least one selectable choice: a list with none rejects at render.
const isSelectable = (row: Spec): boolean =>
  row.kind !== 'separator' && (row.kind !== 'object' || !row.disabled);

const rowsArb = fc
  .array(specArb, { minLength: 1, maxLength: 6 })
  .filter((rows) => rows.some(isSelectable));

// Keys a user presses: digits, the all/invert shortcuts, space and down.
const keysArb = fc.array(fc.constantFrom(...'1234ai'.split(''), 'space', 'down'), {
  maxLength: 5,
});

function toItems(rows: ReadonlyArray<Spec>): Array<Item> {
  const items: Array<Item> = [];
  for (const row of rows) {
    if (row.kind === 'separator') continue;
    if (row.kind === 'object') {
      const value = `v${items.length}`;
      items.push({
        name: row.name ?? value,
        value,
        disabled: row.disabled,
        checked: row.checked,
      });
    } else {
      const name = String(row.raw);
      items.push({ name, value: row.raw, disabled: false, checked: false });
    }
  }
  return items;
}

function toChoices(
  rows: ReadonlyArray<Spec>,
): Array<
  | { name?: string; value: string; disabled: boolean | string; checked: boolean }
  | number
  | string
  | Separator
> {
  const choices: Array<
    | { name?: string; value: string; disabled: boolean | string; checked: boolean }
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
        disabled: row.disabled,
        checked: row.checked,
      });
    } else {
      choices.push(row.raw);
    }
    itemIndex += 1;
  }
  return choices;
}

type Model = { items: ReadonlyArray<Item>; active: number; checked: Array<boolean> };

// The reference model: a digit toggles the 1-based item unless it is
// disabled, `a` checks every selectable item or unchecks them all when none
// is left unchecked, `i` inverts the selectable ones, space toggles the
// active item, and down moves to the next selectable item (wrapping).
function applyKey(model: Model, key: string): void {
  const { items, checked } = model;
  if (key === 'down') {
    for (let step = 1; step <= items.length; step++) {
      const next = (model.active + step) % items.length;
      if (!items[next]!.disabled) {
        model.active = next;
        return;
      }
    }
    return;
  }
  if (key === 'a') {
    const selectAll = items.some((item, index) => !item.disabled && !checked[index]);
    for (const [index, item] of items.entries()) {
      if (!item.disabled) checked[index] = selectAll;
    }
    return;
  }
  if (key === 'i') {
    for (const [index, item] of items.entries()) {
      if (!item.disabled) checked[index] = !checked[index];
    }
    return;
  }
  if (key === 'space') {
    checked[model.active] = !checked[model.active];
    return;
  }
  const index = Number(key) - 1;
  const item = items[index];
  if (item === undefined || item.disabled) return;
  model.active = index;
  checked[index] = !checked[index];
}

function modelRows(model: Model): Array<string> {
  return model.items.map((item, index) => {
    const cursor = index === model.active ? '❯' : '';
    const label = item.disabled ? ` ${disabledLabel(item.disabled)}` : '';
    return `${cursor}${glyph(item.disabled, model.checked[index]!)} ${item.name}${label}`;
  });
}

test.prop([rowsArb, keysArb], { numRuns: 60 })(
  'the choices, boxes and answer after the keys equal the reference model',
  async (rows, keys) => {
    const items = toItems(rows);
    const model: Model = {
      items,
      active: items.findIndex((item) => !item.disabled),
      checked: items.map((item) => item.checked),
    };

    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      checkbox,
      { message: 'Pick', choices: toChoices(rows) },
      { signal: signal.signal },
    );

    try {
      const rowsOf = (): Array<string> =>
        getScreen()
          .split('\n')
          .map((line) => line.trim());

      // The initial list: every choice under its stringified name, checked or
      // disabled as the config says, the cursor on the first selectable one.
      expect(rowsOf()).toEqual(expect.arrayContaining(modelRows(model)));
      expect(rowsOf().filter((row) => row.startsWith('❯'))).toEqual([
        modelRows(model)[model.active],
      ]);

      for (const key of keys) {
        events.keypress(key);
        applyKey(model, key);
      }

      expect(rowsOf()).toEqual(expect.arrayContaining(modelRows(model)));
      expect(rowsOf().filter((row) => row.startsWith('❯'))).toEqual([
        modelRows(model)[model.active],
      ]);

      events.keypress('enter');
      await expect(answer).resolves.toEqual(
        items.filter((_, index) => model.checked[index]).map((item) => item.value),
      );
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);

// --- the legacy adapter: choices recomputed from the current answers ------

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

// A choice of the adapter question: its `disabled` is a boolean, a string, or
// a function receiving the current answers — the form the README documents and
// the latest answers decide.
type DisabledSpec =
  | { kind: 'literal'; value: boolean | string }
  | { kind: 'getter'; when: 'small' | 'large'; value: boolean | string };

type AdapterSpec =
  | { kind: 'object'; name?: string; value: string; disabled: DisabledSpec }
  | { kind: 'number'; raw: number }
  | { kind: 'string'; raw: string };

type AdapterItem = {
  name: string;
  value: string | number;
  disabled: boolean | string;
};

const adapterDisabledArb: fc.Arbitrary<DisabledSpec> = fc.oneof(
  disabledArb.map((value): DisabledSpec => ({ kind: 'literal', value })),
  fc
    .tuple(fc.constantFrom<'small' | 'large'>('small', 'large'), disabledArb)
    .map(([when, value]): DisabledSpec => ({ kind: 'getter', when, value })),
);

const adapterSpecArb: fc.Arbitrary<AdapterSpec> = fc.oneof(
  fc
    .tuple(fc.option(nameArb, { nil: undefined }), adapterDisabledArb)
    .map(([name, disabled]): AdapterSpec => ({
      kind: 'object',
      ...(name === undefined ? {} : { name }),
      value: 'unused',
      disabled,
    })),
  fc.integer({ min: 0, max: 40 }).map((raw): AdapterSpec => ({ kind: 'number', raw })),
  nameArb.map((raw): AdapterSpec => ({ kind: 'string', raw })),
);

const sizeArb = fc.constantFrom<'small' | 'large'>('small', 'large');

function resolveDisabled(disabled: DisabledSpec, size: string): boolean | string {
  if (disabled.kind === 'literal') return disabled.value;
  return size === disabled.when ? disabled.value : false;
}

function toAdapterItems(
  specs: ReadonlyArray<AdapterSpec>,
  size: string,
): Array<AdapterItem> {
  return specs.map((spec, index) => {
    if (spec.kind === 'object') {
      const value = `v${index}`;
      return {
        name: spec.name ?? value,
        value,
        disabled: resolveDisabled(spec.disabled, size),
      };
    }
    return {
      name: String(spec.raw),
      value: spec.raw,
      disabled: false,
    };
  });
}

function toAdapterChoices(specs: ReadonlyArray<AdapterSpec>): Array<unknown> {
  return specs.map((spec, index) => {
    if (spec.kind !== 'object') return spec.raw;
    const choice = {
      ...(spec.name === undefined ? {} : { name: spec.name }),
      value: `v${index}`,
    };
    if (spec.disabled.kind === 'literal') {
      return { ...choice, disabled: spec.disabled.value };
    }
    const { when, value } = spec.disabled;
    return {
      ...choice,
      disabled: (answers: Answers) => (answers['size'] === when ? value : false),
    };
  });
}

const adapterScenarioArb = fc
  .tuple(sizeArb, fc.array(adapterSpecArb, { minLength: 1, maxLength: 4 }))
  .filter(
    ([size, specs]) =>
      specs.some((spec) => spec.kind === 'object' && spec.disabled.kind === 'getter') &&
      toAdapterItems(specs, size).some((item) => !item.disabled),
  );

test.prop([adapterScenarioArb], { numRuns: 30 })(
  'a checkbox question lists the choices resolved from the current answers',
  async ([size, specs]) => {
    const items = toAdapterItems(specs, size);

    const signal = new AbortController();
    const { answer, events, getScreen, nextRender } = await render(
      adapterPrompt,
      {
        questions: [
          { type: 'input', name: 'size', message: 'Size' },
          {
            type: 'checkbox',
            name: 'toppings',
            message: 'Toppings',
            choices: toAdapterChoices(specs),
          },
        ],
      },
      { signal: signal.signal },
    );

    try {
      events.type(size);
      events.keypress('enter');
      await nextRender();

      // The list the current answers resolve: every name stringified, the
      // answers-disabled choices marked, the cursor on the first selectable one.
      const lines = getScreen()
        .split('\n')
        .map((line) => line.trim());
      items.forEach((item, index) => {
        const label = item.disabled ? ` ${disabledLabel(item.disabled)}` : '';
        expect(lines).toContain(
          index === items.findIndex((entry) => !entry.disabled)
            ? `❯${glyph(item.disabled, false)} ${item.name}${label}`
            : `${glyph(item.disabled, false)} ${item.name}${label}`,
        );
      });

      events.keypress('a');
      events.keypress('enter');
      await expect(answer).resolves.toEqual({
        size,
        toppings: items.filter((item) => !item.disabled).map((item) => item.value),
      });
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
