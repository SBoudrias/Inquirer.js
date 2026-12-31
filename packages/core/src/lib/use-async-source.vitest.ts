import { describe, expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import {
  createPrompt,
  isEnterKey,
  useAsyncSource,
  useKeypress,
  useState,
} from '../index.ts';

// Every prompt renders its subscription as `<value>|<status>|<error>|<version>`;
// typing changes the term the subscription fetches on. Enter submits the
// settled value; some tests also record each render's handle for identity
// assertions.
type RecordedHandle = { value: unknown; version: number };

function makePrompt<Value>(
  subscribe: (
    term: string | undefined,
    opt: { signal: AbortSignal },
  ) => Value | PromiseLike<Value>,
  handles?: Array<RecordedHandle>,
) {
  return createPrompt<Value | undefined, Record<string, never>>((_c, done) => {
    const [term, setTerm] = useState<string | undefined>(undefined);
    const handle = useAsyncSource((opt) => subscribe(term, opt), [term]);
    handles?.push({ value: handle.value, version: handle.version });

    useKeypress((key, rl) => {
      if (isEnterKey(key)) {
        done(handle.value);
      } else {
        setTerm(rl.line || undefined);
      }
    });

    const shown = handle.value === undefined ? '∅' : JSON.stringify(handle.value);
    return `${shown}|${handle.status}|${String(handle.error)}|${handle.version}`;
  });
}

// Let deferred sync-settle microtasks and promise continuations run.
async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

// Answers whether the value it displays still awaits a fetch, as the
// keypress handler reads it.
function makePendingPrompt(
  subscribe: (term: string | undefined) => string | PromiseLike<string>,
) {
  return createPrompt<boolean, Record<string, never>>((_c, done) => {
    const [term, setTerm] = useState<string | undefined>(undefined);
    const handle = useAsyncSource(() => subscribe(term), [term]);

    useKeypress((key, rl) => {
      if (isEnterKey(key)) {
        done(handle.pending);
      } else {
        setTerm(rl.line || undefined);
      }
    });

    return `${String(handle.value)}|pending:${String(handle.pending)}`;
  });
}

describe('useAsyncSource', () => {
  it('settles a sync source one microtask after mount, then on each keystroke', async () => {
    const { answer, events, getScreen, getFullOutput } = await render(
      makePrompt<string>((term) => `v:${term ?? '∅'}`),
      {},
    );

    // The mount render painted the pending snapshot, and the sync first
    // fetch settled one microtask later — `render` awaited through it.
    // A synchronous in-effect settle would have collapsed both frames.
    expect(getScreen()).toBe('"v:∅"|ready|undefined|1');
    expect(await getFullOutput({ raw: true })).toContain('∅|pending|undefined|0');

    // Later sync fetches settle one microtask after the keystroke's
    // echo render.
    events.type('a');
    expect(getScreen()).toBe('"v:∅"|ready|undefined|1');
    await flush();
    expect(getScreen()).toBe('"v:a"|ready|undefined|2');

    events.keypress('enter');
    await expect(answer).resolves.toBe('v:a');
  });

  it('exposes in-flight state and drops the previous error as soon as a retry starts', async () => {
    const { promise: first } = Promise.withResolvers<string>();
    const pending: Array<PromiseWithResolvers<string>> = [];
    const { answer, events, getScreen } = await render(
      makePrompt<string>((term) => {
        if (term === undefined) return first;
        if (term === 'a') return Promise.reject(new Error('boom'));
        const next = Promise.withResolvers<string>();
        pending.push(next);
        return next.promise;
      }),
      {},
    );

    // Initial fetch pending.
    await flush();
    expect(getScreen()).toBe('∅|pending|undefined|0');

    // The fetch for 'a' rejects: its error lands on the handle (the
    // still-pending mount fetch never settled, so this is settle #1).
    events.type('a');
    await flush();
    expect(getScreen()).toBe('∅|error|Error: boom|1');

    // The retry for 'ab' starts: the error leaves the handle at once
    // while the fetch is in flight.
    events.type('b');
    await flush();
    expect(getScreen()).toBe('∅|pending|undefined|1');

    pending.at(-1)!.resolve('final');
    await flush();
    expect(getScreen()).toBe('"final"|ready|undefined|2');

    events.keypress('enter');
    await expect(answer).resolves.toBe('final');
  });

  it('keeps the previous value displayed while a newer async fetch is pending', async () => {
    const { promise: first, resolve: resolveFirst } = Promise.withResolvers<string>();
    const pending: Array<PromiseWithResolvers<string>> = [];
    const { answer, events, getScreen } = await render(
      makePrompt<string>((term) => {
        if (term === undefined) return first;
        const next = Promise.withResolvers<string>();
        pending.push(next);
        return next.promise;
      }),
      {},
    );

    resolveFirst('first');
    await flush();
    expect(getScreen()).toBe('"first"|ready|undefined|1');

    events.type('x');
    // The new fetch is pending while `first` stays displayed.
    await flush();
    expect(getScreen()).toBe('"first"|pending|undefined|1');

    pending.at(-1)!.resolve('second');
    await flush();
    expect(getScreen()).toBe('"second"|ready|undefined|2');

    events.keypress('enter');
    await expect(answer).resolves.toBe('second');
  });

  it('drops superseded fetches and aborts their signals, allocating controllers lazily', async () => {
    const controller = new AbortController();
    const captured: Array<{ signal: AbortSignal }> = [];
    const eager: AbortSignal[] = [];
    const { answer, events, getScreen } = await render(
      makePrompt<string>((term, opt) => {
        captured.push(opt);
        if (term === 'a') {
          eager.push(opt.signal);
        }
        return `v:${term ?? '∅'}`;
      }),
      {},
      { signal: controller.signal },
    );

    await flush();
    expect(getScreen()).toBe('"v:∅"|ready|undefined|1');

    // The first call never read opt.signal; superseding it still reports
    // its signal aborted (the controller is allocated on first read).
    events.type('a');
    await flush();
    expect(captured[0]!.signal.aborted).toBe(true);
    expect(eager[0]!.aborted).toBe(false);

    // Typing again supersedes the eagerly-read call too.
    events.type('b');
    await flush();
    expect(eager[0]!.aborted).toBe(true);

    controller.abort();
    await expect(answer).rejects.toThrow();
    expect(captured.at(-1)!.signal.aborted).toBe(true);
  });

  it('drops a superseded fetch that settles late, keeping only the latest batch', async () => {
    const slow = Promise.withResolvers<string>();
    const fast = Promise.withResolvers<string>();
    const { answer, events, getScreen } = await render(
      makePrompt<string>((term) => {
        if (term === undefined) return Promise.resolve('initial');
        return term === 'a' ? slow.promise : fast.promise;
      }),
      {},
    );

    await flush();
    expect(getScreen()).toBe('"initial"|ready|undefined|1');

    events.type('a');
    events.type('b');
    fast.resolve('fast');
    await flush();
    // The mount settle and the fast settle advanced the version; the
    // superseded slow fetch never settles, so it adds nothing.
    expect(getScreen()).toBe('"fast"|ready|undefined|2');

    // The late slow batch must be dropped even once it resolves.
    slow.resolve('slow');
    await flush();
    expect(getScreen()).toBe('"fast"|ready|undefined|2');

    events.keypress('enter');
    await expect(answer).resolves.toBe('fast');
  });

  it('treats a rejection without a reason as an error, not a success', async () => {
    const { answer, events, getScreen } = await render(
      makePrompt<string>((term) => {
        if (term === undefined) return 'initial';
        // oxlint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        return Promise.reject();
      }),
      {},
    );

    await flush();
    expect(getScreen()).toBe('"initial"|ready|undefined|1');

    // `Promise.reject()` carries `undefined`: the settle must still be
    // an error, with no value and no silent success.
    events.type('a');
    await flush();
    expect(getScreen()).toBe('∅|error|undefined|2');

    events.keypress('enter');
    await expect(answer).resolves.toBe(undefined);
  });

  it('defers a sync throw on mount by one microtask, like a sync value', async () => {
    const { answer, events, getScreen, getFullOutput } = await render(
      makePrompt<string>(() => {
        throw new Error('sync throw on mount');
      }),
      {},
    );

    // The mount render painted the pending frame; the thrown sync fetch
    // settled one microtask later as an error.
    expect(getScreen()).toBe('∅|error|Error: sync throw on mount|1');
    expect(await getFullOutput({ raw: true })).toContain('∅|pending|undefined|0');

    events.keypress('enter');
    await expect(answer).resolves.toBe(undefined);
  });

  it('advances version per settle even when the source returns the same reference', async () => {
    const constant = ['x', 'y'];
    const handles: Array<RecordedHandle> = [];
    const { answer, events, getScreen } = await render(
      makePrompt<ReadonlyArray<string>>(() => constant, handles),
      {},
    );

    await flush();
    expect(getScreen()).toBe('["x","y"]|ready|undefined|1');

    events.type('k');
    await flush();
    expect(getScreen()).toBe('["x","y"]|ready|undefined|2');

    // Every settled render kept the same value reference, and the
    // latest settle advanced the version (the echo render in between
    // re-observed the previous one).
    const settled = handles.filter((h) => h.version > 0);
    expect(settled.length).toBeGreaterThanOrEqual(2);
    expect(new Set(settled.map((h) => h.value)).size).toBe(1);
    expect(settled.at(-1)!.version).toBe(2);

    events.keypress('enter');
    await expect(answer).resolves.toBe(constant);
  });

  it('reports the value as pending until the fetch for the current deps settles', async () => {
    const { answer, events, getScreen } = await render(
      makePendingPrompt((term) => `v:${term ?? '∅'}`),
      {},
    );

    await flush();
    expect(getScreen()).toBe('v:∅|pending:false');

    // The typed term starts a fetch whose settle is one microtask away. The
    // render it triggers runs before the next key in the same input chunk,
    // so that key sees `pending` while the value still answers the previous
    // term.
    events.type('a\r');
    await expect(answer).resolves.toBe(true);
  });

  it('reports the value as settled once the batch of the current deps landed', async () => {
    const { answer, events, getScreen } = await render(
      makePendingPrompt((term) => `v:${term ?? '∅'}`),
      {},
    );

    await flush();
    events.type('a');
    await flush();
    expect(getScreen()).toBe('v:a|pending:false');

    events.keypress('enter');
    await expect(answer).resolves.toBe(false);
  });

  it('reports the value as pending while an async fetch is in flight', async () => {
    const pending = Promise.withResolvers<string>();
    const { answer, events } = await render(
      makePendingPrompt((term) => (term === undefined ? 'initial' : pending.promise)),
      {},
    );

    await flush();
    events.type('a');
    await flush();
    // The previous batch stays displayed while the new fetch is in flight.
    events.keypress('enter');
    await expect(answer).resolves.toBe(true);
  });
});
