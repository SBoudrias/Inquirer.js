import { describe, expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  useKeypress,
  useRef,
  useState,
  isDownKey,
  isEnterKey,
  isSpaceKey,
  isUpKey,
  Separator,
} from '../../index.ts';
import { useListPrompt } from './index.ts';
import type { Choice } from './index.ts';

describe('useListPrompt', () => {
  it('supports fluent setActive, choices.forEach updates, choiceIndex, and paginated rendering', async () => {
    type CheckedChoice = Choice<string> & { checked?: boolean };

    const togglePrompt = createPrompt<
      Array<{ value: string; checked: boolean }>,
      {
        choices: ReadonlyArray<string | CheckedChoice | Separator>;
        pageSize?: number;
        loop?: boolean;
      }
    >((config, done) => {
      const { choices, active, page } = useListPrompt({
        choices: config.choices,
        pageSize: config.pageSize ?? 3,
        loop: config.loop ?? false,
        extend: (_choice, raw: CheckedChoice | undefined) => ({
          checked: raw?.checked ?? false,
        }),
        renderItem({ item, choiceIndex, isActive }) {
          if (Separator.isSeparator(item)) {
            return `---`;
          }
          const marker = isActive ? '>' : ' ';
          const box = item.checked ? '[x]' : '[ ]';
          return `${marker} ${choiceIndex + 1}. ${box} ${item.name}`;
        },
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
          choices.forEach((choice) => {
            if (choice.isSelectable()) {
              choice.update({ checked: !choice.checked });
            }
          });
        }
      });

      return page;
    });

    const { answer, events, getScreen } = await render(togglePrompt, {
      choices: [new Separator(), 'a', new Separator(), 'b', 'c'],
      pageSize: 3,
    });

    expect(getScreen()).toBe(['---', '> 1. [ ] a', '---'].join('\n'));

    // Toggle twice in place via active.update()
    events.keypress('space');
    expect(getScreen()).toBe(['---', '> 1. [x] a', '---'].join('\n'));
    events.keypress('space');
    expect(getScreen()).toBe(['---', '> 1. [ ] a', '---'].join('\n'));

    // Bulk toggle via `choices.forEach(...)`
    events.keypress('i');
    expect(getScreen()).toBe(['---', '> 1. [x] a', '---'].join('\n'));

    // Fluent chained navigation past separator + pagination scroll
    events.keypress('down');
    expect(getScreen()).toBe(['---', '> 2. [x] b', '  3. [x] c'].join('\n'));
    events.keypress('space');
    expect(getScreen()).toBe(['---', '> 2. [ ] b', '  3. [x] c'].join('\n'));
    events.keypress('down');
    expect(getScreen()).toBe(['---', '  2. [ ] b', '> 3. [x] c'].join('\n'));
    // Non-looping edge stays put
    events.keypress('down');
    expect(getScreen()).toBe(['---', '  2. [ ] b', '> 3. [x] c'].join('\n'));

    events.keypress('enter');
    await expect(answer).resolves.toEqual([
      { value: 'a', checked: true },
      { value: 'b', checked: false },
      { value: 'c', checked: true },
    ]);
  });

  it('re-runs initialActive when the choices reference changes', async () => {
    const batchPrompt = createPrompt<string | undefined, Record<string, never>>(
      (_config, done) => {
        const [batch, setBatch] = useState<ReadonlyArray<string>>([]);
        const { active, page } = useListPrompt({
          choices: batch,
          pageSize: 5,
          loop: false,
          initialActive: (list) => list.find((item) => item.value === 'target'),
          renderItem({ item, isActive }) {
            if (Separator.isSeparator(item)) return item.separator;
            return `${isActive ? '>' : '-'} ${item.name}`;
          },
        });

        useKeypress((key) => {
          if (key.name === 'a') {
            setBatch(['first', 'target', 'last']);
          } else if (key.name === 'b') {
            setBatch(['other1', 'other2']);
          } else if (isEnterKey(key)) {
            done(active?.value);
          }
        });

        return page || '(empty)';
      },
    );

    const { answer, events, getScreen } = await render(batchPrompt, {});

    expect(getScreen()).toBe('(empty)');

    events.keypress('a');
    expect(getScreen()).toBe(['- first', '> target', '- last'].join('\n'));

    events.keypress('b');
    expect(getScreen()).toBe(['> other1', '- other2'].join('\n'));

    events.keypress('enter');
    await expect(answer).resolves.toBe('other1');
  });

  it('keeps the cursor and live updates when a new choices batch is element-equal', async () => {
    const batchPrompt = createPrompt<string | undefined, Record<string, never>>(
      (_config, done) => {
        const [batch, setBatch] = useState<ReadonlyArray<string>>([]);
        const { active, page } = useListPrompt({
          choices: batch,
          pageSize: 5,
          loop: false,
          renderItem({ item, isActive }) {
            if (Separator.isSeparator(item)) return '---';
            return `${isActive ? '>' : '-'} ${item.name}`;
          },
        });

        useKeypress((key) => {
          if (key.name === 'a') {
            setBatch(['first', 'target', 'last']);
          } else if (key.name === 'e') {
            // New array reference holding equal elements: the list store
            // is reused (no proxy rebuild) while the cursor still resets,
            // because the choices reference change marks a new batch.
            setBatch(['first', 'target', 'last'].slice());
          } else if (isDownKey(key)) {
            active?.next().setActive();
          } else if (key.name === 'u') {
            active?.update({ name: 'renamed' });
          } else if (isEnterKey(key)) {
            done(active?.value);
          }
        });

        return page || '(empty)';
      },
    );

    const { answer, events, getScreen } = await render(batchPrompt, {});

    expect(getScreen()).toBe('(empty)');

    events.keypress('a');
    expect(getScreen()).toBe(['> first', '- target', '- last'].join('\n'));

    events.keypress('down');
    expect(getScreen()).toBe(['- first', '> target', '- last'].join('\n'));

    // Element-equal batch: the cursor resets to `first` even though the
    // store was reused.
    events.keypress('e');
    expect(getScreen()).toBe(['> first', '- target', '- last'].join('\n'));

    // The reused store still accepts updates.
    events.keypress('down');
    events.keypress('u');
    expect(getScreen()).toBe(['- first', '> renamed', '- last'].join('\n'));

    events.keypress('enter');
    await expect(answer).resolves.toBe('target');
  });

  it('rebuilds and resets the cursor when a new choices batch is not element-equal', async () => {
    const batchPrompt = createPrompt<string | undefined, Record<string, never>>(
      (_config, done) => {
        const [batch, setBatch] = useState<ReadonlyArray<string>>([]);
        const { active, page } = useListPrompt({
          choices: batch,
          pageSize: 5,
          loop: false,
          renderItem({ item, isActive }) {
            if (Separator.isSeparator(item)) return '---';
            return `${isActive ? '>' : '-'} ${item.name}`;
          },
        });

        useKeypress((key) => {
          if (key.name === 'a') {
            setBatch(['first', 'target', 'last']);
          } else if (key.name === 'c') {
            // Same length, but the element at index 1 differs.
            setBatch(['first', 'changed', 'last']);
          } else if (key.name === 'd') {
            // A longer batch is not element-equal either: rebuild + reset.
            setBatch(['first', 'target', 'last', 'extra']);
          } else if (isDownKey(key)) {
            active?.next().setActive();
          } else if (isEnterKey(key)) {
            done(active?.value);
          }
        });

        return page || '(empty)';
      },
    );

    const { answer, events, getScreen } = await render(batchPrompt, {});

    events.keypress('a');
    events.keypress('down');
    expect(getScreen()).toBe(['- first', '> target', '- last'].join('\n'));

    events.keypress('c');
    expect(getScreen()).toBe(['> first', '- changed', '- last'].join('\n'));

    events.keypress('down');
    events.keypress('d');
    expect(getScreen()).toBe(['> first', '- target', '- last', '- extra'].join('\n'));

    events.keypress('enter');
    await expect(answer).resolves.toBe('first');
  });

  it('blocks direct choice mutation and returns isolated, cloneable data from toData()', async () => {
    const inspectPrompt = createPrompt<
      {
        choice: unknown;
        keys: string[];
        json: string;
        mutationThrew: boolean;
        cloned: unknown;
        liveNameAfterCopyMutation: string;
      },
      { choices: ReadonlyArray<string> }
    >((config, done) => {
      const { choices, page } = useListPrompt({
        choices: config.choices,
        pageSize: 5,
        renderItem({ item }) {
          return Separator.isSeparator(item) ? item.separator : item.name;
        },
      });
      const [first] = choices;

      useKeypress((key) => {
        if (isEnterKey(key) && first) {
          let mutationThrew = false;
          try {
            first.name = 'tampered';
          } catch (error: unknown) {
            mutationThrew = error instanceof TypeError;
          }

          const copy = first.toData();
          const cloned = structuredClone(copy);
          copy.name = 'mutated-copy';

          done({
            choice: first,
            keys: Object.keys(first),
            json: JSON.stringify(first),
            mutationThrew,
            cloned,
            liveNameAfterCopyMutation: first.name,
          });
        }
      });

      return page;
    });

    const { answer, events } = await render(inspectPrompt, {
      choices: ['apple'],
    });

    events.keypress('enter');
    const result = await answer;

    expect(result.keys).toEqual(['value', 'name', 'short', 'disabled']);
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
    expect(result.cloned).toEqual({
      value: 'apple',
      name: 'apple',
      short: 'apple',
      disabled: false,
    });
    expect(result.liveNameAfterCopyMutation).toBe('apple');
  });

  it('skips disabled choices and renders all-disabled lists cleanly', async () => {
    const prompt = createPrompt<
      string | undefined,
      { choices: ReadonlyArray<Choice<string> | Separator> }
    >((config, done) => {
      const { active, page } = useListPrompt({
        choices: config.choices,
        pageSize: 5,
        loop: true,
        renderItem({ item, isActive }) {
          if (Separator.isSeparator(item)) return `---`;
          return `${isActive ? '>' : '-'} ${item.name}`;
        },
      });

      useKeypress((key) => {
        if (isDownKey(key)) active?.next().setActive();
        else if (isUpKey(key)) active?.prev().setActive();
        else if (isEnterKey(key)) done(active?.value);
      });

      return page;
    });

    const allDisabled = await render(prompt, {
      choices: [new Separator(), { value: 'x', name: 'X', disabled: true }],
    });
    expect(allDisabled.getScreen()).toBe(['---', '- X'].join('\n'));
    allDisabled.events.keypress('down');
    allDisabled.events.keypress('enter');
    await expect(allDisabled.answer).resolves.toBeUndefined();

    const mixed = await render(prompt, {
      choices: [
        { value: 'a', name: 'A', disabled: true },
        { value: 'b', name: 'B' },
        { value: 'c', name: 'C', disabled: 'nope' },
        { value: 'd', name: 'D' },
      ],
    });
    expect(mixed.getScreen()).toBe(['- A', '> B', '- C', '- D'].join('\n'));
    mixed.events.keypress('down');
    expect(mixed.getScreen()).toBe(['- A', '- B', '- C', '> D'].join('\n'));
    mixed.events.keypress('down');
    expect(mixed.getScreen()).toBe(['- A', '> B', '- C', '- D'].join('\n'));
    mixed.events.keypress('enter');
    await expect(mixed.answer).resolves.toBe('b');
  });

  it('moves the cursor off a choice disabled in place to its nearest selectable neighbour', async () => {
    const prompt = createPrompt<
      string | undefined,
      { choices: ReadonlyArray<string | Separator> }
    >((config, done) => {
      const { active, page } = useListPrompt({
        choices: config.choices,
        renderItem({ item, isActive }) {
          if (Separator.isSeparator(item)) return `---`;
          return `${isActive ? '>' : ' '} ${item.name}${item.disabled ? ' (off)' : ''}`;
        },
      });

      useKeypress((key) => {
        if (isDownKey(key)) active?.next().setActive();
        else if (isSpaceKey(key)) active?.update({ disabled: true });
        else if (isEnterKey(key)) done(active?.value);
      });

      return page;
    });

    const { answer, events, getScreen } = await render(prompt, {
      choices: ['a', 'b', new Separator(), 'c', 'd'],
    });

    // The next choice after it, past the separator, not the top of the list.
    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toBe(['a', '  b (off)', '---', '> c', '  d'].join('\n'));

    // Nothing selectable after it: the one before it.
    events.keypress('down');
    events.keypress('space');
    expect(getScreen()).toBe(['a', '  b (off)', '---', '> c', '  d (off)'].join('\n'));
    events.keypress('space');
    expect(getScreen()).toBe(
      ['> a', '  b (off)', '---', '  c (off)', '  d (off)'].join('\n'),
    );

    // The last selectable choice disabled: no active choice is left.
    events.keypress('space');
    events.keypress('enter');
    await expect(answer).resolves.toBeUndefined();
  });

  it('keeps the cursor off disabled choices picked by initialActive, setActive or a bulk update', async () => {
    const prompt = createPrompt<string | undefined, { choices: Array<Choice<string>> }>(
      (config, done) => {
        const { choices, active, page } = useListPrompt({
          choices: config.choices,
          initialActive: (list) => list.find((choice) => choice.value === 'b'),
          renderItem({ item, isActive }) {
            if (Separator.isSeparator(item)) return `---`;
            return `${isActive ? '>' : ' '} ${item.name}${item.disabled ? ' (off)' : ''}`;
          },
        });

        useKeypress((key) => {
          if (isDownKey(key)) choices[1]?.setActive();
          else if (isSpaceKey(key)) {
            choices.forEach((choice) =>
              choice.update({ disabled: choice.value === 'a' }),
            );
          } else if (isEnterKey(key)) done(active?.value);
        });

        return page;
      },
    );

    const { answer, events, getScreen } = await render(prompt, {
      choices: [{ value: 'a' }, { value: 'b', disabled: true }, { value: 'c' }],
    });
    expect(getScreen()).toBe(['> a', '  b (off)', '  c'].join('\n'));

    events.keypress('down');
    expect(getScreen()).toBe(['> a', '  b (off)', '  c'].join('\n'));

    // Resolved on the settled list: `b` is enabled by the time `a` is off.
    events.keypress('space');
    expect(getScreen()).toBe(['a (off)', '> b', '  c'].join('\n'));

    events.keypress('enter');
    await expect(answer).resolves.toBe('b');
  });

  it.each([true, false])(
    'renders only viewport items lazily regardless of total choice count (loop=%s)',
    async (loop) => {
      let renderCalls = 0;

      const largePrompt = createPrompt<
        string,
        { choices: ReadonlyArray<string>; loop: boolean }
      >((config, done) => {
        const { active, page } = useListPrompt({
          choices: config.choices,
          pageSize: 5,
          loop: config.loop,
          renderItem({ item, isActive }) {
            renderCalls += 1;
            if (Separator.isSeparator(item)) return item.separator;
            return `${isActive ? '>' : ' '} ${item.name}`;
          },
        });

        if (!active) throw new Error('no choices');

        useKeypress((key) => {
          if (isDownKey(key)) active.next().setActive();
          else if (isEnterKey(key)) done(active.value);
        });

        return page;
      });

      const choices = Array.from({ length: 1000 }, (_, i) => `item-${i}`);
      const { answer, events } = await render(largePrompt, { choices, loop });

      // Move well past the top page into the middle of the list.
      for (let i = 0; i < 20; i++) {
        events.keypress('down');
      }

      renderCalls = 0;
      events.keypress('down');
      // Only the 5 viewport items are rendered—no off-screen items.
      expect(renderCalls).toBe(5);

      events.keypress('enter');
      await expect(answer).resolves.toBe('item-21');
    },
  );

  it('supports `in` checks, stable unbound methods, and ignores stale handles after source replacement', async () => {
    const resultPrompt = createPrompt<
      {
        hasName: boolean;
        hasDescBefore: boolean;
        hasDescAfter: boolean;
        sameMethodRef: boolean;
        isPlainProto: boolean;
        staleNextIsSelf: boolean;
        finalValue: string | undefined;
      },
      Record<string, never>
    >((_config, done) => {
      const [batch, setBatch] = useState<ReadonlyArray<string>>(['a', 'b']);
      const { choices, active, page } = useListPrompt({
        choices: batch,
        pageSize: 5,
        renderItem({ item }) {
          return Separator.isSeparator(item) ? item.separator : item.name;
        },
      });
      const staleRef = useRef<typeof active>();

      const [first] = choices;
      if (first && batch[0] === 'a') {
        staleRef.current = first;
      }

      useKeypress((key) => {
        if (key.name === 'r') {
          setBatch(['x', 'y']);
        } else if (isEnterKey(key) && active) {
          const hasName = 'name' in active;
          const hasDescBefore = 'description' in active;
          active.update({ description: 'added' });
          const hasDescAfter = 'description' in active;
          const { setActive: detachedSetActive, next: detachedNext } = active;
          const sameMethodRef = active.setActive === detachedSetActive;
          const isPlainProto = Object.getPrototypeOf(active) === Object.prototype;

          // Detached method calls work without `this` binding
          detachedNext().setActive();
          detachedSetActive();

          // Stale handle from the previous choices array is ignored
          const stale = staleRef.current;
          let staleNextIsSelf = false;
          if (stale) {
            stale.update({ name: 'mutated' });
            stale.setActive();
            staleNextIsSelf = stale.next() === stale;
          }

          done({
            hasName,
            hasDescBefore,
            hasDescAfter,
            sameMethodRef,
            isPlainProto,
            staleNextIsSelf,
            finalValue: active.value,
          });
        }
      });

      return page;
    });

    const { answer, events } = await render(resultPrompt, {});
    events.keypress('r');
    events.keypress('enter');

    await expect(answer).resolves.toEqual({
      hasName: true,
      hasDescBefore: false,
      hasDescAfter: true,
      sameMethodRef: true,
      isPlainProto: true,
      staleNextIsSelf: true,
      finalValue: 'x',
    });
  });
});
