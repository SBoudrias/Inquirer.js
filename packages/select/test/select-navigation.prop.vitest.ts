import { setImmediate } from 'node:timers/promises';
import { expect, vi } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import { ValidationError } from '@inquirer/core';
import select, { Separator } from '../src/index.ts';

type Item = { name: string; value: string; enabled: boolean };

// Lists of enabled, disabled and separator entries (enabled weighted so most
// lists have several), so navigation has disabled items to land on and
// separators to look past when counting digit indexes.
const scenarioArb = fc
  .array(fc.constantFrom('enabled', 'enabled', 'enabled', 'disabled'), {
    minLength: 2,
    maxLength: 12,
  })
  .filter((kinds) => kinds.some((kind) => kind === 'enabled'))
  .chain((kinds) => {
    const items = kinds.map((kind, index) => ({
      name: `c${index}`,
      value: `v${index}`,
      enabled: kind === 'enabled',
    }));

    return fc.record({
      items: fc.constant(items),
      loop: fc.boolean(),
      pageSize: fc.option(fc.integer({ min: 1, max: 12 }), { nil: undefined }),
      // A default may point at a disabled item, like a real config can.
      defaultItem: fc.option(fc.nat(items.length - 1), { nil: undefined }),
    });
  });

// Separators sprinkled between entries: they take screen space and shift the
// displayed rows, but never change the item ordering or digit indexes.
function buildChoices(items: ReadonlyArray<Item>) {
  const choices: Array<{ value: string; name: string; disabled?: true } | Separator> = [];
  for (const [index, item] of items.entries()) {
    if (index > 0 && index % 3 === 2) choices.push(new Separator());
    choices.push(
      item.enabled
        ? { value: item.value, name: item.name }
        : { value: item.value, name: item.name, disabled: true },
    );
  }
  return choices;
}

// The navigation rule the list prompts implement: move one entry in the
// direction, disabled items included (separators are not entries of the
// model), wrapping only when the list loops.
function step(items: ReadonlyArray<Item>, from: number, dir: -1 | 1, loop: boolean) {
  const next = from + dir;
  if (loop) return (next + items.length) % items.length;
  return next >= 0 && next < items.length ? next : from;
}

type Real = {
  events: {
    keypress: (key: string) => void;
    type: (text: string) => void;
  };
  getScreen: () => string;
  answer: Promise<string>;
  items: ReadonlyArray<Item>;
  loop: boolean;
};

// The model tracks the line the readline editor holds (digits accumulate,
// arrows and backspace clear it) and the active item it must produce.
type Model = {
  active: number;
  line: string;
  settled: boolean;
};

// The active row renders as `> cN`, or `> cN (disabled)` when the cursor is
// on a disabled item (ASCII cursor configured below); other rows render as
// `  cN` or `- cN (disabled)` and never match.
function assertActiveMatches(model: Model, real: Real): void {
  const screen = real.getScreen();
  const match = /^\s*> c(\d+)(?: \(disabled\))?$/m.exec(screen);
  expect(match, `active item missing from screen:\n${screen}`).not.toBeNull();
  expect(Number(match![1]), `screen shows the modeled active item:\n${screen}`).toBe(
    model.active,
  );
}

// node:timers/promises is not faked by vi.useFakeTimers(), so renders flush on
// the real check phase while the prompt's own timeouts stay frozen.
async function afterKeypress(): Promise<void> {
  await setImmediate();
}

class Press implements fc.AsyncCommand<Model, Real> {
  readonly dir: -1 | 1;
  constructor(dir: -1 | 1) {
    this.dir = dir;
  }
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: Real): Promise<void> {
    r.events.keypress(this.dir === -1 ? 'up' : 'down');
    m.active = step(r.items, m.active, this.dir, r.loop);
    m.line = '';
    await afterKeypress();
    assertActiveMatches(m, r);
  }
  toString(): string {
    return this.dir === -1 ? 'up' : 'down';
  }
}

