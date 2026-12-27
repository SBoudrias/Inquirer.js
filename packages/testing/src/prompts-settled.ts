import { inspect } from 'node:util';

// Answers of the prompts `render()` started, in the order they were created.
// Anchored on globalThis so every evaluation of this module shares one list:
// `vi.resetModules()` (a test file re-importing a prompt under a stubbed
// environment) wipes the module registry, and without the anchor the
// re-evaluation would give `render()` a second list while the `afterEach` hook
// a suite registered (or the setup file it loaded) went on reading the first.
const globalStore = globalThis as typeof globalThis & {
  inquirerTestingPendingAnswers?: Promise<unknown>[];
};
globalStore.inquirerTestingPendingAnswers ??= [];
const pendingAnswers: Promise<unknown>[] = globalStore.inquirerTestingPendingAnswers;

// `util.inspect()` prints `<pending>` as the state of a promise that has not
// settled, but the text around it varies. Node 22 still runs AsyncLocalStorage
// on async_hooks, which stamps `[Symbol(async_id_symbol)]` and
// `[Symbol(trigger_async_id_symbol)]` onto promises, so the state lands on a
// line of its own; a prompt may also attach its own properties, a user's
// `util.inspect.defaultOptions` may ask for colors, and a Promise subclass
// prints its own name. Reading the state token right after the opening brace
// tolerates all of those, and keeps `<pending>` inside a settled promise's
// value from counting — a value prints quoted, never bare, right after the
// brace.
const isPendingPromise = (value: Promise<unknown>): boolean =>
  /^[^{]*\{\s*<pending>[,}\s]/.test(
    inspect(value, { colors: false, customInspect: false, depth: 0 }),
  );

/**
 * Record a prompt answer, so `assertPromptsSettled()` can report it if it
 * stays pending.
 *
 * Only the answers still pending are kept: a suite that never calls
 * `assertPromptsSettled()` must not accumulate one entry per prompt it renders
 * over a long run. A pending answer costs no extra retention either — the
 * signal-exit handler `@inquirer/core` registers already holds its prompt.
 */
export function trackPromptAnswer(answer: Promise<unknown>): void {
  let kept = 0;
  for (const tracked of pendingAnswers) {
    if (isPendingPromise(tracked)) pendingAnswers[kept++] = tracked;
  }
  pendingAnswers.length = kept;
  pendingAnswers.push(answer);
}

/** How many answers are tracked — for this guard's own tests. */
export function countTrackedAnswers(): number {
  return pendingAnswers.length;
}

/**
 * Throw when a prompt `render()` started was left unsettled, then forget what
 * was tracked.
 *
 * Settling means the answer was accepted (resolved) or aborted through the
 * prompt's `AbortController` signal, and awaited. A prompt left pending is
 * rejected later, when the worker exits: `@inquirer/core` registers an
 * `onSignalExit` handler that fails the prompt with an `ExitPromptError`, and
 * the rejection reaches the runner with no test to blame — an "Unhandled
 * Errors" failure on an otherwise green run.
 *
 * Nothing calls this for you: a suite opts in by calling it in its `afterEach`.
 * The list is cleared here, whichever way the call ends, so one call per test
 * leaves the next test starting from an empty list.
 *
 * Pending-ness is read with `util.inspect()`, which looks at the promise's
 * internal state without attaching a handler: attaching one would mark a
 * rejection as handled and swallow the error the runner is meant to report.
 */
export function assertPromptsSettled(): void {
  if (pendingAnswers.length === 0) return;

  const unsettled = pendingAnswers.filter(isPendingPromise);
  // Cleared before throwing: the runner's failure is the test's, and the next
  // test must start from an empty list.
  pendingAnswers.length = 0;

  if (unsettled.length === 0) return;

  throw new Error(
    unsettled.length === 1
      ? 'a prompt rendered by render() was left unsettled at the end of the test — accept it or abort it (AbortController signal)'
      : `${unsettled.length} prompts rendered by render() were left unsettled at the end of the test — accept them or abort them (AbortController signal)`,
  );
}
