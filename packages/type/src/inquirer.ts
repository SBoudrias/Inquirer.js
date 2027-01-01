/// <reference types="node" />
import type { Key } from 'node:readline';
import type { Duplex } from 'node:stream';
/**
 * `InquirerReadline` is a re-implementation of `readline.Interface` from Node.js.
 * We're reimplementing it because of 3 reasons:
 * 1. The `readline.Interface` type is not complete; it's missing for example `clearLine`.
 * 2. The input/output streams are not generics, meaning they're inexact.
 * 3. Since ReadLine isn't built-in Typescript Global NodeJS type, it'd force us to ship `@types/node` as a dependency to all users.
 */
export type InquirerReadline = {
  output: Duplex & { mute: () => void; unmute: () => void };
  input: NodeJS.ReadableStream;
  // Node's `Interface#clearLine()` takes no direction and always empties the
  // whole line; Node documents a `dir` for `readline.clearLine(stream, dir)`
  // (https://nodejs.org/api/readline.html#readlineclearlinestream-dir-callback)
  // and `readlinePromises.Readline#clearLine(dir)`, not for the Interface.
  // Kept optional for the call sites that still pass an ignored 0.
  clearLine: (dir?: 0 | 1 | -1) => void;
  getCursorPos: () => { rows: number; cols: number };
  setPrompt: (prompt: string) => void;
  line: string;
  write: (data: string, key?: Key) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener: (event: string, listener: (...args: unknown[]) => void) => void;
  pause: () => void;
  resume: () => void;
  close: () => void;
};

export type Context = {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  clearPromptOnDone?: boolean;
  keepKeypressBuffer?: boolean;
  signal?: AbortSignal;
};

export type Prompt<Value, Config> = (config: Config, context?: Context) => Promise<Value>;
