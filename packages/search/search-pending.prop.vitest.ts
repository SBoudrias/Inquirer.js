import { setImmediate } from 'node:timers/promises';
import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import search from './src/index.ts';

// node:timers/promises is not faked by vi.useFakeTimers(), so renders flush on
// the real check phase even when the surrounding suite fakes timers.
async function flush(): Promise<void> {
  await setImmediate();
}

// The one choice a batch can hold. Its name shares no letter with the
// characters the generators type, so the search term only ever becomes
// `CHOICE` when tab completed a batch that had settled.
const CHOICE = 'Choice';

// The top line of the screen: the message and the search term under it.
function header(screen: string): string {
  return screen.split(/[\r\n]/u)[0]!.trimEnd();
}

// The prompt hands `source` an empty term as `undefined`.
function asTerm(term: string): string | undefined {
  return term === '' ? undefined : term;
}

// How a fetch ends: with the choice, with nothing, or with an error.
type Outcome = 'choice' | 'empty' | 'reject';

const outcomeArb: fc.Arbitrary<Outcome> = fc.oneof(
  { weight: 2, arbitrary: fc.constant<Outcome>('choice') },
  { weight: 3, arbitrary: fc.constant<Outcome>('empty') },
  { weight: 1, arbitrary: fc.constant<Outcome>('reject') },
);

// A fetch that fails, handed to the scheduler. The scheduler only runs a task
// when a step lands it, so the rejection needs a handler until then or the
// runner reports it as unhandled; the no-op catch leaves the failure itself
// intact for the prompt to see.
function rejectedFetch(): Promise<never> {
  const failure = Promise.reject(new Error('source failed'));
  failure.catch(() => {});
  return failure;
}

// ---------------------------------------------------------------------------
// Rank 5 of the prop-patterns audit: the search query while a batch is
// pending. #2563 (query kept on tab while results are pending), #2601 (term
// kept on tab without a match), #2633 (pending query on arrow keys while
// loading) and #2565 (clear the readline line before restoring a rejected
// query) all fixed the same thing: a key pressed while the prompt waits on a
// `source` (or on a `validate`) left something other than the characters the
// user typed in the search term and in readline's line.
//
// Each property below drives the real prompt through `@inquirer/testing` and
// compares it against the term timeline an independent model predicts from
// the same keys: the source records every term it is handed, and the screen
// header shows the term the prompt holds.
// ---------------------------------------------------------------------------

// One edit of the query line: a typed character, or a backspace — which is
// what takes the line back to a prefix of a query readline remembers.
type Edit = 'a' | 'b' | 'c' | 'backspace';

const editArb: fc.Arbitrary<Edit> = fc.oneof(
  { weight: 2, arbitrary: fc.constant<Edit>('a') },
  { weight: 2, arbitrary: fc.constant<Edit>('b') },
  { weight: 2, arbitrary: fc.constant<Edit>('c') },
  { weight: 6, arbitrary: fc.constant<Edit>('backspace') },
);

// A round of work: edit the query, press one key, then let the batches the
// scheduler holds settle ('none', 'one', or all of them). An edit starts a
// fetch that is still pending when the round's key is pressed, so that key
// lands while a batch is in flight; a round that let its fetches settle is
// what lets the next round press its key on a batch already on screen.
type Round = {
  edits: Array<Edit>;
  key: 'tab' | 'up' | 'down' | 'enter';
  settle: 'none' | 'one' | 'all';
};

const roundArb: fc.Arbitrary<Round> = fc.record({
  edits: fc.array(editArb, { maxLength: 3 }),
  key: fc.oneof(
    { weight: 3, arbitrary: fc.constant<Round['key']>('tab') },
    { weight: 4, arbitrary: fc.constant<Round['key']>('up') },
    { weight: 1, arbitrary: fc.constant<Round['key']>('down') },
    { weight: 4, arbitrary: fc.constant<Round['key']>('enter') },
  ),
  settle: fc.oneof(
    { weight: 2, arbitrary: fc.constant<Round['settle']>('none') },
    { weight: 1, arbitrary: fc.constant<Round['settle']>('one') },
    { weight: 3, arbitrary: fc.constant<Round['settle']>('all') },
  ),
});

