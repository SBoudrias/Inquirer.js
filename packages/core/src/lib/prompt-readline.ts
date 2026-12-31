import * as readline from 'node:readline';
import type { InquirerReadline } from '@inquirer/type';
import type { KeypressEvent } from './key.ts';
import { formatKey } from './key.ts';
import { ValidationError } from './errors.ts';

/** The key readline's input decoder emits. */
type ReadlineKey = KeypressEvent & { sequence?: string };
type KeypressListener = (input: string | undefined, key: ReadlineKey) => void;

/** The key a `useKeypress` handler receives. */
export type CancelableKeypressEvent = KeypressEvent & {
  /**
   * Keep the key away from readline: its line, cursor, history and kill ring
   * stay as they were. Call it before the handler uses `rl` or awaits.
   */
  preventDefault: () => void;
};

/** One key, as every `useKeypress` handler of the prompt gets it. */
export type Keypress = {
  event: CancelableKeypressEvent;
  /** The prompt's readline, applying the key's edit before it is used. */
  rl: InquirerReadline;
};

// The members a handler can use before it decides: they never read or write
// the line, so they leave the key's edit pending.
const lineFree: ReadonlySet<PropertyKey> = new Set(['input', 'output']);

// Keys that end or suspend the prompt always reach readline: ctrl+c (SIGINT),
// ctrl+z (SIGTSTP) and ctrl+d on an empty line (EOF).
function alwaysReachesReadline(key: ReadlineKey, line: string): boolean {
  if (!key.ctrl || key.shift) return false;
  return key.name === 'c' || key.name === 'z' || (key.name === 'd' && line === '');
}

// The key as a shortcut spells it (`ctrl+t`), or its characters when readline
// gave it no name (`!`).
function printKey(key: ReadlineKey): string {
  return key.name ? formatKey(key) : (key.sequence ?? '');
}

/**
 * The prompt's readline, with core handling its keys. Readline edits its line
 * from a `keypress` listener it adds to the input when it is created; once
 * attached, the prompt readline detaches that listener and runs, per key: the
 * prompt's `useKeypress` handlers, then readline's listener (unless a handler
 * prevented the key).
 *
 * Readline's edit is applied lazily, so a handler can cancel the key before it
 * lands: the first time a handler uses the `rl` it was passed (a Proxy), or
 * when its synchronous part returns. A handler that reads the line after
 * deciding sees it edited, as when readline ran first.
 */
export class PromptReadline {
  readonly rl: InquirerReadline;
  readonly #readlineListeners: ReadonlyArray<KeypressListener>;
  readonly #handlers = new Set<(keypress: Keypress) => void>();

  /** Create the readline, keeping the `keypress` listeners it adds to `input`. */
  constructor({
    input,
    output,
  }: {
    input: NodeJS.ReadableStream;
    output: NodeJS.WritableStream;
  }) {
    const readlineListeners: KeypressListener[] = [];
    const capture = (event: string | symbol, listener: KeypressListener) => {
      if (event === 'keypress') readlineListeners.push(listener);
    };
    input.on('newListener', capture);
    try {
      /* oxlint-disable typescript/no-unsafe-type-assertion */
      this.rl = readline.createInterface({
        terminal: true,
        input,
        output,
      }) as unknown as InquirerReadline;
      /* oxlint-enable typescript/no-unsafe-type-assertion */
    } finally {
      input.removeListener('newListener', capture);
    }
    this.#readlineListeners = readlineListeners;
  }

  /**
   * Take the keys over from readline; the disposer stops the dispatch.
   * `batch` merges the state updates of a key's handlers into one render.
   */
  attach(batch: (fn: () => void) => void): () => void {
    this.#batch = batch;
    for (const listener of this.#readlineListeners) {
      this.rl.input.removeListener('keypress', listener);
    }
    this.rl.input.on('keypress', this.#dispatch);
    // Readline stops reading keys once closed (piped input that ended), and
    // so does the dispatch.
    this.rl.on('close', this.#detach);
    return this.#detach;
  }

  /** Add a key handler; the disposer removes it. */
  onKeypress(handler: (keypress: Keypress) => void): () => void {
    this.#handlers.add(handler);
    return () => this.#handlers.delete(handler);
  }

  #batch: (fn: () => void) => void = (fn) => fn();
  #detached = false;

  readonly #detach = (): void => {
    this.#detached = true;
    this.rl.input.removeListener('keypress', this.#dispatch);
    this.rl.removeListener('close', this.#detach);
  };

  readonly #dispatch = (input: string | undefined, key: ReadlineKey): void => {
    const { keypress, applyEdit } = this.#keypress(input, key);
    this.#batch(() => {
      // A handler that settles the prompt removes the rest while they are
      // iterated: a Set skips the removed ones.
      for (const handler of this.#handlers) {
        handler(keypress);
      }
      // Every handler's synchronous part is over: readline gets the key now,
      // before the batched render reads the line.
      applyEdit();
    });
  };

  #keypress(
    input: string | undefined,
    key: ReadlineKey,
  ): { keypress: Keypress; applyEdit: () => void } {
    let state: 'pending' | 'applied' | 'prevented' = 'pending';
    const applyEdit = () => {
      // A handler can still use `rl` after an await, once readline closed.
      if (state !== 'pending' || this.#detached) return;
      state = 'applied';
      for (const listener of this.#readlineListeners) {
        listener(input, key);
      }
    };

    const uncancelable = alwaysReachesReadline(key, this.rl.line);
    if (uncancelable) applyEdit();

    const preventDefault = () => {
      if (uncancelable || state === 'prevented') return;
      if (state === 'applied') {
        throw new ValidationError(
          `[@inquirer/core] preventDefault() was called after readline applied the key "${printKey(key)}": call it before the handler uses rl or awaits.`,
        );
      }
      state = 'prevented';
    };

    const rl = new Proxy(this.rl, {
      get(target, property) {
        if (!lineFree.has(property)) applyEdit();
        const value: unknown = Reflect.get(target, property, target);
        if (typeof value !== 'function') return value;
        // Readline's methods run on the instance, not on the Proxy.
        const method: unknown = value.bind(target);
        return method;
      },
      set(target, property, value) {
        applyEdit();
        return Reflect.set(target, property, value, target);
      },
    });

    return { keypress: { event: { ...key, preventDefault }, rl }, applyEdit };
  }
}
