import { setImmediate } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import MuteStream from 'mute-stream';
import type { Prompt, Context } from '@inquirer/type';

type RenderOptions = Omit<Context, 'input' | 'output'>;
import { BufferedStream } from './buffered-stream.ts';
import { withEditableTerminal } from './with-editable-terminal.ts';
import { interpretTerminalOutput } from './terminal.ts';
import { keypressSequence } from './key-sequences.ts';
import { trackPromptAnswer } from './prompts-settled.ts';

export { assertPromptsSettled } from './prompts-settled.ts';

export async function render<Value, const Config>(
  prompt: Prompt<Value, Config>,
  config: Config,
  options?: RenderOptions,
): Promise<{
  answer: Promise<Value>;
  input: MuteStream;
  events: {
    keypress: (
      key: string | { name?: string; ctrl?: boolean; meta?: boolean; shift?: boolean },
    ) => void;
    type: (text: string) => void;
  };
  getScreen: ({ raw }?: { raw?: boolean }) => string;
  getFullOutput: ({ raw }?: { raw?: boolean }) => Promise<string>;
  nextRender: () => Promise<void>;
}> {
  const input = new MuteStream();
  input.unmute();

  const output = new BufferedStream();
  const firstRender = new Promise<void>((resolve) => {
    output.once('render', resolve);
  });

  const answer = withEditableTerminal(() =>
    prompt(config, { ...options, input, output }),
  );
  trackPromptAnswer(answer);

  // The first render is synchronous. If our BufferedStream received a write, we're ready.
  if (output.writeCount === 0) {
    // Our BufferedStream didn't receive a write yet. This happens when the prompt
    // errored before rendering. Race against the answer promise to handle that case.
    await Promise.race([firstRender, answer.catch(() => {})]);
  }

  const events = {
    keypress(
      key:
        | string
        | {
            name?: string;
            ctrl?: boolean;
            meta?: boolean;
            shift?: boolean;
          },
    ) {
      // Send the terminal's byte sequence when one exists, so the key
      // travels the same path as a physical keystroke: readline's decoder
      // fires the keypress and its line editor applies the key. Keys
      // without a faithful encoding fall back to a synthetic event.
      const sequence = keypressSequence(key);
      if (sequence !== null) {
        input.write(sequence);
      } else {
        input.emit('keypress', null, typeof key === 'string' ? { name: key } : key);
      }
    },
    type(text: string) {
      // Writing the bytes is enough: readline's input decoder fires one
      // keypress per character and its line editor inserts them.
      input.write(text);
    },
  };

  let rendersConsumed = output.writeCount;

  async function nextRender(): Promise<void> {
    const waitForRender =
      output.writeCount > rendersConsumed
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            output.once('render', resolve);
          });

    // After detecting a render, let the event loop settle so that multiple
    // synchronous-ish renders (e.g. validation: loading → error) are coalesced.
    await waitForRender;
    await setImmediate();
    rendersConsumed = output.writeCount;
  }

  return {
    answer,
    input,
    events,
    getScreen: ({ raw }: { raw?: boolean } = {}): string => {
      const lastScreen = output.getLastChunk({ raw: Boolean(raw) });
      return raw ? lastScreen : stripVTControlCharacters(lastScreen).trim();
    },
    getFullOutput: async ({ raw }: { raw?: boolean } = {}): Promise<string> => {
      const fullOutput = output.getFullOutput();
      if (raw) return fullOutput;
      return interpretTerminalOutput(fullOutput);
    },
    nextRender,
  };
}
