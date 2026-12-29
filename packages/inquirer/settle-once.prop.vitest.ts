import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { AbortPromptError } from '@inquirer/core';
import { render } from '@inquirer/testing';
import {
  checkbox,
  confirm,
  expand,
  input,
  number,
  password,
  rawlist,
  search,
  select,
  Separator,
} from '@inquirer/prompts';

// Settlement is the last thing a prompt does: it paints its answer, hands the
// line back to the terminal and closes its readline. A prompt that keeps
// writing afterwards — from a timer it forgot to clear, a validation that
// lands late, a keypress handler that outlived `done()` — paints over the
// next question in a real session. A JavaScript promise cannot resolve twice,
// so the check below watches the other end: the bytes the prompt wrote to its
// output stream.

type Opened = Awaited<ReturnType<typeof render>>;

// Keys whose byte sequence the terminal sends, so they travel through
// readline's decoder rather than a synthetic keypress event.
const namedKeys = new Set([
  'up',
  'down',
  'left',
  'right',
  'escape',
  'enter',
  'tab',
  'backspace',
  'space',
  'end',
]);

function press(opened: Opened, key: string): void {
  if (namedKeys.has(key)) {
    opened.events.keypress(key);
  } else {
    opened.events.type(key);
  }
}

// Everything the prompt wrote to the render output, escape sequences
// included: the frame and the cursor moves around it.
const rawOutput = (opened: Opened): Promise<string> =>
  opened.getFullOutput({ raw: true });

// What the prompt wrote once it settled, waiting a couple of turns of the
// event loop so a microtask-deferred paint still lands on the right side of
// the snapshot.
async function settledOutput(opened: Opened): Promise<string> {
  await setImmediate();
  await setImmediate();
  return rawOutput(opened);
}

// Wait for the answer, saying so when the prompt never settles: a property
// that hangs would blame the 5 s timeout instead of the case that hung.
async function settled(opened: Opened, label: string): Promise<void> {
  const ticks = (async () => {
    await setImmediate();
    await setImmediate();
    await setImmediate();
    return false;
  })();
  const answered = opened.answer.then(
    () => true,
    () => true,
  );
  if (!(await Promise.race([answered, ticks]))) {
    throw new Error(`the prompt never settled: ${label}`);
  }
}

// --- the choices a config can carry --------------------------------------
//
// A `choices` array is a mix of bare values, `{ name, value }` objects,
// disabled choices and separators, and which one lands first decides what a
// prompt starts on.

type ChoiceShape = 'bare' | 'named' | 'disabled' | 'separator';

type ChoiceObject = { name: string; value: string; disabled?: boolean };

const choiceShapeArb = fc.constantFrom<ChoiceShape>(
  'bare',
  'named',
  'disabled',
  'separator',
);

// The first entry is always selectable (a prompt needs something to settle
// on), the rest any of the shapes above.
const listShapeArb = fc
  .tuple(
    fc.constantFrom<ChoiceShape>('bare', 'named'),
    fc.array(choiceShapeArb, { maxLength: 3 }),
  )
  .map(([first, rest]) => [first, ...rest]);

function choicesOf(
  shapes: ReadonlyArray<ChoiceShape>,
): ReadonlyArray<string | ChoiceObject | Separator> {
  return shapes.map((shape, index) => {
    if (shape === 'separator') return new Separator(`--${index}`);
    const value = `v${index}`;
    if (shape === 'bare') return value;
    const name = `c${index}`;
    return shape === 'disabled' ? { name, value, disabled: true } : { name, value };
  });
}

const listLabel = (shapes: ReadonlyArray<ChoiceShape>): string => `[${shapes.join(',')}]`;

// --- a prompt to drive ----------------------------------------------------

// A prompt with a generated config, and the keys that settle it with an
// accepted answer.
type PromptCase = {
  label: string;
  open: (signal: AbortSignal) => Promise<Opened>;
  settle: ReadonlyArray<string>;
};

const selectCase = fc
  .tuple(listShapeArb, fc.boolean())
  .map(([shapes, withDefault]): PromptCase => {
    const choices = choicesOf(shapes);
    return {
      label: `select choices=${listLabel(shapes)} default=${withDefault}`,
      open: (signal) =>
        render(
          select,
          {
            message: 'Pick',
            choices,
            ...(withDefault ? { default: 'v0' } : {}),
          },
          { signal },
        ),
      // The list starts on its first selectable choice, so Enter accepts it.
      settle: ['enter'],
    };
  });

