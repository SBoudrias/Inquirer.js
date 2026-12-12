import type { Prompt } from '@inquirer/type';
import type { Screen } from './screen.ts';
import { withEditableTerminal } from './with-editable-terminal.ts';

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

  return (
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
}
