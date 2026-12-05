import { describe, expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  useChoiceList,
  useKeypress,
  isDownKey,
  isEnterKey,
  isSpaceKey,
  isUpKey,
  Separator,
  type Choice,
} from '../index.ts';

describe('useChoiceList (Proxy choices, fluent setActive, in-place loops)', () => {
  it('supports active.next().setActive() and for-of choice.update() loops while keeping active synced', async () => {
    type CheckedChoice = Choice<string> & { checked?: boolean };

    const togglePrompt = createPrompt<
      Array<{ value: string; checked: boolean }>,
      { choices: ReadonlyArray<string | CheckedChoice | Separator>; loop?: boolean }
    >((config, done) => {
      const { choices, active } = useChoiceList(config.choices, {
        loop: config.loop ?? false,
        extend: (_choice, raw: CheckedChoice | undefined) => ({
          checked: raw?.checked ?? false,
        }),
      });

      if (!active) {
        throw new Error('no choices');
      }

      useKeypress((key) => {
        if (isEnterKey(key)) {
          done(choices.map(({ value, checked }) => ({ value, checked })));
        } else if (isDownKey(key)) {
          active.next().setActive();
        } else if (isUpKey(key)) {
          active.prev().setActive();
        } else if (isSpaceKey(key)) {
          if (active.isSelectable()) {
            active.update({ checked: !active.checked });
          }
        } else if (key.name === 'i') {
          for (const choice of choices) {
            if (choice.isSelectable()) {
              choice.update({ checked: !choice.checked });
            }
          }
        }
      });

      return `${active.index}:${active.value}:${String(active.checked)}`;
    });

    const { answer, events, getScreen } = await render(togglePrompt, {
      choices: [new Separator(), 'a', new Separator(), 'b'],
    });

    expect(getScreen()).toBe('1:a:false');

    // Toggle twice in place via active.update()
    events.keypress('space');
    expect(getScreen()).toBe('1:a:true');
    events.keypress('space');
    expect(getScreen()).toBe('1:a:false');

    // Bulk toggle via `for (const choice of choices) choice.update(...)`
    events.keypress('i');
    expect(getScreen()).toBe('1:a:true');

    // Fluent chained navigation past separator + non-looping edge
    events.keypress('down');
    expect(getScreen()).toBe('3:b:true');
    events.keypress('space');
    expect(getScreen()).toBe('3:b:false');
    events.keypress('down');
    expect(getScreen()).toBe('3:b:false');

    events.keypress('enter');
    await expect(answer).resolves.toEqual([
      { value: 'a', checked: true },
      { value: 'b', checked: false },
    ]);
  });

  it('presents pure data to Object.keys, JSON.stringify, and toEqual while blocking direct mutation', async () => {
    const inspectPrompt = createPrompt<
      {
        choice: unknown;
        keys: string[];
        symbols: symbol[];
        json: string;
        mutationThrew: boolean;
      },
      { choices: ReadonlyArray<string> }
    >((config, done) => {
      const { choices } = useChoiceList(config.choices);
      const [first] = choices;

      useKeypress((key) => {
        if (isEnterKey(key) && first) {
          let mutationThrew = false;
          try {
            first.name = 'tampered';
          } catch (error: unknown) {
            mutationThrew = error instanceof TypeError;
          }

          done({
            choice: first,
            keys: Object.keys(first),
            symbols: Object.getOwnPropertySymbols(first),
            json: JSON.stringify(first),
            mutationThrew,
          });
        }
      });

      return 'inspect';
    });

    const { answer, events } = await render(inspectPrompt, {
      choices: ['apple'],
    });

    events.keypress('enter');
    const result = await answer;

    expect(result.keys).toEqual(['value', 'name', 'short', 'disabled']);
    expect(result.symbols).toEqual([]);
    expect(result.json).toBe(
      '{"value":"apple","name":"apple","short":"apple","disabled":false}',
    );
    expect(result.choice).toEqual({
      value: 'apple',
      name: 'apple',
      short: 'apple',
      disabled: false,
    });
    expect(result.mutationThrew).toBe(true);
  });
});