const checkboxCase = fc
  .tuple(listShapeArb, fc.boolean())
  .map(([shapes, required]): PromptCase => {
    const choices = choicesOf(shapes);
    return {
      label: `checkbox choices=${listLabel(shapes)} required=${required}`,
      open: (signal) =>
        render(checkbox, { message: 'Pick', choices, required }, { signal }),
      // Space checks the active (first, selectable) choice, so `required` is
      // satisfied either way, and Enter submits.
      settle: ['space', 'enter'],
    };
  });

const rawlistCase = fc
  .tuple(listShapeArb, fc.boolean())
  .map(([shapes, withDefault]): PromptCase => {
    const choices = choicesOf(shapes);
    return {
      label: `rawlist choices=${listLabel(shapes)} default=${withDefault}`,
      open: (signal) =>
        render(
          rawlist,
          {
            message: 'Pick',
            choices,
            ...(withDefault ? { default: 'v0' } : {}),
          },
          { signal },
        ),
      // rawlist numbers its non-separator choices from 1, and the first entry
      // of the list is a selectable one, so `1` names it. An arrow key writes
      // the key it lands on into the line, and one typed while the cursor was
      // moved off the end still has to go: `end` puts the cursor back, the
      // backspaces clear whatever an earlier key left.
      settle: ['end', 'backspace', 'backspace', 'backspace', 'backspace', '1', 'enter'],
    };
  });

const searchCase = fc
  .tuple(listShapeArb, fc.boolean())
  .map(([shapes, withDefault]): PromptCase => {
    const choices = choicesOf(shapes);
    return {
      label: `search choices=${listLabel(shapes)} default=${withDefault}`,
      open: (signal) =>
        render(
          search,
          {
            message: 'Pick',
            source: () => choices,
            ...(withDefault ? { default: 'v0' } : {}),
          },
          { signal },
        ),
      settle: ['enter'],
    };
  });

const confirmCase = fc.constantFrom(true, false).map((defaultValue): PromptCase => ({
  label: `confirm default=${defaultValue}`,
  open: (signal) =>
    render(confirm, { message: 'Sure?', default: defaultValue }, { signal }),
  settle: ['enter'],
}));

const inputCase = fc
  .tuple(fc.constantFrom('', 'ab'), fc.boolean(), fc.boolean())
  .map(([value, required, withDefault]): PromptCase => {
    const typed = required && value === '' ? 'ab' : value;
    return {
      label: `input value=${JSON.stringify(value)} required=${required} default=${withDefault}`,
      open: (signal) =>
        render(
          input,
          {
            message: 'Name',
            required,
            ...(withDefault ? { default: 'd' } : {}),
          },
          { signal },
        ),
      settle: [...(typed === '' ? [] : [typed]), 'enter'],
    };
  });

const numberCase = fc
  .tuple(fc.constantFrom('', '7', '-3'), fc.boolean())
  .map(([value, required]): PromptCase => {
    const typed = required && value === '' ? '7' : value;
    return {
      label: `number value=${JSON.stringify(value)} required=${required}`,
      open: (signal) => render(number, { message: 'Count', required }, { signal }),
      settle: [...(typed === '' ? [] : [typed]), 'enter'],
    };
  });

const passwordCase = fc.constantFrom('', 'pw').map((value): PromptCase => ({
  label: `password value=${JSON.stringify(value)}`,
  open: (signal) => render(password, { message: 'Secret' }, { signal }),
  settle: [...(value === '' ? [] : [value]), 'enter'],
}));

const expandKeys = ['a', 'b', 'c'] as const;

const expandCase = fc.constantFrom(2, 3).map((count): PromptCase => {
  const keys = expandKeys.slice(0, count);
  const choices = keys.map((key) => ({ key, name: `name-${key}`, value: key }));
  return {
    label: `expand choices=${keys.join('')}`,
    open: (signal) => render(expand, { message: 'Pick', choices }, { signal }),
    settle: [keys[0]!, 'enter'],
  };
});

const caseArb = fc.oneof(
  selectCase,
  checkboxCase,
  rawlistCase,
  searchCase,
  confirmCase,
  inputCase,
  numberCase,
  passwordCase,
  expandCase,
);

// Keys that move around a prompt without answering it: the arrows, escape and
// tab. None of them settles anything on its own.
const moveKeysArb = fc.array(
  fc.constantFrom('up', 'down', 'left', 'right', 'escape', 'tab'),
  { maxLength: 3 },
);

