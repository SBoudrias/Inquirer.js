import type { Prompt } from '@inquirer/type';
import type { Screen } from './screen.ts';
import { withEditableTerminal } from './with-editable-terminal.ts';

/**
 * Marks a wrapper produced here, so wrapping an already-wrapped prompt is a
 * no-op: the same prompt can reach the screen through both the `vi.mock()`
 * registry and the Node module hooks of the Vitest adapter, and a second
 * wrapper would allocate a second output stream for the same prompt.
 */
const wrappedSymbol = Symbol.for('@inquirer/testing/wrappedPrompt');

/**
 * Wrap a prompt function to use the given screen's I/O. Both the Jest and
 * Vitest adapters export their own `wrapPrompt` on top of this.
 */
export function wrapPromptWith<Value, Config>(
  screenInstance: Screen,
  prompt: Prompt<Value, Config> | { default: Prompt<Value, Config> },
): Prompt<Value, Config> {
  // Unwrap SWC-style module namespace objects where barrel re-exports like
  // `export { default as input } from '@inquirer/input'` get transformed into
  // `{ default: fn }` instead of the function directly.
  const fn: Prompt<Value, Config> =
    typeof prompt === 'function' ? prompt : prompt.default;

  if (Reflect.get(fn, wrappedSymbol) === screenInstance) {
    return fn;
  }

  const wrapper = (
    config: Config,
    context?: Parameters<Prompt<Value, Config>>[1],
  ): Promise<Value> => {
    const output = screenInstance.createOutput();

    const promise = withEditableTerminal(() =>
      fn(config, {
        ...context,
        input: screenInstance.input,
        output,
      }),
    );

    screenInstance.setActivePromise(promise);
    return promise;
  };

  // Stamp the wrapper so a second pass through `wrapPromptWith` (the same
  // prompt wrapped by both the mock registry and the Node module hooks, or by
  // a consumer's own `wrapPrompt()` call) returns it untouched.
  Object.defineProperty(wrapper, wrappedSymbol, { value: screenInstance });
  return wrapper;
}
