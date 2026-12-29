import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import search from './src/index.ts';

// A choice of the pool, plus the query prefix that disables it (empty never
// disables): the source recomputes the choice list from the current query.
type PoolChoice = {
  name: string;
  value: string;
  blockedBy: string;
  blockedAs: boolean | string;
};

type Choice = { name: string; value: string; disabled: boolean | string };

const nameArb = fc.string({
  unit: fc.constantFrom(...'abc'.split('')),
  minLength: 1,
  maxLength: 3,
});

const choiceArb: fc.Arbitrary<PoolChoice> = fc
  .tuple(
    nameArb,
    fc.constantFrom('', '', 'a', 'b', 'ab'),
    fc.constantFrom<boolean | string>(true, 'closed'),
  )
  .map(([name, blockedBy, blockedAs]) => ({
    name,
    // Unique per index below, so a settled value names its choice.
    value: '',
    blockedBy,
    blockedAs,
  }));

function isBlocked(choice: PoolChoice, term: string): boolean {
  return choice.blockedBy !== '' && term.startsWith(choice.blockedBy);
}

function disabledFor(choice: PoolChoice, term: string): boolean | string {
  return isBlocked(choice, term) ? choice.blockedAs : false;
}

function disabledLabel(disabled: boolean | string): string {
  return typeof disabled === 'string' ? disabled : '(disabled)';
}

// The reference model: the first choice that the current query leaves
// selectable is the active one.
function modelActive(pool: ReadonlyArray<PoolChoice>, term: string): number {
  return pool.findIndex((choice) => !isBlocked(choice, term));
}

// Two queries: an empty one (the source called without a term) and one typed
// line; the pool always keeps a choice the typed line leaves selectable, and
// has at least one it disables — the data the next batch must pick up.
const scenarioArb = fc
  .tuple(
    fc.string({
      unit: fc.constantFrom(...'ab'.split('')),
      minLength: 1,
      maxLength: 2,
    }),
    fc.array(choiceArb, { minLength: 1, maxLength: 4 }),
    fc.constantFrom<'same-array' | 'sliced'>('same-array', 'sliced'),
  )
  .map(([typed, choices, mode]) => ({
    typed,
    mode,
    // Give every choice a unique value, so the answer names the choice.
    pool: choices.map((choice, index) => ({
      ...choice,
      value: `v${index}`,
    })),
  }))
  .filter(
    ({ typed, pool }) =>
      pool.some((choice) => isBlocked(choice, typed)) &&
      pool.some((choice) => !isBlocked(choice, typed)),
  );

type Source = (term: string | undefined) => ReadonlyArray<Choice>;

// A source that recomputes `disabled` from the query for the same choice
// objects, returned either as the same array object or as a fresh slice of
// it; `fresh` is the control that returns new choice objects every time.
function makeSource(
  pool: ReadonlyArray<PoolChoice>,
  mode: 'same-array' | 'sliced' | 'fresh',
): Source {
  const shared: Array<Choice> = pool.map((choice) => ({
    name: choice.name,
    value: choice.value,
    disabled: false,
  }));
  const array: ReadonlyArray<Choice> = shared;

  return (term: string | undefined) => {
    const current = term ?? '';
    if (mode === 'fresh') {
      return pool.map((choice) => ({
        name: choice.name,
        value: choice.value,
        disabled: disabledFor(choice, current),
      }));
    }
    for (const [index, entry] of shared.entries()) {
      entry.disabled = disabledFor(pool[index]!, current);
    }
    return mode === 'same-array' ? array : [...array];
  };
}

function linesOf(screen: string): Array<string> {
  return screen.split('\n').map((line) => line.trim());
}

// Every choice row, rendered as the model says: the active one carries the
// cursor, a disabled one its marker, the others just their name.
function expectRows(
  lines: ReadonlyArray<string>,
  pool: ReadonlyArray<PoolChoice>,
  term: string,
): void {
  const active = modelActive(pool, term);
  expect(active).not.toBe(-1);
  expect(lines.filter((line) => line.startsWith('❯ '))).toEqual([
    `❯ ${pool[active]!.name}`,
  ]);
  for (const [index, choice] of pool.entries()) {
    if (index === active) continue;
    const disabled = disabledFor(choice, term);
    expect(lines).toContain(
      disabled ? `- ${choice.name} ${disabledLabel(disabled)}` : choice.name,
    );
  }
}

// The rows of the list alone: the prompt's header and key help are not part
// of the choice list.
function choiceRows(lines: ReadonlyArray<string>): Array<string> {
  return lines.filter(
    (line) => line !== '' && !line.startsWith('? ') && !line.includes('navigate'),
  );
}

async function run(
  pool: ReadonlyArray<PoolChoice>,
  typed: string,
  mode: 'same-array' | 'sliced' | 'fresh',
): Promise<{ initial: Array<string>; after: Array<string>; value: string }> {
  const signal = new AbortController();
  const { answer, events, getScreen, nextRender } = await render(
    search,
    { message: 'Search', source: makeSource(pool, mode) },
    { signal: signal.signal },
  );

  try {
    const initial = linesOf(getScreen());
    events.type(typed);
    await nextRender();
    const after = linesOf(getScreen());

    events.keypress('enter');
    const value = await answer;
    return { initial, after, value };
  } finally {
    signal.abort();
    await answer.catch(() => {});
  }
}

test.prop([scenarioArb], { numRuns: 40 })(
  'a source reusing its choice objects renders and settles the current batch like fresh choices',
  async ({ pool, typed, mode }) => {
    const reused = await run(pool, typed, mode);
    const fresh = await run(pool, typed, 'fresh');

    // The empty query leaves every choice selectable; the typed one disables
    // the choices its prefix blocks.
    expectRows(reused.initial, pool, '');
    expectRows(reused.after, pool, typed);
    expectRows(fresh.after, pool, typed);

    expect(choiceRows(reused.after)).toEqual(choiceRows(fresh.after));
    expect(reused.value).toBe(pool[modelActive(pool, typed)]!.value);
    expect(reused.value).toBe(fresh.value);
  },
);
