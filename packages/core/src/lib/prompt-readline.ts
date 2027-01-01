import * as readline from 'node:readline';
import type { InquirerReadline } from '@inquirer/type';
import type { KeypressEvent } from './key.ts';
import { formatKey } from './key.ts';
import { ValidationError } from './errors.ts';
import ScreenManager from './screen-manager.ts';

/** The key readline's input decoder emits. */
type ReadlineKey = KeypressEvent & { sequence?: string };
type KeypressListener = (input: string | undefined, key: ReadlineKey) => void;

/** The key a `useKeypress` handler receives. */
export type CancelableKeypressEvent = KeypressEvent & {
  /**
   * Keep the key away from readline: its line, cursor, history and kill ring
   * stay as they were. Call it before the handler uses `rl` or awaits.
   * Ctrl+C, Ctrl+Z and Ctrl+D on an empty line always reach readline, and a
   * prevented Ctrl+D still ends the input.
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

function isCtrl(key: ReadlineKey, name: string): boolean {
  return key.ctrl && !key.shift && key.name === name;
}

// Keys that end or suspend the prompt always reach readline: ctrl+c (SIGINT),
// ctrl+z (SIGTSTP) and ctrl+d on an empty line (EOF).
function alwaysReachesReadline(key: ReadlineKey, line: string): boolean {
  return isCtrl(key, 'c') || isCtrl(key, 'z') || (isCtrl(key, 'd') && line === '');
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
  readonly #screen: ScreenManager;
  readonly #readlineListeners: ReadonlyArray<KeypressListener>;
  readonly #handlers = new Set<(keypress: Keypress) => void>();

  /**
   * Create the readline and the screen it draws on, keeping the `keypress`
   * listeners readline adds to `input`.
   */
  constructor({
    input,
    output,
  }: {
    input: NodeJS.ReadableStream;
    // The prompt's MuteStream, typed by its shape so the published types
    // don't depend on mute-stream's.
    output: NodeJS.WritableStream & { mute: () => void };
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

    // Mute the output after readline has initialized so readline can perform
    // any terminal setup writes (e.g. Windows Console API initialization)
    // before suppressing output. ScreenManager will unmute/mute around each
    // render call as needed.
    output.mute();
    this.#screen = new ScreenManager(this.rl);
  }

  /** Paint a frame: the prompt line, and the content under it. */
  render(content: string, bottomContent?: string): void {
    this.#screen.render(content, bottomContent);
  }

  /** Listen to readline's `SIGINT` or `close`; the disposer removes it. */
  on(event: 'SIGINT' | 'close', listener: () => void): () => void {
    this.rl.on(event, listener);
    return () => this.rl.removeListener(event, listener);
  }

  /**
   * Take the keys over from readline, and keep the screen in step with them;
   * the disposer stops both. `batch` merges the state updates of a key's
   * handlers into one render; `onError` gets an error a paint throws.
   */
  attach({
    batch,
    onError,
  }: {
    batch: (fn: () => void) => void;
    onError: (error: unknown) => void;
  }): () => void {
    this.#batch = batch;
    this.#onError = onError;
    const { input } = this.rl;
    for (const listener of this.#readlineListeners) {
      input.removeListener('keypress', listener);
    }
    input.on('keypress', this.#dispatch);
    // Re-renders only happen when state changes, but readline's cursor can
    // still move on keys like Left/Right and needs a manual update because
    // output is muted. Added after the dispatch, so it runs after the key's
    // render and readline's edit; keys that arrive in a `data` event get it
    // again from `release()`.
    input.on('keypress', this.#checkCursor);
    // Readline emits every keypress of a paste within one `data` event. `hold`
    // must run before readline's own `data` listener, and `release` after it.
    input.prependListener('data', this.#screen.hold);
    input.on('data', this.#release);
    // Readline stops reading keys once closed (piped input that ended), and
    // so do the dispatch and the cursor check.
    this.rl.on('close', this.#detachKeys);
    return () => {
      this.#detachKeys();
      input.removeListener('data', this.#screen.hold);
      input.removeListener('data', this.#release);
    };
  }

  /** Add a key handler; the disposer removes it. */
  onKeypress(handler: (keypress: Keypress) => void): () => void {
    this.#handlers.add(handler);
    return () => this.#handlers.delete(handler);
  }

  /** Leave the prompt's last frame on screen (or erase it), and close readline. */
  close({ clearContent }: { clearContent: boolean }): void {
    this.#screen.done({ clearContent });
    this.rl.close();
  }

  #batch: (fn: () => void) => void = (fn) => fn();
  #onError: (error: unknown) => void = () => {};
  #detached = false;

  readonly #checkCursor = (): void => {
    this.#screen.checkCursorPos();
  };

  readonly #release = (): void => {
    try {
      this.#screen.release();
    } catch (error: unknown) {
      this.#onError(error);
    }
  };

  readonly #detachKeys = (): void => {
    this.#detached = true;
    this.rl.input.removeListener('keypress', this.#dispatch);
    this.rl.input.removeListener('keypress', this.#checkCursor);
    this.rl.removeListener('close', this.#detachKeys);
  };

  readonly #dispatch = (input: string | undefined, key: ReadlineKey): void => {
    const { keypress, applyEdit, isPrevented } = this.#keypress(input, key);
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
    // A prevented ctrl+d keeps its delete off the line, and still ends the
    // input, as readline does on an empty line: a prompt that keeps its
    // answer on the line while validating can still be left with EOF.
    if (isPrevented() && isCtrl(key, 'd') && !this.#detached) this.rl.close();
  };

  #keypress(
    input: string | undefined,
    key: ReadlineKey,
  ): { keypress: Keypress; applyEdit: () => void; isPrevented: () => boolean } {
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

    return {
      keypress: { event: { ...key, preventDefault }, rl },
      applyEdit,
      isPrevented: () => state === 'prevented',
    };
  }
}
