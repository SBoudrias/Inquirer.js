import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { formatKey } from '@inquirer/core';
import type { KeySpec, KeypressEvent } from '@inquirer/core';
import { render } from '@inquirer/testing';
import password from './src/index.ts';

// Toggle chords a user can write, in both forms. Chords only: a text prompt
// would also type a plain letter into the line. None is a chord readline owns
// the byte of (ctrl+i/m/h/space), none suspends or interrupts the runner
// (ctrl+z, ctrl+c), and none edits the line.
const pool = [
  'ctrl+t',
  'ctrl+g',
  'ctrl+x',
  'ctrl+b',
  { name: 'y', ctrl: true },
] as const satisfies ReadonlyArray<KeySpec | string>;

const specArb = fc.constantFrom(...pool);
const pairArb = fc
  .tuple(specArb, specArb)
  .filter(([chord, probe]) => formatKey(chord) !== formatKey(probe));

// What a user does with a chord the help line shows: press it. The cell is the
// user-facing string the prompt printed.
function pressCell(cell: string): KeypressEvent {
  const parts = cell.split('+');
  let name = parts.pop() ?? '';
  const ctrl = parts.includes('ctrl');
  let shift = parts.includes('shift');
  if (/^[A-Z]$/.test(name)) {
    name = name.toLowerCase();
    shift = true;
  }
  return { name, ctrl, shift };
}

test.prop([pairArb], { numRuns: 25 })(
  'the help line shows the chord, pressing it reveals, and another chord does nothing',
  async ([chord, probe]) => {
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      password,
      {
        message: 'Secret',
        mask: true,
        theme: { shortcuts: { toggleMask: chord } },
      },
      { signal: signal.signal },
    );

    try {
      const helpLine = (): string => getScreen().split('\n').at(-1) ?? '';
      expect(helpLine()).toBe(`${formatKey(chord)} toggle visibility`);

      events.type('John');
      expect(getScreen()).toContain('****');

      // A chord the line does not show reveals nothing.
      events.keypress(pressCell(formatKey(probe)));
      expect(getScreen()).toContain('****');
      expect(getScreen()).not.toContain('John');

      // The chord the line shows reveals the value, and hides it again.
      events.keypress(pressCell(formatKey(chord)));
      expect(getScreen()).toContain('John');

      events.keypress(pressCell(formatKey(chord)));
      expect(getScreen()).toContain('****');

      events.keypress('enter');
      await expect(answer).resolves.toBe('John');
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);

// `toggleMask: false` keeps its meaning, and `theme.shortcuts.toggleMask: null`
// is the theme's way to say the same: no chord and no help line.
test.prop([fc.constantFrom<'config' | 'theme'>('config', 'theme')], { numRuns: 4 })(
  'a disabled toggle has no help line and no chord',
  async (side) => {
    const signal = new AbortController();
    const { answer, events, getScreen } = await render(
      password,
      {
        message: 'Secret',
        mask: true,
        ...(side === 'config' ? { toggleMask: false } : {}),
        theme: side === 'theme' ? { shortcuts: { toggleMask: null } } : {},
      },
      { signal: signal.signal },
    );

    try {
      events.type('John');
      expect(getScreen()).not.toContain('toggle visibility');
      expect(getScreen()).not.toContain('John');

      // The default chord does nothing.
      events.keypress({ name: 't', ctrl: true });
      expect(getScreen()).not.toContain('John');

      events.keypress('enter');
      await expect(answer).resolves.toBe('John');
    } finally {
      signal.abort();
      await answer.catch(() => {});
    }
  },
);