// Keys a user could press after the prompt settled: typing, editing, moving
// and the keys that would answer it if it were still listening.
const postKeysArb = fc.array(
  fc.constantFrom(
    'a',
    'z',
    '1',
    ' ',
    'tab',
    'backspace',
    'escape',
    'up',
    'down',
    'left',
    'right',
    'enter',
  ),
  { maxLength: 6 },
);

// The bytes the prompt wrote after it settled: the whole output it has now,
// minus the part it had already written.
function writtenAfter(settled: string, now: string): string {
  return now.slice(settled.length);
}

// The byte sequence the terminal sends for a key. Unlike `press` above these
// travel together in a single write, the way a terminal hands over a paste:
// readline decodes every key of the block before any callback the answering
// key scheduled gets to run.
const keyBytes: Readonly<Record<string, string>> = {
  enter: '\r',
  tab: '\t',
  backspace: '\u007f',
  up: '\u001b[A',
  down: '\u001b[B',
  right: '\u001b[C',
  left: '\u001b[D',
};

function pasted(keys: ReadonlyArray<string>): string {
  return keys.map((key) => keyBytes[key] ?? key).join('');
}

// What a prompt showed once it settled: the answer it resolved with, and the
// text a person reads on the terminal — the raw output with its cursor moves
// and colours stripped, so a trailing cursor placement does not count as a
// difference.
async function settledScreen(
  promptCase: PromptCase,
  keys: ReadonlyArray<string>,
): Promise<{ answer: unknown; visible: string }> {
  const signal = new AbortController();
  const opened = await promptCase.open(signal.signal);
  try {
    await setImmediate();
    opened.events.type(pasted(keys));
    const answer = await opened.answer;
    await setImmediate();
    return { answer, visible: stripVTControlCharacters(await rawOutput(opened)) };
  } finally {
    signal.abort();
    await opened.answer.catch(() => {});
  }
}

// Keys a terminal could hand over behind the key that answers: typing,
// editing, navigation and another Enter. None of them has a byte sequence
// that readline buffers waiting for the rest of a sequence, so nothing is left
// dangling at the end of the paste.
const trailingKeysArb = fc.array(
  fc.constantFrom(
    'a',
    'z',
    '1',
    ' ',
    'tab',
    'backspace',
    'enter',
    'up',
    'down',
    'left',
    'right',
  ),
  { maxLength: 4 },
);

test.prop([caseArb, trailingKeysArb], { numRuns: 50 })(
  'keys pasted behind the answering key are not handled: a settled prompt shows what it showed without them',
  async (promptCase, trailing) => {
    const plain = await settledScreen(promptCase, promptCase.settle);
    const withTrailing = await settledScreen(promptCase, [
      ...promptCase.settle,
      ...trailing,
    ]);

    expect(withTrailing.answer).toEqual(plain.answer);
    expect(withTrailing.visible).toBe(plain.visible);
  },
);

test.prop([caseArb, moveKeysArb, postKeysArb], { numRuns: 50 })(
  'a prompt that answered writes nothing more, whatever keys arrive afterwards',
  async (promptCase, moveKeys, postKeys) => {
    const signal = new AbortController();
    const opened = await promptCase.open(signal.signal);
    try {
      await setImmediate();
      for (const key of [...moveKeys, ...promptCase.settle]) press(opened, key);
      await settled(opened, promptCase.label);

      const atSettle = await settledOutput(opened);
      for (const key of postKeys) press(opened, key);

      expect(writtenAfter(atSettle, await rawOutput(opened))).toBe('');
    } finally {
      // A property that failed before the answer settled still leaves a live
      // prompt behind, whose settlement error would hide the counterexample.
      signal.abort();
      await opened.answer.catch(() => {});
    }
  },
);

test.prop(
  [
    caseArb,
    fc.array(fc.constantFrom('a', '1', ' ', 'up', 'down', 'escape', 'tab'), {
      maxLength: 3,
    }),
    postKeysArb,
  ],
  { numRuns: 50 },
)(
  'aborting a pending prompt settles it with AbortPromptError and writes nothing more',
  async (promptCase, preKeys, postKeys) => {
    const signal = new AbortController();
    const opened = await promptCase.open(signal.signal);
    try {
      await setImmediate();
      for (const key of preKeys) press(opened, key);
      await setImmediate();

      // Nothing in `preKeys` answers a prompt, so it is still listening when
      // the abort arrives.
      signal.abort();
      await expect(opened.answer).rejects.toThrow(AbortPromptError);

      const atSettle = await settledOutput(opened);
      for (const key of postKeys) press(opened, key);

      expect(writtenAfter(atSettle, await rawOutput(opened))).toBe('');
    } finally {
      signal.abort();
      await opened.answer.catch(() => {});
    }
  },
);

