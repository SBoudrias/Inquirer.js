import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { formatKey, matchKeypress } from '@inquirer/core';
import type { KeySpec, KeypressEvent } from '@inquirer/core';
import { render } from '@inquirer/testing';
import checkbox from './src/index.ts';

// Shortcuts in both forms a user writes them in. None of them is one of the
// prompt's own keys (space, enter, arrows, digits), no two of them match the
// same keypress, and none is the terminal's suspend byte (ctrl+z), which would
// stop the test runner.
const pool = [
  'b',
  'g',
  'x',
  'ctrl+b',
  'ctrl+g',
  'ctrl+x',
  'A',
  { name: 'y', ctrl: true },
] as const satisfies ReadonlyArray<KeySpec | string>;

// Keys no shortcut above fires on: a plain `B` would still fire a `b`
// shortcut, since shift is not checked on a letter.
const probePool: ReadonlyArray<KeypressEvent> = [
  { name: 'f', ctrl: false, shift: false },
  { name: 'f', ctrl: true, shift: false },
  { name: 'e', ctrl: false, shift: false },
  { name: 'e', ctrl: true, shift: false },
];

const specArb = fc.constantFrom(...pool);
// Two distinct shortcuts: the prompt refuses two actions on one key.
const pairArb = fc
  .tuple(specArb, specArb)
  .filter(([left, right]) => formatKey(left) !== formatKey(right));
const probeArb = fc.constantFrom(...probePool);

const glyphNames: ReadonlyMap<string, string> = new Map([
  ['⏎', 'enter'],
  ['↑', 'up'],
  ['↓', 'down'],
  ['←', 'left'],
  ['→', 'right'],
]);

// What a user does with a key the help line shows: type it. The cell is the
// user-facing string the prompt printed; this turns it back into the keypress
// a terminal sends for it.
function pressCell(cell: string): KeypressEvent {
  let ctrl = false;
  let shift = false;
  let name: string;

  if (cell === '+') {
    name = '+';
  } else if (cell.endsWith('++')) {
    for (const modifier of cell.slice(0, -2).split('+')) {
      if (modifier === 'ctrl') ctrl = true;
      else shift = true;
    }
    name = '+';
  } else {
    const parts = cell.split('+');
    name = parts.pop() ?? '';
    for (const modifier of parts) {
      if (modifier === 'ctrl') ctrl = true;
      else shift = true;
    }
  }

  // readline lowercases the name of a capital and sets `shift` on it.
  if (/^[A-Z]$/.test(name)) {
    name = name.toLowerCase();
    shift = true;
  }

  return { name: glyphNames.get(name) ?? name, ctrl, shift };
}

function toKeypressInput(press: KeypressEvent): string | KeypressEvent {
  return press.ctrl || press.shift ? press : press.name;
}

// The help line, read the way a user reads it: the action word it puts next
// to a key, mapped to the key cell.
function cellsOf(screen: string): Map<string, string> {
  const helpLine = screen.split('\n').at(-1) ?? '';
  return new Map(
    helpLine.split(' • ').map((cell): [string, string] => {
      const match = /^(.*) (\S+)$/.exec(cell);
      return [match?.[2] ?? '', match?.[1] ?? cell];
    }),
  );
}

const choices = ['one', 'two', 'three'];

test.prop([pairArb, fc.integer({ min: 1, max: 3 })], { numRuns: 40 })(
  'the help line shows each shortcut, and pressing it does the action',
  async ([allSpec, invertSpec], count) => {
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      checkbox,
      {
        message: 'Pick',
        choices: choices.slice(0, count),
        shortcuts: { all: allSpec, invert: invertSpec },
      },
      { signal: signal.signal },
    );

    try {
      const cells = cellsOf(getScreen());
      // The line prints each shortcut as the user writes it, next to the keys
      // the prompt owns.
      expect(cells.get('all')).toBe(formatKey(allSpec));
      expect(cells.get('invert')).toBe(formatKey(invertSpec));
      expect(cells.get('navigate')).toBe('↑↓');
      expect(cells.get('select')).toBe('space');
      expect(cells.get('submit')).toBe('⏎');

      const press = (action: string) => {
        events.keypress(toKeypressInput(pressCell(cells.get(action) ?? '')));
      };
      const checked = () => getScreen().split('◉').length - 1;

      press('all');
      expect(checked()).toBe(count);

      press('invert');
      expect(checked()).toBe(0);

      press('all');
      expect(checked()).toBe(count);

      events.keypress('enter');
      await expect(answer).resolves.toEqual(choices.slice(0, count));
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);

test.prop([pairArb, probeArb], { numRuns: 40 })(
  'a key the help line does not show does nothing',
  async ([allSpec, invertSpec], probe) => {
    expect([matchKeypress(probe, allSpec), matchKeypress(probe, invertSpec)]).toEqual([
      false,
      false,
    ]);

    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      checkbox,
      {
        message: 'Pick',
        choices: ['one', 'two'],
        shortcuts: { all: allSpec, invert: invertSpec },
      },
      { signal: signal.signal },
    );

    try {
      const before = getScreen();
      events.keypress(toKeypressInput(probe));
      expect(getScreen()).toBe(before);

      events.keypress('enter');
      await expect(answer).resolves.toEqual([]);
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);

test.prop([pairArb], { numRuns: 30 })(
  'config.shortcuts wins over the theme slice it overrides',
  async ([fromConfig, fromTheme]) => {
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      checkbox,
      {
        message: 'Pick',
        choices: ['one', 'two'],
        shortcuts: { all: fromConfig },
        theme: { shortcuts: { all: fromTheme, invert: null } },
      },
      { signal: signal.signal },
    );

    try {
      const cells = cellsOf(getScreen());
      expect(cells.get('all')).toBe(formatKey(fromConfig));
      expect(cells.has('invert')).toBe(false);

      // The theme's key is no longer a shortcut: only the configured one
      // selects all.
      events.keypress(toKeypressInput(pressCell(formatKey(fromTheme))));
      expect(getScreen()).not.toContain('◉');

      events.keypress(toKeypressInput(pressCell(formatKey(fromConfig))));
      expect(getScreen()).toContain('◉ one');
      expect(getScreen()).toContain('◉ two');

      events.keypress('enter');
      await expect(answer).resolves.toEqual(['one', 'two']);
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