// A fetch `source` handed to the scheduler: whether it has landed, and the
// size of the batch it brought.
type Fetch = { landed: boolean; entries: number };

test.prop(
  [
    fc.scheduler(),
    fc.array(roundArb, { minLength: 1, maxLength: 5 }),
    fc.array(outcomeArb, { minLength: 1, maxLength: 4 }),
  ],
  { numRuns: 60 },
)(
  'a key pressed while a batch is pending keeps the typed term in source, on screen and in readline',
  async (scheduler, rounds, outcomes) => {
    // Every term `source` was handed, in call order: the term timeline the
    // prompt must produce out of the keys the user pressed.
    const terms: Array<string | undefined> = [];
    const fetches: Array<Fetch> = [];

    const source = (term: string | undefined) => {
      terms.push(term);
      const fetch: Fetch = { landed: false, entries: 0 };
      fetches.push(fetch);
      const outcome = outcomes[(fetches.length - 1) % outcomes.length]!;
      const batch =
        outcome === 'reject'
          ? rejectedFetch()
          : Promise.resolve(
              outcome === 'choice' ? [{ name: CHOICE, value: CHOICE }] : [],
            );

      return scheduler.schedule(batch, `source(${term ?? '∅'})`).then(
        (results) => {
          fetch.landed = true;
          fetch.entries = results.length;
          return results;
        },
        (error: unknown) => {
          fetch.landed = true;
          fetch.entries = 0;
          throw error;
        },
      );
    };

    const controller = new AbortController();
    const { answer, events, getScreen } = await render(
      search,
      { message: 'Pick', source },
      { signal: controller.signal },
    );
    void answer.then(
      () => {},
      () => {},
    );
    await flush();

    // Reference model over the generated keys. The term is the characters the
    // user typed, plus the one completion a tab asks for on a batch that has
    // already settled: a key pressed while the current fetch is pending
    // changes neither the term nor readline's line, except enter on a term
    // that already names the choice on screen, which answers the prompt.
    let term = '';
    // Whether enter answered the prompt: from then on no key reaches the
    // source, so the term timeline ends there.
    let answered = false;
    // The mount fetches the empty query, handed to `source` as `undefined`;
    // then every change of the term asks again.
    const expectedTerms: Array<string | undefined> = [undefined];
    // Size of the batch on screen: that of the last fetch that landed while it
    // was still the one the current term asked for (a superseded fetch is
    // dropped and leaves the screen as it was).
    let displayed: number | undefined;
    const settled = new Set<Fetch>();
    const pendingFetch = () => {
      const latest = fetches.at(-1);
      return latest === undefined || !latest.landed;
    };
    // Whether a choice is on screen and the prompt is idle: then enter would
    // answer and tab would complete.
    const isSelectable = () => !pendingFetch() && (displayed ?? 0) > 0;
    // Whether enter answers while the batch for the term is still pending: a
    // choice is on screen and the term already is its name (tab completed
    // it), so the answer is the same whatever that batch returns.
    const submitsWhilePending = () =>
      pendingFetch() && (displayed ?? 0) > 0 && term === CHOICE;

    const report = async (action: string) => {
      await flush();
      expect(terms.at(-1), `the term handed to source after ${action}`).toBe(
        asTerm(term),
      );
      expect(
        header(getScreen()).endsWith(term === '' ? 'Pick' : `Pick ${term}`),
        `the term on screen after ${action}: ${getScreen()}`,
      ).toBe(true);
    };

    // Run one held batch: it commits only if it is the one the current term
    // still waits on.
    const landOne = async () => {
      if (scheduler.count() === 0) return;
      await scheduler.waitNext(1);
      await flush();
      for (const fetch of fetches) {
        if (!fetch.landed || settled.has(fetch)) continue;
        settled.add(fetch);
        if (fetch === fetches.at(-1)) displayed = fetch.entries;
      }
    };

    try {
      for (const round of rounds) {
        for (const edit of round.edits) {
          const beforeEdit = term;
          if (edit === 'backspace') {
            if (!answered) term = term.slice(0, -1);
            events.keypress('backspace');
          } else {
            if (!answered) term += edit;
            events.type(edit);
          }
          if (term !== beforeEdit) expectedTerms.push(asTerm(term));
          await report(JSON.stringify(edit));
        }

        const beforeKey = term;
        switch (round.key) {
          case 'tab': {
            if (!answered && isSelectable()) term = CHOICE;
            events.keypress('tab');
            break;
          }
          case 'up':
          case 'down': {
            events.keypress(round.key);
            break;
          }
          case 'enter': {
            // Enter on a settled batch answers the prompt: skip it there, so
            // the run can go on. Pressed while the batch is pending, it
            // answers too when the term already names the choice on screen.
            if (!answered && isSelectable()) break;
            if (!answered && submitsWhilePending()) answered = true;
            events.keypress('enter');
            break;
          }
        }
        if (term !== beforeKey) expectedTerms.push(asTerm(term));
        await report(JSON.stringify(round.key));

        if (round.settle === 'one') {
          await landOne();
          await report(JSON.stringify({ settle: 'one' }));
        } else if (round.settle === 'all') {
          while (scheduler.count() > 0) await landOne();
          await report(JSON.stringify({ settle: 'all' }));
        }
      }

      // A final typed character: it turns whatever readline's line holds into
      // the next search term, so a line an earlier key left dirty shows up
      // here. Once the prompt answered, it reaches nothing.
      if (!answered) {
        term += 'z';
        expectedTerms.push(term);
      }
      events.type('z');
      await report(JSON.stringify('z'));

      expect(terms, 'the term timeline the source recorded').toEqual(expectedTerms);
      if (answered) {
        await expect(answer, 'the answer enter submitted').resolves.toBe(CHOICE);
      }
    } finally {
      controller.abort();
      await answer.catch(() => {});
      // Let every fetch the scheduler still holds settle, so that no promise
      // outlives the test.
      while (scheduler.count() > 0) await scheduler.waitNext(1);
    }
  },
);