// --- settlement that lands later ------------------------------------------
//
// A prompt settles while a promise it awaited is still in flight: a `validate`
// that pads the answer, a `source` that is fetching. The prompt is gone by the
// time the promise answers, and that late result must not paint anything.

type Deferred = {
  promise: Promise<string | boolean>;
  resolve: (value: string | boolean) => void;
};

// A prompt whose `validate` is the deferred promise, plus the keys that
// submit an answer and start the validation.
type AsyncCase = {
  label: string;
  open: (signal: AbortSignal, deferred: Deferred) => Promise<Opened>;
  submit: ReadonlyArray<string>;
};

const asyncCases: ReadonlyArray<AsyncCase> = [
  {
    label: 'input',
    open: (signal, deferred) =>
      render(input, { message: 'Name', validate: () => deferred.promise }, { signal }),
    submit: ['ab', 'enter'],
  },
  {
    label: 'password',
    open: (signal, deferred) =>
      render(
        password,
        { message: 'Secret', validate: () => deferred.promise },
        { signal },
      ),
    submit: ['ab', 'enter'],
  },
  {
    label: 'number',
    open: (signal, deferred) =>
      render(number, { message: 'Count', validate: () => deferred.promise }, { signal }),
    submit: ['7', 'enter'],
  },
  {
    label: 'checkbox',
    open: (signal, deferred) =>
      render(
        checkbox,
        {
          message: 'Pick',
          choices: ['a', 'b'],
          validate: () => deferred.promise,
        },
        { signal },
      ),
    submit: ['space', 'enter'],
  },
  {
    label: 'search',
    open: (signal, deferred) =>
      render(
        search,
        {
          message: 'Pick',
          source: () => ['a', 'b'],
          validate: () => deferred.promise,
        },
        { signal },
      ),
    submit: ['enter'],
  },
];

test.prop(
  [
    fc.constantFrom(...asyncCases),
    fc.constantFrom('accepted', 'aborted'),
    fc.constantFrom(true, false, 'too late'),
    postKeysArb,
  ],
  { numRuns: 50 },
)(
  'a validation that lands after the prompt settled writes nothing',
  async (promptCase, how, lateResult, postKeys) => {
    const signal = new AbortController();
    const deferred = Promise.withResolvers<string | boolean>();
    const opened = await promptCase.open(signal.signal, deferred);
    try {
      await setImmediate();
      for (const key of promptCase.submit) press(opened, key);
      // The prompt is now waiting on the validation, still open.
      await setImmediate();

      if (how === 'accepted') {
        deferred.resolve(true);
        await opened.answer;
      } else {
        signal.abort();
        await expect(opened.answer).rejects.toThrow(AbortPromptError);
      }

      const atSettle = await settledOutput(opened);
      // The in-flight validation settles now that the prompt is gone.
      deferred.resolve(lateResult);
      await setImmediate();
      for (const key of postKeys) press(opened, key);

      expect(writtenAfter(atSettle, await rawOutput(opened))).toBe('');
    } finally {
      signal.abort();
      deferred.resolve('too late');
      await opened.answer.catch(() => {});
    }
  },
);

test.prop([listShapeArb, postKeysArb], { numRuns: 50 })(
  'a search source that resolves after the prompt was aborted writes nothing',
  async (shapes, postKeys) => {
    const choices = choicesOf(shapes);
    const signal = new AbortController();
    const deferred =
      Promise.withResolvers<ReadonlyArray<string | ChoiceObject | Separator>>();
    const opened = await render(
      search,
      { message: 'Pick', source: () => deferred.promise },
      { signal: signal.signal },
    );
    try {
      // The source has not answered yet: the prompt is loading and pending.
      signal.abort();
      await expect(opened.answer).rejects.toThrow(AbortPromptError);

      const atSettle = await settledOutput(opened);
      deferred.resolve(choices);
      await setImmediate();
      for (const key of postKeys) press(opened, key);

      expect(writtenAfter(atSettle, await rawOutput(opened))).toBe('');
    } finally {
      signal.abort();
      deferred.resolve([]);
      await opened.answer.catch(() => {});
    }
  },
);
