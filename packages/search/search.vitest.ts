import { stripVTControlCharacters } from 'node:util';
import { describe, it, expect, expectTypeOf, vi } from 'vitest';
import { AbortPromptError } from '@inquirer/core';
import { render } from '@inquirer/testing';
import search, { Separator } from './src/index.ts';

// Array of all countries names as string
const PROVINCES = [
  { name: 'Alberta', value: 'AB' },
  { name: 'British Columbia', value: 'BC' },
  { name: 'Manitoba', value: 'MB' },
  { name: 'New Brunswick', value: 'NB' },
  { name: 'Newfoundland and Labrador', value: 'NL' },
  { name: 'Nova Scotia', value: 'NS' },
  { name: 'Ontario', value: 'ON' },
  { name: 'Prince Edward Island', value: 'PE' },
  { name: 'Quebec', value: 'QC' },
  { name: 'Saskatchewan', value: 'SK' },
  { name: 'Northwest Territories', value: 'NT' },
  { name: 'Nunavut', value: 'NU' },
  { name: 'Yukon', value: 'YT' },
];

function getListSearch(
  choices: ReadonlyArray<
    Separator | { value: string; name?: string; disabled?: boolean | string }
  >,
) {
  return (term: string = '') => {
    if (!term) return choices;

    return choices.filter(
      (choice) =>
        Separator.isSeparator(choice) ||
        (choice.name ?? choice.value)
          .toLocaleLowerCase()
          .includes(term.toLocaleLowerCase()),
    );
  };
}