test.prop(
  [
    fc.scheduler(),
    fc.array(fc.constantFrom('a', 'b', 'c'), { minLength: 2, maxLength: 4 }),
    fc.integer({ min: 1, max: 4 }),
    fc.constantFrom<'up' | 'down'>('up', 'down'),
  ],
  { numRuns: 45 },
)(
  'an arrow key presses the pending query, never the query readline remembers',
  async (scheduler, chars, erased, arrow) => {
    // readline answers up/down with the query it remembers that starts with
    // the line, and its line editor runs before the prompt's key handler. The
    // prompt, waiting on a `source`, must still search for the query the user
    // is editing — not the committed one readline just pulled back into the
    // line.
    const terms: Array<string | undefined> = [];
    const source = (term: string | undefined) => {
      terms.push(term);
      return scheduler.schedule(Promise.resolve([]), `source(${term ?? '∅'})`);
    };

    const controller = new AbortController();
    const { answer, events, getScreen } = await render(
      search,
      { message: 'Pick', source },
      { signal: controller.signal },
    );
    void answer.then(
      () => {},
      () => {},
    );
    await flush();

    // Reference model: one query, edited and submitted, then edited back. No
    // batch ever lands, so every key is pressed while the fetch is pending and
    // none of them may change the query.
    let term = '';
    const expectedTerms: Array<string | undefined> = [undefined];
    const report = async (action: string) => {
      await flush();
      expect(terms.at(-1), `the term handed to source after ${action}`).toBe(
        asTerm(term),
      );
      expect(
        header(getScreen()).endsWith(term === '' ? 'Pick' : `Pick ${term}`),
        `the term on screen after ${action}: ${getScreen()}`,
      ).toBe(true);
    };

    try {
      for (const char of chars) {
        term += char;
        expectedTerms.push(term);
        events.type(char);
        await report(`typing ${char}`);
      }

      // Enter while the search for the typed query is pending: the prompt
      // ignores it, and readline pushes the line into its history.
      events.keypress('enter');
      await report('enter while the search is pending');

      for (let press = 0; press < erased; press++) {
        const before = term;
        term = term.slice(0, -1);
        if (term !== before) expectedTerms.push(asTerm(term));
        events.keypress('backspace');
        await report('backspace');
      }

      events.keypress(arrow);
      await report(arrow);

      // Typing continues the pending query instead of the recalled line.
      term += 'z';
      expectedTerms.push(term);
      events.type('z');
      await report('typing z');

      expect(terms, 'the term timeline the source recorded').toEqual(expectedTerms);
    } finally {
      controller.abort();
      await answer.catch(() => {});
      while (scheduler.count() > 0) await scheduler.waitNext(1);
    }
  },
);

