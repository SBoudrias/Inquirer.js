import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters, styleText } from 'node:util';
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

  it('paints the rows a page clips of a wrapped styled item self-contained', async () => {
    // A page is a window over the list, so a wrapped item can lose its last
    // row at the bottom or its first row at the top. Each row the page keeps
    // has to carry its own escapes: a style left open by a clipped row would
    // paint everything that follows it — the help tip, the next frame.
    const listPrompt = createPrompt<
      number,
      { items: ReadonlyArray<string>; pageSize: number; loop: boolean }
    >((config, done) => {
      const [active, setActive] = useState(0);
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
          setActive((i) => Math.min(i + 1, config.items.length - 1));
        }
      });

      return page;
    });

    const red = (text: string) => styleText('red', text, { validateStream: false });
    const items = [
      red('11111111112222222222'),
      'short-2',
      red('33333333334444444444'),
      'short-4',
    ];

    // The width has to be the terminal's, so this runs on raw streams: the
    // in-memory screen `render()` builds is 10,000 columns wide.
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const stdout = Object.assign(new PassThrough(), { columns: 20 });
    let raw = '';
    stdout.setEncoding('utf8').on('data', (chunk: string) => {
      raw += chunk;
    });

    const answer = listPrompt(
      { items, pageSize: 3, loop: false },
      { input: stdin, output: stdout },
    );
    await setImmediate();
    raw = '';

    // After one Down, the page drops the first item's second row off the top
    // and the third item's second row off the bottom.
    stdin.write('\u001b[B');
    await setImmediate();

    // The frame ends on the extra line it adds at the right edge, where the
    // cursor is put back: it paints nothing.
    const rows = raw.split('\n').filter((row) => stripVTControlCharacters(row) !== '');
    expect(rows.map((row) => stripVTControlCharacters(row))).toEqual([
      '22',
      '> short-2',
      '- 333333333344444444',
    ]);
    for (const row of rows) {
      // Every row opens and closes the red it shows inside itself.
      expect(row.split('\u001b[31m')).toHaveLength(row.split('\u001b[39m').length);
    }
    // The clipped rows are the ones that carry the red: one opens it where its
    // first visible row left off, the other where it was opened above.
    expect(rows[0]).toContain('\u001b[31m');
    expect(rows[2]).toContain('\u001b[31m');
    expect(rows[1]).not.toContain('\u001b[31m');

    stdin.write('\r');
    await expect(answer).resolves.toBe(1);
    stdout.destroy();
  });

  // A JavaScript caller can pass any value, so the string row is not a number.
  it.each([
    { pageSize: 0, shown: '0' },
    { pageSize: -1, shown: '-1' },
    { pageSize: 2.5, shown: '2.5' },
    { pageSize: Number.NaN, shown: 'NaN' },
    { pageSize: Number.POSITIVE_INFINITY, shown: 'Infinity' },
    { pageSize: '7', shown: '"7"' },
  ])('rejects the pageSize $shown on the first render', async ({ pageSize, shown }) => {
    const listPrompt = createPrompt<string, { pageSize: number }>((config) =>
      usePagination({
        items: ['a', 'b', 'c'],
        active: 0,
        pageSize: config.pageSize,
        renderItem: ({ item }) => item,
      }),
    );

    // @ts-expect-error the string row is not a number
    const { answer } = await render(listPrompt, { pageSize });
    await expect(answer).rejects.toMatchObject({
      name: 'ValidationError',
      message: `[@inquirer/core] The pageSize ${shown} is not a positive integer: use 1 or more lines, like 7.`,
    });
  });
});