describe('search prompt', () => {
  it.each(['up', 'down'] as const)(
    'preserves the query when typing after %s navigation',
    async (key) => {
      const source = vi.fn(getListSearch(PROVINCES));
      const { answer, events, nextRender } = await render(search, {
        message: 'Select a Canadian province',
        source,
      });

      events.type('New');
      await nextRender();
      events.keypress(key);
      events.type('f');
      await nextRender();
      expect(source).toHaveBeenLastCalledWith('Newf', expect.anything());
      events.keypress('enter');
      await expect(answer).resolves.toEqual('NL');
    },
  );

  it('does not submit stale choices and keeps the search term while a search is pending', async () => {
    const { promise: resultsPromise, resolve: resolveResults } =
      Promise.withResolvers<Array<string>>();
    const terms: Array<string | undefined> = [];
    const { answer, events, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: (term: string | undefined) => {
        terms.push(term);
        return term ? resultsPromise : ['Alberta'];
      },
    });

    // A first enter while the search for "Que" is still pending must not
    // submit any stale choice.
    events.type('Que');
    await nextRender();
    events.keypress('enter');

    // The search term must survive the enter keypress.
    events.type('bec');
    await nextRender();

    resolveResults(['Quebec']);
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Quebec');
    expect(terms.at(-1)).toBe('Quebec');
  });

  it.each([
    { key: 'Enter', sequence: '\r' },
    { key: 'Tab', sequence: '\t' },
  ])(
    'ignores stale choices when typing and $key arrive together',
    async ({ sequence }) => {
      const { answer, events, nextRender } = await render(search, {
        message: 'Select a Canadian province',
        source: getListSearch(PROVINCES),
      });

      // The input decoder delivers the whole paste before the synchronous
      // source's new batch can settle in its microtask.
      events.type(`Que${sequence}`);
      await nextRender();
      events.keypress('enter');

      await expect(answer).resolves.toEqual('QC');
    },
  );

  it('submits a typed term that names the active choice before its batch settles', async () => {
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
    });

    // Alberta is still active from the initial batch, and the term names it:
    // whatever the pending lookup returns, the answer is the same.
    events.type('Alberta\r');

    await expect(answer).resolves.toEqual('AB');
    expect(getScreen()).toEqual('✔ Select a Canadian province Alberta');
  });

  it('submits a typed term that names the active choice while its async lookup is pending', async () => {
    const { promise } = Promise.withResolvers<Array<string>>();
    const { answer, events, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: (term: string | undefined) => (term ? promise : ['Alberta']),
    });

    events.type('Alberta');
    await nextRender();
    events.keypress('enter');

    await expect(answer).resolves.toEqual('Alberta');
  });

  it('waits for a refreshed batch after editing back to the previous query', async () => {
    let results = ['Alberta'];
    const { answer, events, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: () => results,
    });

    results = ['Quebec'];
    events.type('Q\u007f\r'); // Type Q, Backspace, then Enter in one input chunk.
    await nextRender();
    events.keypress('enter');

    await expect(answer).resolves.toEqual('Quebec');
  });

  // Answers the name Tab completes ("Alberta") with another choice first, so
  // a batch that settles during `validate()` makes that other choice active.
  const aliasSource = (term: string | undefined) => {
    if (!term) return PROVINCES;
    if (term === 'Alberta') {
      return [
        { name: 'Pick Other', value: 'ZZ' },
        { name: 'Alberta', value: 'AB' },
      ];
    }
    return [];
  };

  it('answers with the choice tab completed when the source replaces it while validating', async () => {
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a Canadian province',
      source: aliasSource,
    });

    events.type('\t\r'); // Tab completes "Alberta", Enter confirms it.
    await expect(answer).resolves.toEqual('AB');
    expect(getScreen()).toEqual('✔ Select a Canadian province Alberta');
  });

  it('returns the validated choice when the source reuses its objects', async () => {
    const choice = { name: 'Alberta', short: 'Alta.', value: 'AB' };
    const lookup = Promise.withResolvers<Array<typeof choice>>();
    const validation = Promise.withResolvers<boolean>();
    const validate = vi.fn(() => validation.promise);
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a province',
      source: (term?: string) => (term ? lookup.promise : [choice]),
      validate,
    });

    events.type('\t\r');
    await nextRender();
    Object.assign(choice, { name: 'Quebec', short: 'Que.', value: 'QC' });
    lookup.resolve([choice]);
    await nextRender();
    validation.resolve(true);

    await expect(answer).resolves.toBe('AB');
    expect(validate).toHaveBeenCalledExactlyOnceWith('AB');
    expect(getScreen()).toBe('✔ Select a province Alta.');
  });

  it.each(['lookup', 'validation'])(
    'reveals the file replacing a rejected folder when %s finishes first',
    async (first) => {
      const lookup = Promise.withResolvers<string[]>();
      const validation = Promise.withResolvers<string>();
      const { answer, events, getScreen, nextRender } = await render(search, {
        message: 'Select a file',
        source: (term?: string) => (term ? lookup.promise : ['dist/']),
        validate: (file: string) => (file === 'dist/' ? validation.promise : true),
      });

      events.type('\t\r'); // Complete and submit the folder in one input chunk.
      const load = () => lookup.resolve(['dist/index.js', 'dist/main.js']);
      const reject = () => validation.resolve('A file is required');
      const [earlier, later] = first === 'lookup' ? [load, reject] : [reject, load];
      earlier();
      await nextRender();
      later();
      await nextRender();

      const screen = getScreen();
      events.keypress('enter');
      await expect(answer).resolves.toBe('dist/index.js');
      expect(screen).toContain('❯ dist/index.js');
      expect(screen).not.toContain('A file is required');
    },
  );

  // The batch Tab's completion fetches settles while `validate()` rejects AB:
  // the error shows only while Enter would submit AB again.
  it.each([
    { refreshed: 'AB', shows: '> Unavailable', hides: '❯ Alberta' },
    { refreshed: 'ZZ', shows: '❯ Alberta', hides: '> Unavailable' },
  ])(
    'shows the rejection of AB over a refreshed Alberta choice of value $refreshed only when it is AB',
    async ({ refreshed, shows, hides }) => {
      const { answer, events, getScreen, nextRender } = await render(search, {
        message: 'Select a place',
        source: (term?: string) => [{ name: 'Alberta', value: term ? refreshed : 'AB' }],
        validate: vi.fn().mockReturnValueOnce('Unavailable').mockReturnValue(true),
      });

      events.type('\t\r');
      await nextRender();
      expect(getScreen()).toContain(shows);
      expect(getScreen()).not.toContain(hides);
      events.keypress('enter');
      await expect(answer).resolves.toBe(refreshed);
    },
  );

  it('shows a failed search rather than the rejection of a choice it removed', async () => {
    const controller = new AbortController();
    const lookup = Promise.withResolvers<string[]>();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Select a file',
        source: (term?: string) => (term ? lookup.promise : ['dist/']),
        validate: () => 'A file is required',
      },
      { signal: controller.signal },
    );

    events.type('\t\r');
    lookup.reject(new Error('Cannot read dist/'));
    await nextRender();
    expect(getScreen()).toContain('> Cannot read dist/');
    expect(getScreen()).not.toContain('A file is required');

    controller.abort();
    await expect(answer).rejects.toThrow();
  });

  it('answers with the refreshed first choice once its batch settled', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: aliasSource,
    });

    events.keypress('tab');
    await nextRender();
    events.keypress('enter');

    await expect(answer).resolves.toEqual('ZZ');
    expect(getScreen()).toEqual('✔ Select a Canadian province Pick Other');
  });

  it.each([{ initial: ['Alberta'] }, { initial: [] }])(
    'keeps the pending query on tab with initial results $initial',
    async ({ initial }) => {
      const { promise, resolve } = Promise.withResolvers<Array<string>>();
      const source = vi.fn((term: string | undefined) => (term ? promise : initial));
      const { answer, events, nextRender } = await render(search, {
        message: 'Select a Canadian province',
        source,
      });

      events.type('Que');
      await nextRender();
      events.keypress('tab');
      events.type('bec');
      expect(source).toHaveBeenLastCalledWith('Quebec', expect.anything());

      resolve(['Quebec']);
      await nextRender();
      events.keypress('enter');
      await expect(answer).resolves.toBe('Quebec');
    },
  );

  it('keeps the pending query on up arrow when readline has history', async () => {
    const pending = Promise.withResolvers<Array<string>>();
    const source = vi.fn((term: string | undefined) =>
      term === 'Ol' || term === 'Oli' ? pending.promise : [],
    );
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a province',
      source,
    });

    // Seed readline history with an earlier enter on an empty-result query.
    events.type('Old');
    await nextRender();
    events.keypress('enter');

    // Edit the query so a new search is pending, then press Up before it settles.
    events.keypress('backspace');
    await nextRender();
    const callsBefore = source.mock.calls.length;
    events.keypress('up');

    expect(getScreen().split('\n')[0]?.trimEnd()).toBe('? Select a province Ol');
    expect(source).toHaveBeenCalledTimes(callsBefore);

    // Typing continues editing the pending query instead of the recalled history.
    events.type('i');
    expect(source).toHaveBeenLastCalledWith('Oli', expect.anything());

    pending.resolve(['Oliver']);
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toBe('Oliver');
  });

  // Surface the prompt status in the message text: the default theme only
  // distinguishes `loading` through the spinner prefix (delayed 300ms), while
  // these tests assert the status painted at the moment a keystroke-triggered
  // search starts.
  const statusMessage = (text: string, status: string) => `«${status}» ${text}`;

  it('paints the loading status while a search triggered by typing is pending', async () => {
    const abortController = new AbortController();
    const { promise: pendingResults } = Promise.withResolvers<Array<string>>();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Select a Canadian province',
        source: (term: string | undefined) => (term ? pendingResults : ['Alberta']),
        theme: { style: { message: statusMessage } },
      },
      { signal: abortController.signal },
    );

    // The fetch triggered by the keystroke is pending: the `loading` status
    // set by the search effect must be on screen without waiting for the
    // fetch to settle.
    events.type('N');
    await nextRender();
    expect(getScreen()).toContain('«loading» Select a Canadian province N');

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('clears a previous search error as soon as the retry starts', async () => {
    const abortController = new AbortController();
    const { promise: retryResults, resolve: resolveRetry } =
      Promise.withResolvers<Array<string>>();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Select a Canadian province',
        source: (term: string | undefined) => {
          if (!term) return ['Alberta'];
          if (term === 'N') throw new Error("You're being rate limited");
          return retryResults;
        },
        theme: { style: { message: statusMessage } },
      },
      { signal: abortController.signal },
    );

    // The first search fails: its error reaches the screen.
    events.type('N');
    await nextRender();
    expect(getScreen()).toContain("You're being rate limited");

    // Typing again starts a new search: the error must leave the screen as
    // soon as the retry is pending, together with the loading status.
    events.type('e');
    await nextRender();
    expect(getScreen()).toContain('«loading» Select a Canadian province Ne');
    expect(getScreen()).not.toContain("You're being rate limited");

    resolveRetry(['New Brunswick']);
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toEqual('New Brunswick');
  });

  it('does not start another validation while one is pending', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const validate = vi.fn(() => validation);
    const { answer, events } = await render(search, {
      message: 'Select a Canadian province',
      source: () => ['Quebec'],
      validate,
    });

    events.keypress('enter');
    events.keypress('enter');
    resolveValidation(true);

    await expect(answer).resolves.toEqual('Quebec');
    expect(validate).toHaveBeenCalledOnce();
  });

  it('ignores query edits while validating the selected choice', async () => {
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const source = vi.fn(getListSearch(PROVINCES));
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a Canadian province',
      source,
      validate: () => validation,
    });

    events.keypress('enter');
    events.type('Que');
    resolveValidation(true);

    await expect(answer).resolves.toEqual('AB');
    expect(source).toHaveBeenCalledOnce();
    expect(getScreen()).toContain('Alberta');
  });

  it('restores the completed query after validation fails despite ignored typing', async () => {
    const controller = new AbortController();
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const source = vi.fn(getListSearch(PROVINCES));
    const { answer, events, nextRender } = await render(
      search,
      {
        message: 'Select a Canadian province',
        initialValue: 'Al',
        source,
        validate: () => validation,
      },
      { signal: controller.signal },
    );

    events.keypress('enter');
    events.type('ignored');
    resolveValidation(false);
    await nextRender();
    events.type('x');

    expect(source).toHaveBeenLastCalledWith('Albertax', expect.anything());
    controller.abort();
    await expect(answer).rejects.toThrow();
  });

  it('restores an exact-match query without duplicating it after validation fails despite ignored input', async () => {
    const controller = new AbortController();
    const { promise: validation, resolve: resolveValidation } =
      Promise.withResolvers<boolean>();
    const source = vi.fn(getListSearch(PROVINCES));
    const { answer, events, nextRender } = await render(
      search,
      {
        message: 'Select a Canadian province',
        initialValue: 'Alberta',
        source,
        validate: () => validation,
      },
      { signal: controller.signal },
    );

    events.keypress('enter');
    events.type('ignored');
    resolveValidation(false);
    await nextRender();

    events.keypress('backspace');
    expect(source).toHaveBeenLastCalledWith('Albert', expect.anything());

    events.type('ax');
    expect(source).toHaveBeenLastCalledWith('Albertax', expect.anything());

    controller.abort();
    await expect(answer).rejects.toThrow(AbortPromptError);
  });

  it('allows to search', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.type('New');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('NB');
    expect(getScreen()).toMatchInlineSnapshot(
      `"✔ Select a Canadian province New Brunswick"`,
    );
  });

  it('starts searching with an initial value', async () => {
    const terms: Array<string | undefined> = [];
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: (term: string | undefined) => {
        terms.push(term);
        return getListSearch(PROVINCES)(term);
      },
      initialValue: 'New',
    });

    expect(terms[0]).toBe('New');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.type('foundland');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province Newfoundland
      ❯ Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress({ name: 'backspace', ctrl: true });
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.type('Quebec');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province Quebec
      ❯ Quebec

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('QC');
  });

  it('works with string results', async () => {
    const choices = [
      'Stark',
      'Lannister',
      'Targaryen',
      'Baratheon',
      'Greyjoy',
      'Martell',
      'Tyrell',
      'Arryn',
      'Tully',
    ];

    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a family',
      source: (term: string = '') => choices.filter((choice) => choice.includes(term)),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
      ❯ Stark
        Lannister
        Targaryen
        Baratheon
        Greyjoy
        Martell
        Tyrell

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
        Stark
      ❯ Lannister
        Targaryen
        Baratheon
        Greyjoy
        Martell
        Tyrell

      ↑↓ navigate • ⏎ select"
    `);

    events.type('Targ');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family Targ
      ❯ Targaryen

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('Targaryen');
  });

  it('allows to search and navigate the list', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.type('N');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province N
      ❯ Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario
        Prince Edward Island
        Saskatchewan

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province N
        Manitoba
        New Brunswick
      ❯ Newfoundland and Labrador
        Nova Scotia
        Ontario
        Prince Edward Island
        Saskatchewan

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('NL');
    expect(getScreen()).toMatchInlineSnapshot(
      `"✔ Select a Canadian province Newfoundland and Labrador"`,
    );
  });

  it('controls bounds of the list when navigating', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
    });

    events.type('New');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('up');
    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);
    events.keypress('down');
    events.keypress('down');
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
        New Brunswick
      ❯ Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('up');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('NB');
    expect(getScreen()).toMatchInlineSnapshot(
      `"✔ Select a Canadian province New Brunswick"`,
    );
  });

  it('handles search errors', async () => {
    const abortController = new AbortController();
    let failWith: string | Error = new Error("You're being rate limited");
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Select a Canadian province',
        source: (term: string | void) => {
          if (!term) return Promise.resolve([]);

          // A non-Error rejection is the fallback's input; that is the case tested here.
          /* oxlint-disable-next-line typescript/prefer-promise-reject-errors */
          return Promise.reject(failWith);
        },
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province

      ↑↓ navigate • ⏎ select"
    `);

    events.type('New');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      > You're being rate limited

      ↑↓ navigate • ⏎ select"
    `);

    // A rejection that carries no usable message (a non-Error, or an empty
    // Error) shows the generic fallback instead of nothing at all.
    failWith = 'not an Error';
    events.type('!');
    await nextRender();
    expect(getScreen()).toContain('Search failed');

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('stops loading after a source failure and lets the user search again', async () => {
    const { promise: failedSearch, reject } = Promise.withResolvers<string[]>();
    const controller = new AbortController();
    const validate = vi.fn(() => true);
    const source = vi.fn((term: string | undefined) => {
      if (term === 'Q') return failedSearch;
      return term ? ['Quebec'] : ['Alberta', 'Manitoba'];
    });
    const { answer, events, getScreen, nextRender } = await render(
      search<string>,
      {
        message: 'Select a Canadian province',
        source,
        validate,
        theme: {
          style: { message: (text: string, status: string) => `${status} ${text}` },
        },
      },
      { signal: controller.signal },
    );

    try {
      expect(getScreen()).toContain('❯ Alberta');
      events.keypress('down');
      await nextRender();
      expect(getScreen()).toContain('❯ Manitoba');
      events.type('Q');
      expect(source).toHaveBeenLastCalledWith('Q', expect.anything());

      reject(new Error('Search request failed'));
      await nextRender();
      expect(getScreen()).toContain('Search request failed');
      expect(getScreen()).toContain('idle Select a Canadian province Q');

      events.keypress('up');
      events.keypress('enter');
      expect(validate).not.toHaveBeenCalled();

      events.type('ue');
      await vi.waitFor(() => {
        expect(getScreen()).toContain('idle Select a Canadian province Que');
        expect(getScreen()).toContain('❯ Quebec');
      });
      events.keypress('enter');
      await expect(answer).resolves.toBe('Quebec');
    } finally {
      controller.abort();
      await answer.catch(() => {});
    }
  });

  it('handles empty results', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Select a Canadian province',
        source: () => [],
      },
      { signal: abortController.signal },
    );

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province

      ↑↓ navigate • ⏎ select"
    `);

    events.type('N');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province N
      > No results found

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('backspace');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province

      ↑↓ navigate • ⏎ select"
    `);

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('handles separators & disabled choices', async () => {
    const choices = [
      new Separator('~ Americas ~'),
      { value: 'Canada' },
      { value: 'United States' },
      { value: 'Mexico' },
      new Separator('~ Europe ~'),
      { value: 'France', disabled: 'Cannot be selected during the Olympics' },
      { value: 'Germany', disabled: true },
      { value: 'Spain' },
    ];

    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a country',
      source: getListSearch(choices),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country
       ~ Americas ~
      ❯ Canada
        United States
        Mexico
       ~ Europe ~
      - France Cannot be selected during the Olympics
      - Germany (disabled)

      ↑↓ navigate • ⏎ select"
    `);

    events.type('France');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country France
       ~ Americas ~
       ~ Europe ~
      - France Cannot be selected during the Olympics

      ↑↓ navigate • ⏎ select"
    `);

    // This event will be ignored;
    events.keypress('enter');

    Array.from({ length: 'France'.length }).forEach(() => events.keypress('backspace'));
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country
       ~ Americas ~
      ❯ Canada
        United States
        Mexico
       ~ Europe ~
      - France Cannot be selected during the Olympics
      - Germany (disabled)

      ↑↓ navigate • ⏎ select"
    `);

    events.type('United');
    await nextRender();
    events.keypress('enter');

    await expect(answer).resolves.toEqual('United States');
    expect(getScreen()).toMatchInlineSnapshot(`"✔ Select a country United States"`);
  });

  it('lands on disabled results by arrow keys and refuses to select them', async () => {
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a country',
      source: () => [
        { value: 'Canada' },
        { value: 'France', disabled: true },
        { value: 'Spain' },
      ],
    });

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country
        Canada
      ❯ France (disabled)
        Spain

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country
      > This option is disabled and cannot be selected.

      ↑↓ navigate • ⏎ select"
    `);

    // Moving on dismisses the error and the prompt answers normally.
    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a country
        Canada
      - France (disabled)
      ❯ Spain

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('Spain');
  });

  it.each([true, false])(
    'stops at a disabled result at the end of the list (loop=%s)',
    async (loop) => {
      const { answer, events, getScreen } = await render(search, {
        message: 'Select a country',
        loop,
        source: () => [{ value: 'Canada' }, { value: 'France', disabled: true }],
      });

      events.keypress('down');
      expect(getScreen()).toContain('❯ France (disabled)');

      // Past the last result the cursor wraps with loop and stays without it.
      events.keypress('down');
      expect(getScreen()).toContain(loop ? '❯ Canada' : '❯ France (disabled)');

      if (!loop) events.keypress('up');
      events.keypress('enter');
      await expect(answer).resolves.toEqual('Canada');
    },
  );

  it('handles choices with descriptions', async () => {
    const choices = [
      { value: 'Stark', description: 'Winter is coming' },
      { value: 'Lannister', description: 'Hear me roar' },
      { value: 'Targaryen', description: 'Fire and blood' },
    ];

    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a family',
      source: getListSearch(choices),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
      ❯ Stark
        Lannister
        Targaryen

      Winter is coming
      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('down');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family
        Stark
      ❯ Lannister
        Targaryen

      Hear me roar
      ↑↓ navigate • ⏎ select"
    `);

    events.type('Targ');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a family Targ
      ❯ Targaryen

      Fire and blood
      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('Targaryen');
  });

  it('allows default parameters to be used as source function parameters', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      search,
      {
        message: 'Select a family',
        source: (term: string = '') => {
          expectTypeOf(term).toEqualTypeOf<string>();
          return [];
        },
      },
      { signal: abortController.signal },
    );

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('Autocomplete with tab', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.type('New');

    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('tab');
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New Brunswick
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('NB');
  });

  it('keeps the search term on tab when there is nothing to complete', async () => {
    const source = vi.fn((term: string | undefined) =>
      [{ value: 'France', disabled: true }, { value: 'Spain' }].filter(
        ({ value }) => !term || value.startsWith(term),
      ),
    );
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a country',
      source,
    });

    for (const [typed, term, result] of [
      ['Fr', 'Fr', '- France (disabled)'],
      ['x', 'Frx', '> No results found'],
    ] as const) {
      events.type(typed);
      await nextRender();
      events.type('\t');
      expect(getScreen()).toContain(`? Select a country ${term}\n${result}`);
      expect(source).toHaveBeenLastCalledWith(term, expect.anything());
    }

    // The next edit continues from the same term.
    events.keypress('backspace');
    await nextRender();
    expect(source).toHaveBeenLastCalledWith('Fr', expect.anything());

    events.keypress({ name: 'backspace', ctrl: true });
    events.type('Sp');
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toBe('Spain');
  });

  it('keeps the cursor in place on tab when there is nothing to complete', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      { message: 'Select a country', source: () => [] },
      { signal: abortController.signal },
    );

    events.type('Mke');
    await nextRender();
    events.keypress('left');
    events.keypress('left');
    events.keypress('tab');
    events.type('i');
    await nextRender();
    expect(getScreen()).toContain('? Select a country Mike');

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('keeps the cursor in place on tab while the search is pending', async () => {
    const { promise, resolve } = Promise.withResolvers<Array<string>>();
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a country',
      source: (term: string | undefined) => (term ? promise : []),
    });

    events.type('Mke');
    await nextRender();
    events.keypress('left');
    events.keypress('left');
    events.keypress('tab');
    events.type('i');
    expect(getScreen()).toContain('? Select a country Mike');

    resolve(['Mike']);
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toBe('Mike');
  });

  it('keeps the cursor in place on tab when the query already matches the active choice', async () => {
    const abortController = new AbortController();
    const { answer, events, getScreen, nextRender } = await render(
      search,
      {
        message: 'Select a country',
        source: (term: string | undefined) =>
          term === 'Mike' ? [{ name: 'Mike', value: 'mike' }] : [],
      },
      { signal: abortController.signal },
    );

    events.type('Mike');
    await nextRender();
    events.keypress('left');
    events.keypress('left');
    events.keypress('tab');
    events.type('X');
    await nextRender();
    expect(getScreen()).toContain('? Select a country MiXke');

    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it.each([
    { status: 'no results', source: (_term: string | undefined) => [] },
    {
      status: 'loading',
      source: (term: string | undefined) =>
        term ? Promise.withResolvers<Array<string>>().promise : [],
    },
  ])(
    'deletes nothing on Shift+Tab, which inserts no tab character ($status)',
    async ({ source }) => {
      const abortController = new AbortController();
      const { answer, events, getScreen, nextRender } = await render(
        search,
        { message: 'Select a country', source },
        { signal: abortController.signal },
      );

      events.type('Mike');
      await nextRender();
      events.keypress({ name: 'tab', shift: true });
      events.type('!');
      await nextRender();
      expect(getScreen()).toContain('? Select a country Mike!');

      abortController.abort();
      await expect(answer).rejects.toThrow();
    },
  );

  it('Autocomplete when pressing enter fail validation', async () => {
    const FOLDERS = ['src', 'dist'];
    const FILES = ['src/index.mts', 'dist/index.js'];

    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a file',
      source: (term?: string) => {
        if (term && FOLDERS.includes(term)) {
          return FILES.filter((file) => file.includes(term)).map((file) => ({
            name: file,
            value: file,
          }));
        }

        return FOLDERS.filter((folder) => !term || folder.includes(term)).map((file) => ({
          name: file,
          value: file,
        }));
      },
      validate: (value: string) => (FILES.includes(value) ? true : 'Invalid file'),
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a file
      ❯ src
        dist

      ↑↓ navigate • ⏎ select"
    `);

    events.type('di');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a file di
      ❯ dist

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a file dist
      ❯ dist/index.js

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('dist/index.js');
  });

  it.each(['up', 'down'] as const)(
    'shows the new selection after moving %s from a rejected match',
    async (key) => {
      const places = key === 'up' ? ['Yorkshire', 'York'] : ['York', 'Yorkshire'];
      const source = vi.fn(() => places);
      const { answer, events, getScreen, nextRender } = await render(search, {
        message: 'Select a place',
        initialValue: 'York',
        default: 'York',
        source,
        validate: (value: string) => value !== 'York' || 'York is unavailable',
        // Non-looping, so moving past the end stays on the rejected choice.
        loop: false,
      });

      events.keypress('enter');
      await nextRender();
      expect(getScreen()).toContain('York is unavailable');

      // Moving past the end leaves the rejected choice active.
      events.keypress(key === 'up' ? 'down' : 'up');
      expect(getScreen()).toContain('York is unavailable');

      events.keypress(key);
      expect(getScreen()).toContain('❯ Yorkshire');
      expect(source).toHaveBeenCalledTimes(1);
      events.keypress('enter');
      await expect(answer).resolves.toBe('Yorkshire');
    },
  );

  it('keeps a previously submitted term out of the line on up and down', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a place',
      source: (term: string | undefined) =>
        ['York', 'Yorkshire'].filter((place) => !term || place.includes(term)),
      validate: (value: string) => value !== 'York' || 'York is unavailable',
    });

    events.type('York');
    await nextRender();
    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toContain('York is unavailable');

    // Readline remembers the submitted "York", and its up arrow recalls a
    // remembered line that starts with the current one: navigating must not
    // bring it back into the term being typed.
    for (const _ of 'ork') events.keypress('backspace');
    await nextRender();
    events.keypress('up');
    events.type('o');
    await nextRender();
    expect(getScreen().split('\n')[0]?.trimEnd()).toBe('? Select a place Yo');

    events.type('rks');
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toBe('Yorkshire');
  });

  it('handles validation errors', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
      validate: (value: string) => {
        if (value === 'NB') return 'New Brunswick is unavailable at the moment.';
        if (value === 'AB') return false; // Test default error
        return true;
      },
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province Alberta
      ❯ Alberta

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province Alberta
      > A valid choice must be selected

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress({ name: 'backspace', ctrl: true });
    events.type('New Brun');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New Brun
      ❯ New Brunswick

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New Brunswick
      ❯ New Brunswick

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New Brunswick
      > New Brunswick is unavailable at the moment.

      ↑↓ navigate • ⏎ select"
    `);

    // The rejected name is now restored to the readline line: one word
    // delete leaves "New " behind, so delete the rest before typing the
    // next query.
    events.keypress({ name: 'backspace', ctrl: true });
    events.keypress({ name: 'backspace', ctrl: true });
    events.type('Quebec');
    await nextRender();
    events.keypress('enter');
    await expect(answer).resolves.toEqual('QC');
  });

  it('Allows setting a default value', async () => {
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
      default: 'ON',
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
      ❯ Ontario
        Prince Edward Island
        Quebec
        Saskatchewan

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('ON');
  });

  it('Falls back to first item when default value is not found', async () => {
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
      default: 'INVALID',
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('AB');
  });

  it('Does not reapply default after searching', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a Canadian province',
      source: getListSearch(PROVINCES),
      default: 'ON',
    });

    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
      ❯ Ontario
        Prince Edward Island
        Quebec
        Saskatchewan

      ↑↓ navigate • ⏎ select"
    `);

    events.type('New');
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province New
      ❯ New Brunswick
        Newfoundland and Labrador

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress({ name: 'backspace', ctrl: true });
    await nextRender();
    expect(getScreen()).toMatchInlineSnapshot(`
      "? Select a Canadian province
      ❯ Alberta
        British Columbia
        Manitoba
        New Brunswick
        Newfoundland and Labrador
        Nova Scotia
        Ontario

      ↑↓ navigate • ⏎ select"
    `);

    events.keypress('enter');
    await expect(answer).resolves.toEqual('AB');
  });

  // The displayed query and readline's line must stay in sync: after any
  // handler rewrites the shown value, the next keystroke edits what is shown
  // — typing appends, Backspace removes one character.
  describe('the shown query stays editable after the prompt rewrites it', () => {
    type Step =
      | 'enter'
      | 'tab'
      | 'up'
      | 'down'
      | 'backspace'
      | 'ctrl+backspace'
      | { type: string };

    const cases: Array<{
      after: string;
      steps: Step[];
      shown: string;
      probe: string;
      typed: string;
      edited: string;
      settle: Step[];
      answer: string;
      validate?: (value: string) => boolean | string;
    }> = [
      {
        // The selected name is also the exact query: validate rejects it and
        // the term must stay editable on the line.
        after: 'a rejected exact-name match',
        steps: [{ type: 'Alberta' }, 'enter'],
        shown: 'Alberta',
        probe: 'x',
        typed: 'Albertax',
        edited: 'Alberta',
        settle: ['ctrl+backspace', { type: 'Yukon' }, 'enter'],
        answer: 'YT',
        validate: (value: string) => value !== 'AB',
      },
      {
        after: 'tab autocompletion',
        steps: [{ type: 'New' }, 'tab'],
        shown: 'New Brunswick',
        probe: 's',
        typed: 'New Brunswicks',
        edited: 'New Brunswick',
        settle: ['ctrl+backspace', 'ctrl+backspace', { type: 'Yukon' }, 'enter'],
        answer: 'YT',
      },
      {
        after: 'arrow navigation',
        steps: [{ type: 'New' }, 'down'],
        shown: 'New',
        probe: 'f',
        typed: 'Newf',
        edited: 'New',
        settle: [{ type: 'foundland' }, 'enter'],
        answer: 'NL',
      },
    ];

    it.each(cases)('after $after', async (row) => {
      const { answer, events, getScreen, nextRender } = await render(search, {
        message: 'Select a Canadian province',
        source: getListSearch(PROVINCES),
        ...(row.validate === undefined ? {} : { validate: row.validate }),
      });

      // The source runs asynchronously, so every keystroke needs a render to
      // settle before the next one (and finally Enter) reads the results.
      const send = async (steps: Step[]) => {
        for (const step of steps) {
          if (step === 'ctrl+backspace') {
            events.keypress({ name: 'backspace', ctrl: true });
          } else if (typeof step === 'string') {
            events.keypress(step);
          } else {
            events.type(step.type);
          }
          await nextRender();
        }
      };
      const promptLine = () => (getScreen().split('\n')[0] ?? '').trimEnd();

      await send(row.steps);
      expect(promptLine()).toBe(`? Select a Canadian province ${row.shown}`);

      // Typing appends to the shown query...
      await send([{ type: row.probe }]);
      expect(promptLine()).toBe(`? Select a Canadian province ${row.typed}`);

      // ...and Backspace removes exactly one character.
      await send(['backspace']);
      expect(promptLine()).toBe(`? Select a Canadian province ${row.edited}`);

      await send(row.settle);
      await expect(answer).resolves.toEqual(row.answer);
    });
  });

  it('resets the active cursor to the first selectable choice when source returns unchanged results', async () => {
    const choices = [
      new Separator('~ Group ~'),
      { name: 'Disabled First', value: 'disabled', disabled: true },
      { name: 'Alberta', value: 'AB' },
      { name: 'Manitoba', value: 'MB' },
    ];
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a province',
      source: () => choices,
    });

    expect(getScreen()).toContain('❯ Alberta');
    events.keypress('down');
    expect(getScreen()).toContain('❯ Manitoba');

    // Typing triggers a new fetch that returns the same constant array;
    // the active cursor must reset to the first selectable choice.
    events.type('x');
    await nextRender();
    expect(getScreen()).toContain('❯ Alberta');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('AB');
  });

  it('resets the active cursor when an async source returns unchanged results', async () => {
    const choices = ['Alberta', 'Manitoba', 'Quebec'];
    let resolveNext: ((items: string[]) => void) | undefined;
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a province',
      source: (term: string | undefined) => {
        if (!term) return choices;
        return new Promise<string[]>((resolve) => {
          resolveNext = resolve;
        });
      },
    });

    events.keypress('down');
    expect(getScreen()).toContain('❯ Manitoba');

    events.type('x');
    await nextRender();
    resolveNext!(choices);
    await nextRender();

    expect(getScreen()).toContain('❯ Alberta');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('Alberta');
  });

  it('picks up updated elements when source mutates and returns the same array reference', async () => {
    const buffer: string[] = [];
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select an item',
      source: (term: string | undefined) => {
        buffer.length = 0;
        buffer.push(term ? `match:${term}` : 'initial');
        return buffer;
      },
    });

    expect(getScreen()).toContain('❯ initial');

    events.type('a');
    await nextRender();
    expect(getScreen()).toContain('❯ match:a');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('match:a');
  });

  it('picks up updated fields when source mutates and returns the same choice objects', async () => {
    const choices: { name: string; value: string; disabled: boolean | string }[] = [
      { name: 'Alberta', value: 'AB', disabled: false },
      { name: 'Manitoba', value: 'MB', disabled: false },
    ];
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a province',
      source: (term: string | undefined) => {
        // Reuse the same choice objects, updating them for the new query.
        for (const choice of choices) {
          choice.disabled = term === 'x' && choice.value === 'AB' ? 'Closed' : false;
        }
        return choices;
      },
    });

    expect(getScreen()).toContain('❯ Alberta');

    events.type('x');
    await nextRender();
    expect(getScreen()).toContain('- Alberta Closed');
    expect(getScreen()).toContain('❯ Manitoba');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('MB');
  });

  it('aborts the signal passed to source when superseded, even if read lazily', async () => {
    const abortController = new AbortController();
    const capturedOpts: Array<{ signal: AbortSignal }> = [];
    const eagerSignals: AbortSignal[] = [];

    const { answer, events, nextRender } = await render(
      search,
      {
        message: 'Select an item',
        source: (term: string | undefined, opt: { signal: AbortSignal }) => {
          capturedOpts.push(opt);
          if (term === 'a') {
            eagerSignals.push(opt.signal);
          }
          return [term ?? 'initial'];
        },
      },
      { signal: abortController.signal },
    );

    // First call did not read opt.signal yet; typing supersedes it.
    events.type('a');
    await nextRender();
    expect(capturedOpts[0]!.signal.aborted).toBe(true);
    expect(eagerSignals[0]!.aborted).toBe(false);

    // Typing again supersedes the eager-read call too.
    events.type('b');
    await nextRender();
    expect(eagerSignals[0]!.aborted).toBe(true);

    abortController.abort();
    await expect(answer).rejects.toThrow();
    expect(capturedOpts.at(-1)!.signal.aborted).toBe(true);
  });

  it('does not apply default on a later batch after an empty initial fetch', async () => {
    const { answer, events, getScreen, nextRender } = await render(search, {
      message: 'Select a province',
      default: 'QC',
      source: (term: string | undefined) => (term ? PROVINCES : []),
    });

    events.type('a');
    await nextRender();
    expect(getScreen()).toContain('❯ Alberta');

    events.keypress('enter');
    await expect(answer).resolves.toEqual('AB');
  });

  it('skips a disabled choice when resolving the default option', async () => {
    const choices = [
      { name: 'Disabled Ontario', value: 'ON', disabled: true },
      { name: 'Active Ontario', value: 'ON' },
    ];
    const { answer, events, getScreen } = await render(search, {
      message: 'Select a province',
      default: 'ON',
      source: () => choices,
    });

    expect(getScreen()).toContain('❯ Active Ontario');
    events.keypress('enter');
    await expect(answer).resolves.toEqual('ON');
  });

  // A choice name can carry terminal styling. The styling belongs to the
  // display only: what the prompt compares against the query, writes to
  // readline and hands to `source` is the plain text of the name.
  describe('styled choice names', () => {
    const bold = (text: string) => `\u001B[1m${text}\u001B[22m`;
    const green = (text: string) => `\u001B[32m${text}\u001B[39m`;

    // A source filtering on the plain text of the styled names, as a source
    // must when its choices are styled.
    const styledChoices =
      <Value>(rows: ReadonlyArray<{ name: string; value: Value }>) =>
      (term?: string) =>
        rows.filter(
          ({ name }) =>
            !term ||
            stripVTControlCharacters(name).toLowerCase().includes(term.toLowerCase()),
        );

    it.each([
      { style: bold, styled: 'bold' },
      { style: green, styled: 'colored' },
    ])('completes a $styled name on tab with its plain text', async ({ style }) => {
      const source = vi.fn(
        styledChoices([{ name: style('New Brunswick'), value: 'NB' }]),
      );
      const { answer, events, getScreen, nextRender } = await render(search, {
        message: 'Select a Canadian province',
        source,
      });

      events.type('New');
      await nextRender();
      events.keypress('tab');
      await nextRender();

      // The query holds the plain name: `source` gets plain text, and the
      // styled name still displays as styled.
      expect(source).toHaveBeenLastCalledWith('New Brunswick', expect.anything());
      expect(getScreen()).toContain('? Select a Canadian province New Brunswick');

      // The completed query is plain, so it stays editable.
      events.keypress('backspace');
      await nextRender();
      expect(source).toHaveBeenLastCalledWith('New Brunswic', expect.anything());

      events.type('k');
      await nextRender();
      events.keypress('enter');
      await expect(answer).resolves.toBe('NB');
    });

    it.each([
      { style: bold, styled: 'bold' },
      { style: green, styled: 'colored' },
    ])(
      'keeps a rejected $styled name query plain and shows the validation error',
      async ({ style }) => {
        const source = vi.fn(
          styledChoices([
            { name: style('Alberta'), value: 'AB' },
            { name: style('Yukon'), value: 'YT' },
          ]),
        );
        const { answer, events, getScreen, nextRender } = await render(search, {
          message: 'Select a Canadian province',
          initialValue: 'Alb',
          source,
          validate: (value: string) => (value === 'AB' ? 'Alberta is unavailable' : true),
        });

        // The query is only a prefix of the rejected name, so the plain name
        // replaces it — no escape code reaches readline or `source`.
        events.keypress('enter');
        await nextRender();
        expect(source).toHaveBeenLastCalledWith('Alberta', expect.anything());
        expect(getScreen()).toContain('? Select a Canadian province Alberta');

        // The query now equals the active name, so it is restored as typed and
        // the error shows instead of searching the styled name.
        events.keypress('enter');
        await nextRender();
        expect(source).toHaveBeenLastCalledWith('Alberta', expect.anything());
        expect(getScreen()).toContain('> Alberta is unavailable');

        // The restored query is still plain text the user can edit.
        events.type('x');
        await nextRender();
        expect(source).toHaveBeenLastCalledWith('Albertax', expect.anything());

        events.keypress({ name: 'backspace', ctrl: true });
        events.type('Yukon');
        await nextRender();
        events.keypress('enter');
        await expect(answer).resolves.toBe('YT');
      },
    );
  });

  // The screen renderer composes what it paints, so a name typed with a
  // decomposed accent reads the same as the composed choice name it shows.
  // The prompt compares the two in one form, and keeps the text as typed.
  describe('queries canonically equivalent to the active name', () => {
    // The accent of "Café" as one code point, then as the letter it sits on
    // followed by the combining accent some terminals and pastes send.
    const composed = 'Caf\u00E9';
    const decomposed = 'Cafe\u0301';

    it.each([
      { label: 'a composed name typed decomposed', name: composed, typed: decomposed },
      { label: 'a decomposed name typed composed', name: decomposed, typed: composed },
    ])(
      'rejects a choice whose query is $label on the first Enter',
      async ({ name, typed }) => {
        const source = vi.fn(() => [
          { name, value: 'cafe' },
          { name: 'Tea', value: 'tea' },
        ]);
        const { answer, events, getScreen, nextRender } = await render(search, {
          message: 'Select a drink',
          source,
          validate: (value: string) => (value === 'cafe' ? 'The café is closed' : true),
        });

        events.type(typed);
        await nextRender();
        events.keypress('enter');
        await nextRender();

        // The query is the active name in another form, so the choice is
        // rejected in place instead of being searched again: the error shows
        // at once, and readline and `source` keep the query as it was typed.
        expect(getScreen()).toContain('> The café is closed');
        expect(source).toHaveBeenLastCalledWith(typed, expect.anything());

        events.keypress('down');
        events.keypress('enter');
        await expect(answer).resolves.toBe('tea');
      },
    );

    it.each([
      // The cursor moves two characters into the query, then a letter is typed
      // there: it lands in the query only if Tab left the line alone.
      {
        label: 'a composed name typed decomposed',
        name: composed,
        typed: decomposed,
        edited: 'Cafx\u00E9',
      },
      {
        label: 'a decomposed name typed composed',
        name: decomposed,
        typed: composed,
        edited: 'Caxf\u00E9',
      },
    ])('leaves $label alone on tab', async ({ name, typed, edited }) => {
      const abortController = new AbortController();
      const source = vi.fn(() => [{ name, value: 'cafe' }]);
      const { answer, events, getScreen, nextRender } = await render(
        search,
        { message: 'Select a drink', source },
        { signal: abortController.signal },
      );

      events.type(typed);
      await nextRender();
      const queriesBeforeTab = source.mock.calls.length;

      events.keypress('left');
      events.keypress('left');
      events.keypress('tab');

      // There is nothing to complete: the query stays as typed, `source` is
      // not queried again, and the cursor stays where the user left it.
      expect(source.mock.calls.length).toBe(queriesBeforeTab);
      expect(source).toHaveBeenLastCalledWith(typed, expect.anything());

      events.type('x');
      await nextRender();
      expect(getScreen()).toContain(`? Select a drink ${edited}`);

      abortController.abort();
      await expect(answer).rejects.toThrow();
    });
  });
});

describe('search types', () => {
  it('infers exact string union from hardcoded string choices', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      search,
      {
        message: 'test',
        source: () => ['foo', 'bar'] as const,
      },
      { signal: abortController.signal },
    );
    expectTypeOf(answer).resolves.toExtend<'foo' | 'bar'>();
    abortController.abort();
    await expect(answer).rejects.toThrow();
  });

  it('infers number from Choice<number> choices', async () => {
    const abortController = new AbortController();
    const { answer } = await render(
      search,
      {
        message: 'test',
        source: () => [{ value: 1 }, { value: 2 }],
      },
      { signal: abortController.signal },
    );
    expectTypeOf(answer).resolves.toExtend<number>();
    abortController.abort();
    await expect(answer).rejects.toThrow();
  });
});
