import * as readline from 'node:readline';
import { AsyncResource } from 'node:async_hooks';
import type { Prompt, InquirerReadline } from '@inquirer/type';
import MuteStream from 'mute-stream';
import { onExit as onSignalExit } from 'signal-exit';
import ScreenManager from './screen-manager.ts';
import {
  withHooks,
  withUpdates,
  effectScheduler,
  runAllCleanups,
} from './hook-engine.ts';
import { AbortPromptError, ExitPromptError } from './errors.ts';
import { KeyDispatch } from './key-dispatch.ts';
import path from 'node:path';

// Capture the real setImmediate at module load time so it works even when test
// frameworks mock timers with vi.useFakeTimers() or similar.
const nativeSetImmediate = globalThis.setImmediate;
const nativeClearImmediate = globalThis.clearImmediate;

/**
 * Register an event listener and return its disposer, so registrations collapse
 * into a single statement: `cleanups.add(listenTo(rl, 'close', handler))`.
 *
 * `prepend` places the listener ahead of the ones already registered on that
 * event: an emitter that has its own listener there (readline's `data` one)
 * only lets a listener registered before it run first.
 */
function listenTo(
  target:
    | Pick<InquirerReadline, 'on' | 'removeListener'>
    | Pick<NodeJS.ReadableStream, 'on' | 'prependListener' | 'removeListener'>
    | Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  event: string,
  listener: () => void,
  { prepend = false }: { prepend?: boolean } = {},
): () => void {
  if (!('on' in target)) {
    target.addEventListener(event, listener);
    return () => target.removeEventListener(event, listener);
  }

  if (prepend && 'prependListener' in target) {
    target.prependListener(event, listener);
  } else {
    target.on(event, listener);
  }
  return () => target.removeListener(event, listener);
}

type ViewFunction<Value, Config> = (
  config: Config,
  done: (value: Value) => void,
) => string | [string, string | undefined];

/**
 * Expand the top-level keys of a type for better IDE display, without
 * recursing into nested fields (so generic values stay compatible).
 *
 * The `& NonNullable<unknown>` intersection is what makes TypeScript resolve
 * the mapped type eagerly; `NonNullable<unknown>` is the `{}` it used to be.
 */
type ShallowPrettify<T> = { [K in keyof T]: T[K] } & NonNullable<unknown>;

function getCallSites() {
  // oxlint-disable-next-line typescript/unbound-method
  const savedPrepareStackTrace = Error.prepareStackTrace;
  let result: NodeJS.CallSite[] = [];
  try {
    Error.prepareStackTrace = (_, callSites) => {
      const callSitesWithoutCurrent = callSites.slice(1);
      result = callSitesWithoutCurrent;
      return callSitesWithoutCurrent;
    };
    // oxlint-disable-next-line no-unused-expressions
    new Error('capture the call sites').stack;
  } catch {
    // An error will occur if the Node flag --frozen-intrinsics is used.
    // https://nodejs.org/api/cli.html#--frozen-intrinsics
    return result;
  }
  Error.prepareStackTrace = savedPrepareStackTrace;
  return result;
}

