import { describe, expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  isDownKey,
  isEnterKey,
  isUpKey,
  useKeypress,
  useState,
} from '../../index.ts';
import { usePagination } from './use-pagination.ts';

describe('usePagination', () => {
  it('renders single-line and multi-line items accurately across looping and non-looping lists', async () => {
    const listPrompt = createPrompt<
      number,
      {
        items: ReadonlyArray<string>;
        pageSize: number;
        loop: boolean;
        initialActive?: number;
      }
    >((config, done) => {
      const [active, setActive] = useState(config.initialActive ?? 0);
      const page = usePagination({
        items: config.items,
        active,
        pageSize: config.pageSize,
        loop: config.loop,
        renderItem({ item, isActive }) {
          return `${isActive ? '>' : '-'} ${item}`;
        },
      });

      useKeypress((key) => {
        if (isEnterKey(key)) {
          done(active);
        } else if (isDownKey(key)) {
          setActive((i) =>
            config.loop
              ? (i + 1) % config.items.length
              : Math.min(i + 1, config.items.length - 1),
          );
        } else if (isUpKey(key)) {
          setActive((i) =>
            config.loop
              ? (i - 1 + config.items.length) % config.items.length
              : Math.max(i - 1, 0),
          );
        }
      });

      return page;
    });

    const items = ['alpha\nsub-a', 'beta', 'gamma\nsub-g1\nsub-g2', 'delta', 'epsilon'];
    const { answer, events, getScreen } = await render(listPrompt, {
      items,
      pageSize: 4,
      loop: true,
    });

    expect(getScreen()).toBe(['> alpha', 'sub-a', '- beta', '- gamma'].join('\n'));

    events.keypress('down');
    expect(getScreen()).toBe(['- alpha', 'sub-a', '> beta', '- gamma'].join('\n'));

    events.keypress('down');
    expect(getScreen()).toBe(['- beta', '> gamma', 'sub-g1', 'sub-g2'].join('\n'));

    events.keypress('enter');
    await expect(answer).resolves.toBe(2);
  });

  it('never renders duplicate items when active is out of bounds or list is shorter than pageSize', async () => {
    const listPrompt = createPrompt<
      string,
      { items: ReadonlyArray<string>; active: number; pageSize: number }
    >((config, done) => {
      const page = usePagination({
        items: config.items,
        active: config.active,
        pageSize: config.pageSize,
        loop: true,
        renderItem({ item, isActive }) {
          return `${isActive ? '>' : '-'} ${item}`;
        },
      });

      useKeypress((key) => {
        if (isEnterKey(key)) done(page);
      });

      return page;
    });

    const shortList = await render(listPrompt, {
      items: ['a', 'b', 'c'],
      active: 1,
      pageSize: 7,
    });
    expect(shortList.getScreen()).toBe(['- a', '> b', '- c'].join('\n'));
    shortList.events.keypress('enter');
    await expect(shortList.answer).resolves.toBe(['- a', '> b', '- c'].join('\n'));

    const outOfBounds = await render(listPrompt, {
      items: ['a\na2', 'b', 'c\nc2\nc3', 'd', 'e'],
      active: 5,
      pageSize: 7,
    });
    expect(outOfBounds.getScreen().split('\n')).toEqual([
      'a2',
      '- b',
      '- c',
      'c2',
      'c3',
      '- d',
      '- e',
    ]);
    outOfBounds.events.keypress('enter');
    await expect(outOfBounds.answer).resolves.toBe(
      ['a2', '- b', '- c', 'c2', 'c3', '- d', '- e'].join('\n'),
    );
  });
});
