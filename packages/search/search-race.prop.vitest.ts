import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { render } from '@inquirer/testing';
import search from './src/index.ts';

// Captured before any timer mocking: renders flush on the real check phase
// even when the surrounding suite fakes timers.
const nativeSetImmediate = globalThis.setImmediate;

async function flush(): Promise<void> {
  await new Promise<void>((resolve) => nativeSetImmediate(resolve));
}

// Every query gets two entries whose names encode the query they answer, so
// the screen always reveals which batch is displayed.
function resultsFor(query: string) {
  return [0, 1].map((n) => ({
    name: `r${query.length}-${n} [${query}]`,
    value: query,
  }));
}

test.prop([fc.scheduler(), fc.array(fc.constantFrom('a', 'b', 'c'), { maxLength: 6 })], {
  numRuns: 100,
})(
  'displayed results always match the latest query, never a stale batch',
  async (s, chars) => {
    // The query timeline: the empty query fetches on mount, then one fetch
    // per typed character. All fetches are held pending by the scheduler
    // while typing completes, then resolved in a random order.
    const queries = ['', ...chars.map((_, i) => chars.slice(0, i + 1).join(''))];
    const lastQuery = queries.at(-1)!;

    const source = (term: string | undefined) =>
      s.schedule(Promise.resolve(resultsFor(term ?? '')), `source(${term ?? '∅'})`);

    const { answer, events, getScreen } = await render(search, {
      message: 'Search',
      source,
    });
    void answer.then(
      () => {},
      () => {},
    );

    for (const char of chars) {
      events.type(char);
      await flush();
    }

    // Which batch the screen displays, if any: entries are named
    // `r<query length>-<n> [<query>]`, unique per query.
    function displayedQuery(): string | undefined {
      const match = /r\d+-\d+ \[(.*?)\]/u.exec(getScreen());
      return match?.[1];
    }

    // Resolve the pending fetches one at a time, in the scheduler's random
    // order. A batch for a superseded query must never display: only the
    // latest query's batch may land (the prompt discards earlier ones with
    // its per-fetch abort signal), so at every step the screen shows
    // either nothing or the latest query's results.
    while (s.count() > 0) {
      await s.waitNext(1);
      await flush();
      const displayed = displayedQuery();
      if (displayed !== undefined) {
        expect(
          displayed,
          'a superseded query won the race and its batch was displayed',
        ).toBe(lastQuery);
      }
    }

    // With every fetch resolved, the latest query's results must be up.
    const screen = getScreen();
    expect(
      screen,
      `latest query's batch displayed once all fetches resolved:\n${screen}`,
    ).toContain(`r${lastQuery.length}-0`);

    // And submitting settles on the latest query, not an earlier one.
    events.keypress('enter');
    await expect(answer).resolves.toBe(lastQuery);
  },
);

test.prop(
  [
    fc.scheduler(),
    fc.array(fc.constantFrom('a', 'b', 'c'), { minLength: 2, maxLength: 6 }),
  ],
  { numRuns: 60 },
)(
  'submitting after the races settle always answers the latest query',
  async (s, chars) => {
    const source = (term: string | undefined) =>
      s.schedule(
        Promise.resolve([{ name: `entry [${term ?? '∅'}]`, value: term ?? '' }]),
        `source(${term ?? '∅'})`,
      );

    const { answer, events } = await render(search, { message: 'Search', source });

    for (const char of chars) {
      events.type(char);
      await flush();
    }

    // Enter while fetches are pending: results have not landed, so nothing
    // is selectable and the keypress must be ignored.
    events.keypress('enter');
    await flush();

    // Resolve every fetch in random order — stale ones included — then
    // submit: the answer can only be the latest query's entry.
    while (s.count() > 0) {
      await s.waitNext(1);
      await flush();
    }
    events.keypress('enter');

    await expect(answer).resolves.toBe(chars.join(''));
  },
);