export function createPrompt<Value, Config>(
  view: ViewFunction<Value, Config>,
): Prompt<Value, ShallowPrettify<Config> & Config> {
  let callerFilename = getCallSites()[1]?.getFileName();
  if (callerFilename && !callerFilename.startsWith('file://')) {
    callerFilename = path.resolve(callerFilename);
  }

  const prompt: Prompt<Value, ShallowPrettify<Config> & Config> = (
    config,
    context = {},
  ) => {
    // Default `input` to stdin
    const { input = process.stdin, signal, keepKeypressBuffer } = context;
    const cleanups = new Set<() => void>();

    // Add mute capabilities to the output. The prompt ends its own MuteStream,
    // never the caller's output: `{ end: false }` keeps an output shared with
    // the next prompt open (pipe does not end process.stdout either way).
    const output = new MuteStream();
    output.pipe(context.output ?? process.stdout, { end: false });

    /* oxlint-disable typescript/no-unsafe-type-assertion */
    const createInterface = () =>
      readline.createInterface({
        terminal: true,
        input,
        output,
      }) as unknown as InquirerReadline;
    /* oxlint-enable typescript/no-unsafe-type-assertion */

    // Core hands each key to readline itself, after the prompt's handlers had
    // a chance to prevent it (see `KeyDispatch`).
    const keys = new KeyDispatch(input, createInterface);
    const { rl } = keys;

    // Mute the output after readline has initialized so readline can perform
    // any terminal setup writes (e.g. Windows Console API initialization)
    // before suppressing output. ScreenManager will unmute/mute around each
    // render call as needed.
    output.mute();
    const screen = new ScreenManager(rl);

    const { promise, resolve, reject } = Promise.withResolvers<Value>();

    // Bind hook-engine entry points to this prompt's AsyncLocalStorage store,
    // then exit the store immediately so external listeners (notably
    // signal-exit's libuv Signal handles) register in the caller's async
    // context and never retain this prompt's HookStore.
    const { clearEffects, disposeEffects, runCycle, batchUpdates } = withHooks(
      keys,
      (cycle) => ({
        // Clear hook effects synchronously before the prompt settles: readline
        // emits keypresses synchronously within a single data event, so a
        // microtask-deferred cleanup would let same-tick input keep driving a
        // settled prompt.
        clearEffects: AsyncResource.bind(() => effectScheduler.clearAll()),
        disposeEffects: AsyncResource.bind(() => effectScheduler.dispose()),
        runCycle: AsyncResource.bind(cycle),
        batchUpdates: AsyncResource.bind((fn: () => void) => withUpdates(fn)),
      }),
    );

    // The promise resolvers and effectScheduler cleanups are both idempotent,
    // so repeated settlement attempts are harmless no-ops. If a hook cleanup
    // throws, the cleanup error supersedes the settlement: the answer (or
    // settlement error, e.g. AbortPromptError) is dropped in favor of
    // rejecting with the cleanup error.
    const resolvePrompt = (value: Value) => {
      try {
        clearEffects();
        resolve(value);
      } catch (error: unknown) {
        reject(error);
      }
    };
    const rejectPrompt = (error: unknown) => {
      try {
        disposeEffects();
        reject(error);
      } catch (cleanupError: unknown) {
        reject(cleanupError);
      }
    };

    const promptPromise = promise
      .finally(() => {
        runAllCleanups(cleanups, () => {
          cleanups.clear();
          screen.done({ clearContent: Boolean(context.clearPromptOnDone) });
          rl.close();
          output.end();
          disposeEffects();
        });
      })
      .then(() => promise);

    if (signal) {
      const abort = () => rejectPrompt(new AbortPromptError({ cause: signal.reason }));
      if (signal.aborted) {
        abort();
        return promptPromise;
      }
      cleanups.add(listenTo(signal, 'abort', abort));
    }

    cleanups.add(
      onSignalExit((code, signal) => {
        rejectPrompt(
          new ExitPromptError(`User force closed the prompt with ${code} ${signal}`),
        );
      }),
    );

    // SIGINT must be explicitly handled by the prompt so the ExitPromptError can be handled.
    // Otherwise, the prompt will stop and in some scenarios never resolve.
    // Ref issue #1741
    cleanups.add(
      listenTo(rl, 'SIGINT', () =>
        rejectPrompt(new ExitPromptError(`User force closed the prompt with SIGINT`)),
      ),
    );

    // A TTY closes its readline on Ctrl+D (EOF on an empty line) while the
    // prompt is pending: reject now, like SIGINT, so the caller can handle
    // it while the process is still alive — including while a submitted
    // answer is validating, which cancels that answer. Piped stdin closes
    // as soon as the pipe drains, possibly mid-validation too, so there
    // only clear the effect timers and let the prompt settle on its own.
    // Settlement removes this listener before it closes readline.
    const isTTY = 'isTTY' in input && input.isTTY;
    const onReadlineClose = isTTY
      ? () => rejectPrompt(new ExitPromptError('User force closed the prompt with EOF'))
      : clearEffects;
    cleanups.add(listenTo(rl, 'close', onReadlineClose));

    const startCycle = () => {
      let pendingDone: { value: Value } | null = null;

      runCycle(() => {
        let effectsSettled = false;
        try {
          const nextView = view(config, (value) => {
            if (effectsSettled) {
              // After the cycle completes (async validation path), the "done"
              // render already flushed via setStatus → handleChange, so resolve
              // immediately.
              resolvePrompt(value);
            } else {
              pendingDone = { value };
            }
          });

          // Typescript won't allow this, but not all users rely on typescript.
          // oxlint-disable-next-line @typescript-eslint/no-unnecessary-condition
          if (nextView === undefined) {
            throw new Error(
              `Prompt functions must return a string.\n    at ${callerFilename}`,
            );
          }

          if (typeof nextView === 'string') {
            screen.render(nextView);
          } else {
            screen.render(nextView[0], nextView[1]);
          }

          effectScheduler.run();
        } catch (error: unknown) {
          rejectPrompt(error);
        }
        effectsSettled = true;

        if (pendingDone !== null) {
          const { value } = pendingDone;
          pendingDone = null;
          resolvePrompt(value);
        }
      });

      // Core takes the keys over from readline only now, after the first
      // cycle, and adds the cursor check with it: a stale key flushed in the
      // deferred TTY tick (see below) must reach readline alone, or the check
      // would write a cursor move before the first paint. Each key renders
      // once, after all its handlers and readline's edit.
      cleanups.add(keys.attach(batchUpdates));

      // Re-renders only happen when state changes, but readline's cursor can
      // still move on keys like Left/Right and needs a manual update because
      // output is muted. Registered after the dispatch, so it runs after the
      // key's render and readline's edit; keys that arrive in a `data` event
      // get it again from `release()` below. A key after readline closed
      // (piped input that ended) reaches neither.
      const stopCursorCheck = listenTo(rl.input, 'keypress', () =>
        screen.checkCursorPos(),
      );
      cleanups.add(stopCursorCheck);
      cleanups.add(listenTo(rl, 'close', stopCursorCheck));

      // Readline emits every keypress of a paste within one `data` event. `hold`
      // must run before readline's own `data` listener, and `release` after it.
      cleanups.add(listenTo(rl.input, 'data', screen.hold, { prepend: true }));
      cleanups.add(
        listenTo(rl.input, 'data', () => {
          try {
            screen.release();
          } catch (error: unknown) {
            rejectPrompt(error);
          }
        }),
      );
    };

    // Proper Readable streams (like process.stdin) may have OS-level buffered
    // data that arrives in the poll phase when readline resumes the stream.
    // Deferring the first render by one setImmediate tick (check phase, after
    // poll) lets that stale data flow through readline harmlessly—no keypress
    // handlers are registered yet and the output is muted, so the stale
    // keystrokes are silently discarded.
    // This only applies to TTY inputs, where early data is stale keystrokes
    // the user typed before the prompt started. Piped input (stdin from a
    // script or test harness) is intentional: deferring there risks dropping
    // the answer itself, since data already waiting on the pipe flows
    // through readline during the deferral tick and is then discarded,
    // leaving the prompt waiting forever (seen as intermittent 30s timeouts
    // in the Deno integration suite).
    // Old-style streams (like MuteStream) have no such buffering, so the
    // render cycle starts immediately.
    //
    // Callers that know the keystrokes buffered in their TTY are intentional
    // type-ahead (e.g. an answer typed while a previous prompt was settling)
    // can opt out of the flush with `context.keepKeypressBuffer`: the first
    // render starts immediately and the buffered keys reach the prompt.
    //
    // @see https://github.com/SBoudrias/Inquirer.js/issues/1303
    if ('readableFlowing' in input && isTTY && !keepKeypressBuffer) {
      const immediate = nativeSetImmediate(startCycle);
      cleanups.add(() => nativeClearImmediate(immediate));
    } else {
      startCycle();
    }

    return promptPromise;
  };

  return prompt;
}