test.prop(
  [
    fc.scheduler(),
    fc.array(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 3 }),
    fc.array(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 3 }),
  ],
  { numRuns: 30 },
)(
  'keys typed while a validation is pending leave one copy of the rejected term',
  async (scheduler, typed, ignored) => {
    // The line event cleared readline's line on enter, unless keys typed while
    // the validation ran restored it: restoring the rejected query afterwards
    // must not duplicate it in the line.
    const terms: Array<string | undefined> = [];
    const source = (term: string | undefined) => {
      terms.push(term);
      return [{ name: CHOICE, value: CHOICE }];
    };

    const controller = new AbortController();
    const { answer, events, getScreen } = await render(
      search,
      {
        message: 'Pick',
        source,
        validate: () => scheduler.schedule(Promise.resolve('Not this one'), 'validate'),
      },
      { signal: controller.signal },
    );
    void answer.then(
      () => {},
      () => {},
    );
    await flush();

    // Reference model: the typed characters, the query tab completes to, and
    // the same query once more when the final character is typed. Keys typed
    // while the validation is pending change nothing.
    let term = '';
    const expectedTerms: Array<string | undefined> = [undefined];
    const report = async (action: string) => {
      await flush();
      expect(terms.at(-1), `the term handed to source after ${action}`).toBe(
        asTerm(term),
      );
      expect(
        header(getScreen()).endsWith(term === '' ? 'Pick' : `Pick ${term}`),
        `the term on screen after ${action}: ${getScreen()}`,
      ).toBe(true);
    };

    try {
      for (const char of typed) {
        term += char;
        expectedTerms.push(term);
        events.type(char);
        await report(`typing ${char}`);
      }

      // Tab completes the typed characters to the choice on screen.
      events.keypress('tab');
      term = CHOICE;
      expectedTerms.push(term);
      await report('tab');

      // Enter submits the exact match; the validation is held by the
      // scheduler, so the prompt stays validating while the next keys land.
      events.keypress('enter');
      await report('enter');

      for (const char of ignored) {
        events.type(char);
        await report(`typing ${char} while validating`);
      }

      await scheduler.waitNext(1);
      await flush();
      expect(
        getScreen(),
        'the rejection is shown, with the term still on the header',
      ).toContain('Not this one');
      expect(header(getScreen()).endsWith(`Pick ${term}`)).toBe(true);

      term += 'z';
      expectedTerms.push(term);
      events.type('z');
      await report('typing z after the rejection');

      expect(terms, 'the term timeline the source recorded').toEqual(expectedTerms);
    } finally {
      controller.abort();
      await answer.catch(() => {});
      while (scheduler.count() > 0) await scheduler.waitNext(1);
    }
  },
);
