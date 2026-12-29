import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import { ValidationError } from '@inquirer/core';
import rawlist, { Separator } from './src/index.ts';

// A choice rawlist cannot select: disabled either with the bare flag or with a
// reason label. A list of these, padded with separators and sometimes a
// `default` pointing straight at one of them, is a list the prompt cannot
// offer at all.
const label = fc.string({
  unit: fc.constantFrom(...'abcXYZ '.split('')),
  minLength: 1,
  maxLength: 5,
});
const disabledChoice = fc
  .tuple(label, fc.oneof(fc.constant(true), label))
  .map(([text, disabled]) => ({ name: `choice-${text}`, disabled }));

type Unselectable = { name: string; value: number; disabled: true | string };
type Entry = Unselectable | Separator;

const unselectableList: fc.Arbitrary<Array<Entry>> = fc
  .array(fc.oneof(disabledChoice, fc.constant(new Separator())), {
    minLength: 1,
    maxLength: 6,
  })
  .map((entries) =>
    entries.map((entry, index) =>
      entry instanceof Separator ? entry : { ...entry, value: index },
    ),
  );

// Render the list and report the error the prompt refused it with — `undefined`
// when the prompt accepted it instead of refusing.
async function rejection(entries: ReadonlyArray<Entry>, defaultIndex: number) {
  const chosen = entries[defaultIndex % entries.length];
  const { answer } = await render(rawlist, {
    message: 'Pick',
    choices: entries,
    // A `default` pointing at a disabled choice is one of the ways a caller
    // ends up with a list that has nothing to select.
    ...(chosen instanceof Separator || chosen === undefined
      ? {}
      : { default: chosen.value }),
  });

  return answer.then(
    () => null,
    (error: unknown) => error,
  );
}

test.prop([unselectableList, fc.nat()], { numRuns: 40 })(
  'a list with nothing selectable is refused, and the error names rawlist alone',
  async (entries, defaultIndex) => {
    const error = await rejection(entries, defaultIndex);

    // The prompt is rawlist, so its refusal must say so — and must not carry
    // the name of any sibling prompt a copy-paste could have left there.
    expect(error).toBeInstanceOf(ValidationError);
    const message = error instanceof Error ? error.message : '';
    expect(message).toContain('[rawlist prompt]');
    expect(message).not.toMatch(/\[(?!rawlist prompt\])\w+ prompt\]/u);
  },
);
