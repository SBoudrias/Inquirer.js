import * as readline from 'node:readline';
import type { InquirerReadline } from '@inquirer/type';
import type { KeypressEvent } from './key.ts';
import { formatKey, matchKeypress } from './key.ts';
import { ValidationError } from './errors.ts';
import ScreenManager from './screen-manager.ts';
import { listenTo } from './utils.ts';

/** The key readline's input decoder emits. */
type ReadlineKey = KeypressEvent & { sequence?: string };
type KeypressListener = (input: string | undefined, key: ReadlineKey) => void;

/** The key a `useKeypress` handler receives. */
export type CancelableKeypressEvent = KeypressEvent & {
  /**
   * Keep the key away from readline: its line, cursor, history and kill ring
   * stay as they were. Call it before the handler uses `rl` or awaits.
   * Ctrl+C and Ctrl+Z always reach readline.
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

// Core sorts the keys in three kinds:
// - the interrupt and suspend keys, ctrl+c (SIGINT) and ctrl+z (SIGTSTP),
//   always reach readline, even while the prompt is busy;
// - the keys that end the input (see `endsInput`) reach readline on an empty
//   line, even while the prompt is busy or has no editable line;
// - every other key reaches readline when the prompt has an editable line,
//   is not busy and no handler prevents it.
function alwaysReachesReadline(key: ReadlineKey): boolean {
  return matchKeypress(key, 'ctrl+c') || matchKeypress(key, 'ctrl+z');
}

// A key ends the input when readline gets Ctrl+D for it on an empty line:
// readline then closes, and the prompt exits. On a line with text, Ctrl+D
// deletes the character under the cursor instead.
function endsInput(key: ReadlineKey): boolean {
  return matchKeypress(key, 'ctrl+d');
}

/**
 * The prompt's terminal: its readline, with core handling its keys, and the
 * screen it paints. Readline edits its line from a `keypress` listener it adds
 * to the input when it is created; once it takes the keys, the terminal detaches that
 * listener and runs, per key: the prompt's `useKeypress` handlers, then
 * readline's listener (unless a handler prevented the key).
 *
 * Readline's edit is applied lazily, so a handler can cancel the key before it
 * lands: the first time a handler uses the `rl` it was passed (a Proxy), or
 * when its synchronous part returns. A handler that reads the line after
 * deciding sees it edited, as when readline ran first.
 */
export class PromptTerminal {
  readonly rl: InquirerReadline;
  readonly #screen: ScreenManager;
  readonly #readlineListeners: ReadonlyArray<KeypressListener>;
  readonly #handlers = new Set<(keypress: Keypress) => void>();
  readonly #busyRules = new Set<() => boolean>();
  readonly #editableLine: boolean;

  /**
   * Create the readline and the screen it draws on, keeping the `keypress`
   * listeners readline adds to `input`. With `editableLine: false`, the
   * prompt shows no line for readline to edit: readline gets only Ctrl+C,
   * Ctrl+Z and the keys that end the input.
   */
  constructor({
    input,
    output,
    editableLine = true,
  }: {
    input: NodeJS.ReadableStream;
    // The prompt's MuteStream, typed by its shape so the published types
    // don't depend on mute-stream's.
    output: NodeJS.WritableStream & { mute: () => void };
    editableLine?: boolean;
  }) {
    this.#editableLine = editableLine;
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

  /** The stream readline reads keys from. */
  get input(): InquirerReadline['input'] {
    return this.rl.input;
  }

  /** The stream the prompt is painted on. */
  get output(): InquirerReadline['output'] {
    return this.rl.output;
  }

  /** The output's width in columns, or 80 when it reports none. */
  get width(): number {
    return this.#screen.width;
  }

  /**
   * Paint a frame: what a prompt's view returns, the prompt line alone or
   * with the content under it.
   */
  render(view: string | [content: string, bottomContent: string | undefined]): void {
    const [content, bottomContent] = typeof view === 'string' ? [view] : view;
    this.#screen.render(content, bottomContent);
  }

  /** Listen to readline's `SIGINT` or `close`; the disposer removes it. */
  on(event: 'SIGINT' | 'close', listener: () => void): () => void {
    return listenTo(this.rl, event, listener);
  }

  /**
   * Take the keys over from readline, and keep the screen in step with them,
   * until `close()`. `batch` merges the state updates of a key's handlers into
   * one render; `onError` gets an error a paint throws.
   */
  takeKeys({
    batch,
    onError,
  }: {
    batch: (fn: () => void) => void;
    onError: (error: unknown) => void;
  }): void {
    this.#batch = batch;
    const { input } = this.rl;
    for (const listener of this.#readlineListeners) {
      input.removeListener('keypress', listener);
    }
    const stopKeys = [
      listenTo(input, 'keypress', this.#dispatch),
      // Re-renders only happen when state changes, but readline's cursor can
      // still move on keys like Left/Right and needs a manual update because
      // output is muted. Added after the dispatch, so it runs after the key's
      // render and readline's edit; keys that arrive in a `data` event get it
      // again from `release()`.
      listenTo(input, 'keypress', () => this.#screen.checkCursorPos()),
    ];
    const detachKeys = () => {
      this.#detached = true;
      for (const stop of stopKeys) stop();
    };
    // Readline stops reading keys once closed (piped input that ended), and
    // so do the dispatch and the cursor check.
    stopKeys.push(listenTo(this.rl, 'close', detachKeys));
    // Readline emits every keypress of a paste within one `data` event. `hold`
    // must run before readline's own `data` listener, and `release` after it.
    const stopHold = listenTo(input, 'data', this.#screen.hold, { prepend: true });
    const stopRelease = listenTo(input, 'data', () => {
      try {
        this.#screen.release();
      } catch (error: unknown) {
        onError(error);
      }
    });
    this.#releaseKeys = () => {
      detachKeys();
      stopHold();
      stopRelease();
    };
  }

  /** Add a key handler; the disposer removes it. */
  onKeypress(handler: (keypress: Keypress) => void): () => void {
    this.#handlers.add(handler);
    return () => this.#handlers.delete(handler);
  }

  /**
   * Add a rule saying whether the prompt is busy; the disposer removes it.
   * While any rule says so, no handler runs and readline gets only the
   * interrupt keys, and the keys that end the input on an empty line.
   */
  busyWhile(rule: () => boolean): () => void {
    this.#busyRules.add(rule);
    return () => this.#busyRules.delete(rule);
  }

  /**
   * Give the input back (no more key or paste listeners), leave the prompt's
   * last frame on screen (or erase it), and close readline.
   */
  close({ clearContent }: { clearContent: boolean }): void {
    this.#releaseKeys();
    this.#screen.done({ clearContent });
    this.rl.close();
  }

  #isBusy(): boolean {
    for (const rule of this.#busyRules) {
      if (rule()) return true;
    }
    return false;
  }

  #endsInputHere(key: ReadlineKey): boolean {
    return this.rl.line === '' && endsInput(key);
  }

  // Readline's own handling of the key: its edit, or the signal it raises.
  #toReadline(input: string | undefined, key: ReadlineKey): void {
    // A handler can still use `rl` after an await, once readline closed.
    if (this.#detached) return;
    for (const listener of this.#readlineListeners) {
      listener(input, key);
    }
  }

  #batch: (fn: () => void) => void = (fn) => fn();
  #releaseKeys: () => void = () => {};
  #detached = false;

  readonly #dispatch = (input: string | undefined, key: ReadlineKey): void => {
    if (this.#isBusy()) {
      // A busy prompt responds to no key: the line stays as it is, and only
      // a way out reaches readline.
      if (alwaysReachesReadline(key) || this.#endsInputHere(key)) {
        this.#toReadline(input, key);
      }
      return;
    }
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
    const uncancelable = alwaysReachesReadline(key);
    // A prompt without an editable line keeps every key from readline but the
    // interrupts and the ones that end the input: its handlers' own
    // preventDefault() is then a no-op.
    let state: 'pending' | 'applied' | 'prevented' =
      this.#editableLine || uncancelable || endsInput(key) ? 'pending' : 'prevented';
    const applyEdit = () => {
      if (state !== 'pending') return;
      state = 'applied';
      this.#toReadline(input, key);
    };

    if (uncancelable) applyEdit();

    const preventDefault = () => {
      if (uncancelable || state === 'prevented') return;
      if (state === 'applied') {
        throw new ValidationError(
          `[@inquirer/core] preventDefault() was called after readline applied the key "${formatKey(key)}": call it before the handler uses rl or awaits.`,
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
