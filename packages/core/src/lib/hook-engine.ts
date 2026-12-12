/* eslint @typescript-eslint/no-explicit-any: ["off"] */

import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import type { InquirerReadline } from '@inquirer/type';
import { HookError, ValidationError } from './errors.ts';

// Capture the real queueMicrotask at module load time so it keeps working
// when test frameworks mock timers (vi.useFakeTimers()) — a deferred paint
// must never be held hostage by a mocked clock.
const nativeQueueMicrotask = globalThis.queueMicrotask;

const UNINITIALIZED = Symbol('uninitialized');
const noop = () => {};

export type Pointer<Value> = {
  readonly initialized: boolean;
  get(): Value;
  set(value: Value): Value;
};

class HookPointer<Value = unknown> implements Pointer<Value> {
  private value: Value | typeof UNINITIALIZED = UNINITIALIZED;

  get initialized(): boolean {
    return this.value !== UNINITIALIZED;
  }

  get(): Value {
    if (this.value === UNINITIALIZED) {
      throw new HookError('[Inquirer] Hook pointer accessed before initialization');
    }
    return this.value;
  }

  set(value: Value): Value {
    this.value = value;
    return value;
  }
}

type HookStore = {
  rl: InquirerReadline | undefined;
  hooks: Array<HookPointer>;
  hooksCleanup: Map<Pointer<unknown>, void | (() => void)>;
  hooksEffect: Array<() => void>;
  index: number;
  handleChange: () => void;
  // A paint deferred because it couldn't run inside the flush that wanted it
  // (see `withUpdates`). `null` when none is pending. Cleared when the prompt
  // settles (see `clearStoreEffects`) so a settled prompt never renders
  // again.
  deferredPaint: (() => void) | null;
  settled: boolean;
};

const hookStorage = new AsyncLocalStorage<HookStore>();

function createStore(rl: InquirerReadline): HookStore {
  return {
    rl,
    hooks: [],
    hooksCleanup: new Map(),
    hooksEffect: [],
    index: 0,
    handleChange: noop,
    deferredPaint: null,
    settled: false,
  };
}

function clearStoreEffects(store: HookStore): void {
  runAllCleanups(store.hooksCleanup.values(), () => {
    store.hooksEffect.length = 0;
    store.hooksCleanup.clear();
    // The prompt is settling: any deferred paint scheduled by `withUpdates`
    // must not run anymore, or the settled prompt would render once more
    // after its screen was torn down.
    store.deferredPaint = null;
  });
}

// Create an isolated hook store for a prompt and return store-bound lifecycle
// handles. Because the caller never enters the store's AsyncLocalStorage
// context to obtain these handles, external listeners (notably signal-exit's
// libuv Signal handles) register in the caller's async context and never
// retain the prompt's HookStore.
export function withHooks(rl: InquirerReadline): {
  runCycle: (render: () => void) => void;
  clearEffects: () => void;
  disposeEffects: () => void;
} {
  const store = createStore(rl);

  return {
    runCycle(render: () => void) {
      if (!store.rl) return;
      store.handleChange = () => {
        store.index = 0;
        render();
      };

      hookStorage.run(store, store.handleChange);
    },
    clearEffects() {
      clearStoreEffects(store);
    },
    // Tear down the store permanently after the prompt settles so late async
    // callbacks cannot re-render a closed prompt or spawn new effect timers,
    // and any surviving AsyncResource referencing this store retains no prompt
    // state.
    disposeEffects() {
      if (store.settled) return;
      store.settled = true;
      store.rl = undefined;
      store.hooks.length = 0;
      store.handleChange = noop;
      clearStoreEffects(store);
    },
  };
}

// Safe getStore utility that'll return the store or throw if undefined.
function getStore(): HookStore {
  const store = hookStorage.getStore();
  if (!store) {
    throw new HookError(
      '[Inquirer] Hook functions can only be called from within a prompt',
    );
  }
  return store;
}

export function getPointer<Value>(): Pointer<Value> {
  const store = getStore();
  const index = store.index++;
  let pointer = store.hooks[index];
  if (pointer === undefined) {
    pointer = new HookPointer();
    store.hooks[index] = pointer;
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return pointer as Pointer<Value>;
}

export function depsEqual(
  prev: ReadonlyArray<unknown>,
  next: ReadonlyArray<unknown>,
): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return false;
  }
  return true;
}

export function readline(): InquirerReadline {
  const { rl } = getStore();
  if (!rl) {
    throw new HookError('[Inquirer] Cannot access readline after the prompt has settled');
  }
  return rl;
}