class TypeDigit implements fc.AsyncCommand<Model, Real> {
  readonly digit: string;
  constructor(digit: string) {
    this.digit = digit;
  }
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: Real): Promise<void> {
    r.events.type(this.digit);
    m.line += this.digit;
    // A whole-digit line moves the cursor to that 1-based item — when it
    // exists and is selectable; anything else leaves the cursor alone.
    if (/^\d+$/.test(m.line)) {
      const index = Number(m.line) - 1;
      if (index >= 0 && index < r.items.length && r.items[index]!.enabled) {
        m.active = index;
      }
    }
    await afterKeypress();
    assertActiveMatches(m, r);
  }
  toString(): string {
    return `type:${this.digit}`;
  }
}

class Backspace implements fc.AsyncCommand<Model, Real> {
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: Real): Promise<void> {
    r.events.keypress('backspace');
    m.line = '';
    await afterKeypress();
    assertActiveMatches(m, r);
  }
  toString(): string {
    return 'backspace';
  }
}

class Submit implements fc.AsyncCommand<Model, Real> {
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: Real): Promise<void> {
    r.events.keypress('enter');
    await afterKeypress();
    if (!r.items[m.active]!.enabled) {
      // Enter on a disabled item says so and keeps the prompt open; the line
      // event still clears readline's line, so digits start over.
      m.line = '';
      expect(r.getScreen(), 'shows the disabled error').toContain(
        'This option is disabled and cannot be selected.',
      );
      assertActiveMatches(m, r);
      return;
    }
    m.settled = true;
    await expect(r.answer, 'settles on the modeled active item').resolves.toBe(
      r.items[m.active]!.value,
    );
  }
  toString(): string {
    return 'submit';
  }
}

const commandArbs = [
  fc.constant(new Press(-1)),
  fc.constant(new Press(1)),
  ...'0123456789'.split('').map((digit) => fc.constant(new TypeDigit(digit))),
  fc.constant(new Backspace()),
  fc.constant(new Submit()),
];

test.prop([scenarioArb, fc.commands(commandArbs, { maxCommands: 16 })], {
  numRuns: 100,
})(
  'arrow, digit and backspace navigation always match the modeled active item',
  async ({ items, loop, pageSize, defaultItem }, cmds) => {
    vi.useFakeTimers();
    try {
      const defaultEnabled =
        defaultItem !== undefined && items[defaultItem]!.enabled
          ? defaultItem
          : items.findIndex((item) => item.enabled);

      // Enter on a disabled item keeps the prompt open, so a run that ends
      // there is closed by aborting.
      const abort = new AbortController();
      const { answer, events, getScreen } = await render(
        select,
        {
          message: 'Pick',
          choices: buildChoices(items),
          loop,
          ...(pageSize !== undefined ? { pageSize } : {}),
          ...(defaultItem !== undefined ? { default: items[defaultItem]!.value } : {}),
          theme: { icon: { cursor: '>' } },
        },
        { signal: abort.signal },
      );

      const model: Model = { active: defaultEnabled, line: '', settled: false };
      const real: Real = { events, getScreen, answer, items, loop };

      assertActiveMatches(model, real);

      try {
        await fc.asyncModelRun(() => ({ model, real }), cmds);
      } finally {
        if (!model.settled) {
          abort.abort();
          await answer.catch(() => {});
        }
      }

      // The digit-line and spinner timeouts must not outlive the prompt.
      expect(vi.getTimerCount(), 'no timer outlives the prompt').toBe(0);
    } finally {
      vi.useRealTimers();
    }
  },
);

test.prop([
  fc.array(fc.constantFrom('disabled', 'separator'), { minLength: 1, maxLength: 8 }),
])('a list with no selectable item rejects with a ValidationError', async (kinds) => {
  const choices: Array<{ value: string; name: string; disabled: true } | Separator> = [];
  for (const [index, kind] of kinds.entries()) {
    if (kind === 'separator') choices.push(new Separator());
    else choices.push({ value: `v${index}`, name: `c${index}`, disabled: true });
  }

  const { answer } = await render(select, { message: 'Pick', choices });
  await expect(answer).rejects.toBeInstanceOf(ValidationError);
});
