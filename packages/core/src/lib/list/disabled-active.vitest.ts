import { expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import { createPrompt, isEnterKey, useKeypress, Separator } from '../../index.ts';
import { useListPrompt } from './index.ts';

it.each([
  { choices: ['a', 'b'], expected: 'b' },
  { choices: ['a'], expected: undefined },
])('moves off a disabled active choice: $choices', async ({ choices, expected }) => {
  const prompt = createPrompt<string | undefined, { choices: string[] }>(
    (config, done) => {
      const { active, page } = useListPrompt({
        choices: config.choices,
        renderItem: ({ item, isActive }) =>
          Separator.isSeparator(item) ? '' : `${isActive ? '>' : ' '} ${item.name}`,
      });
      useKeypress((key) => {
        if (isEnterKey(key)) done(active?.value);
        else if (key.name === 'x') active?.update({ disabled: true });
      });
      return page;
    },
  );
  const { answer, events } = await render(prompt, { choices });
  events.type('x');
  events.keypress('enter');
  await expect(answer).resolves.toBe(expected);
});