// Merge state updates happening within the callback function to avoid multiple renders.
export function withUpdates<R>(fn: () => R): R {
  const store = getStore();
  let shouldUpdate = false as boolean;
  const oldHandleChange = store.handleChange;
  store.handleChange = () => {
    shouldUpdate = true;
  };

  const returnValue = fn();

  if (store.settled) {
    return returnValue;
  }

  if (shouldUpdate) {
    flushUpdate(store, oldHandleChange);
  } else {
    store.handleChange = oldHandleChange;
  }

  return returnValue;
}

function flushUpdate(store: HookStore, paint: () => void): void {
  // Flush the merged render, recording any change made while it flushes
  // into a fresh flag. A `withUpdates` call started by the render
  // itself (the effect runner a re-render triggers) captures the current
  // recorder as its own `oldHandleChange`, so its flush records into
  // `flushedUpdate` instead of rendering inside ours — nested renders
  // never re-enter this flush.
  let flushedUpdate = false as boolean;
  store.handleChange = () => {
    flushedUpdate = true;
  };
  paint();

  if (store.settled) {
    return;
  }
  store.handleChange = paint;

  if (flushedUpdate) {
    // State changed while the render was flushing: effects triggered by
    // the render set state (e.g. a search prompt flipping to `loading`
    // when its term changes), and those updates were recorded after the
    // single flush above already ran — nothing painted them. The
    // canonical symptom is a spinner-less "idle" screen while an async
    // fetch started by the last keystroke is still pending.
    //
    // The paint cannot run here either. Restoring `handleChange` early
    // and letting the nested flush render synchronously paints
    // effect-set state before the current synchronous batch of input
    // events is done: a same-tick keypress then reads it (e.g. the
    // `loading` status right after Tab autocompletes) and behaves as if
    // the batch had been interleaved — search's tab autocomplete stops
    // submitting. Defer one paint to a microtask instead: it runs after
    // the current synchronous batch of updates (same-tick keypresses
    // keep reading their pre-paint state) but before any next input
    // event, timer or I/O. A newer render supersedes the pending paint,
    // and settlement cancels it (see `clearStoreEffects`).
    scheduleDeferredPaint(store, paint);
  }
}

// Schedule the single pending deferred paint of a store. Only one is ever
// needed: the paint renders the current state, so a newer request never has
// to queue a second one — keeping the slot filled is enough.
function scheduleDeferredPaint(store: HookStore, paint: () => void): void {
  if (store.deferredPaint !== null) return;
  store.deferredPaint = AsyncResource.bind(paint);
  nativeQueueMicrotask(() => {
    const pending = store.deferredPaint;
    if (pending === null) return;
    store.deferredPaint = null;
    pending();
  });
}

export function handleChange(): void {
  getStore().handleChange();
}

/**
 * Run every cleanup callback in `cleanups` even if one throws, run `after`
 * unconditionally once the loop completes, and rethrow the first error seen.
 */
export function runAllCleanups(
  cleanups: Iterable<void | (() => void)>,
  after?: () => void,
): void {
  let firstError: unknown;
  let hasError = false;
  for (const cleanFn of cleanups) {
    if (!cleanFn) continue;
    try {
      cleanFn();
    } catch (error: unknown) {
      if (!hasError) {
        firstError = error;
        hasError = true;
      }
    }
  }

  after?.();

  if (hasError) {
    throw firstError;
  }
}

export const effectScheduler = {
  queue(
    pointer: Pointer<unknown>,
    cb: (readline: InquirerReadline) => void | (() => void),
  ): void {
    const store = getStore();
    if (!store.rl) return;

    store.hooksEffect.push(() => {
      if (!store.rl) return;
      store.hooksCleanup.get(pointer)?.();

      const cleanFn = cb(store.rl);
      if (cleanFn != null && typeof cleanFn !== 'function') {
        throw new ValidationError(
          'useEffect return value must be a cleanup function or nothing.',
        );
      }
      store.hooksCleanup.set(pointer, cleanFn);
    });
  },
  run(): void {
    const store = getStore();
    if (store.hooksEffect.length === 0) return;

    withUpdates(() => {
      for (const effect of store.hooksEffect) {
        effect();
      }
      // Warning: Clean the hooks before exiting the `withUpdates` block.
      // Failure to do so means an update would hit the same effects again.
      store.hooksEffect.length = 0;
    });
  },
};
