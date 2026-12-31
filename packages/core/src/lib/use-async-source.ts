import { useEffect } from './use-effect.ts';
import { useMemo } from './use-memo.ts';
import { useRef } from './use-ref.ts';
import { useState } from './use-state.ts';

/**
 * A value source invoked by `useAsyncSource` once on mount and again
 * whenever `deps` change. Sources that read `opt.signal` get an
 * `AbortSignal` that aborts once the fetch is superseded by a newer one
 * or the prompt settles; the signal is allocated lazily, so sources
 * that never read it pay no allocation.
 */
type AsyncSource<Value> = (opt: { signal: AbortSignal }) => Value | PromiseLike<Value>;

/**
 * Snapshot of a `useAsyncSource` subscription.
 *
 * - `status`: `'pending'` while a fetch is in flight, `'ready'` once it
 *   settled with a value, `'error'` once it settled by throwing or
 *   rejecting (even with `undefined`).
 * - `value`: the latest settled value, or `undefined` until the first
 *   fetch settles (an error settle also resets it).
 * - `error`: the error thrown or rejected by the latest fetch, if any.
 * - `version`: increments by one on every settle. Equal values from
 *   distinct fetches still advance it, so consumers can react to each
 *   fetched batch even when values repeat.
 * - `pending`: whether `value` answers older `deps` than this render's,
 *   because the fetch for the current ones has not settled yet. It is
 *   `true` from the render that changed `deps`, including the one
 *   microtask a synchronous source takes, while `status` stays `'ready'`
 *   for those so a sync source never flashes a `'pending'` frame.
 */
type AsyncSourceHandle<Value> = {
  status: 'pending' | 'ready' | 'error';
  value: Value | undefined;
  error: unknown;
  version: number;
  pending: boolean;
};

type SettledState<Value> = Omit<AsyncSourceHandle<Value>, 'pending'> & {
  request: object;
};

// Captured before any timer mocking: sync settles are always deferred
// by one microtask, even under fake timers.
const nativeQueueMicrotask = globalThis.queueMicrotask;

function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

/**
 * Subscribe to a synchronous or asynchronous value source (an API, a
 * file watcher, a computed list) from a prompt.
 *
 * The latest settled `value` stays displayed while newer fetches are
 * pending; superseded fetches are dropped and their signals aborted.
 */
export function useAsyncSource<Value>(
  source: AsyncSource<Value>,
  deps: ReadonlyArray<unknown>,
): AsyncSourceHandle<Value> {
  // A fresh token per deps change, made during render: the settled state
  // carries the token it answers, so `pending` is known at render time.
  const request = useMemo(() => ({}), deps);
  const [handle, setHandle] = useState<SettledState<Value>>({
    status: 'pending',
    value: undefined,
    error: undefined,
    version: 0,
    request: {},
  });

  const versionRef = useRef(handle);
  versionRef.current = handle;

  useEffect(() => {
    // The settle version of this fetch: whatever has settled by the
    // time it commits supersedes it.
    const version = versionRef.current.version;

    let controller: AbortController | undefined;
    let aborted = false;
    const opt = {
      get signal() {
        if (controller === undefined) {
          controller = new AbortController();
          if (aborted) controller.abort();
        }
        return controller.signal;
      },
    };

    const commit = (
      next: Value | undefined,
      status: 'ready' | 'error',
      error: unknown,
    ) => {
      if (aborted) return;
      if (versionRef.current.version !== version) return;
      setHandle({
        status,
        value: next,
        error,
        version: version + 1,
        request,
      });
    };

    // Sync settles are always deferred by one microtask: the effect runs
    // after the paint, so a sync value would otherwise land inside the
    // effect's render batch; callers awaiting the settled render (e.g.
    // `screen.next()`) observe it asynchronously instead, and a fetch
    // superseded within the same tick never commits.
    const settle = (fn: () => void) => {
      nativeQueueMicrotask(fn);
    };

    try {
      const raw = source(opt);
      if (isThenable<Value>(raw)) {
        if (versionRef.current.status !== 'pending') {
          setHandle((prev) => ({ ...prev, status: 'pending', error: undefined }));
        }
        void raw.then(
          (results: Value) => {
            commit(results, 'ready', undefined);
          },
          (error: unknown) => {
            commit(undefined, 'error', error);
          },
        );
      } else {
        settle(() => {
          commit(raw, 'ready', undefined);
        });
      }
    } catch (error: unknown) {
      settle(() => {
        commit(undefined, 'error', error);
      });
    }

    return () => {
      aborted = true;
      controller?.abort();
    };
  }, deps);

  const { request: settledRequest, ...snapshot } = handle;
  return { ...snapshot, pending: settledRequest !== request };
}
