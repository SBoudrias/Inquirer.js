import { expect, vi } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { PassThrough } from 'node:stream';
import { getEventListeners } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import {
  AbortPromptError,
  ExitPromptError,
  createPrompt,
  matchKeypress,
  useEffect,
  useKeypress,
  usePrefix,
  useState,
} from './src/index.ts';
import type { KeypressEvent } from './src/index.ts';

type PromptStatus = 'idle' | 'loading' | 'validating' | 'done';

type RealPrompt = {
  input: PassThrough;
  abortController: AbortController;
  answer: Promise<string> | undefined;
  // Terminating commands set this synchronously, so keypresses reaching the
  // view in the same tick (before settlement cleanups run) are counted.
  terminated: boolean;
  settled: boolean;
  settlementCount: number;
  renderCount: number;
  rendersAtSettle: number | undefined;
  strayKeypresses: number;
  effectCleaned: boolean;
  pendingValidation: ((accepted: boolean) => void) | undefined;
  enterLoading: () => void;
  exitLoading: () => void;
};

// The model mirrors what the readline line and the prompt state should be.
// `line` follows the readline line (characters append, enter clears it, a
// failed validation writes the submitted text back), `status` tracks the
// view's status state, and `submitted` snapshots the line at submit time — the
// value a passing validation must settle with.
type Model = {
  settled: boolean;
  status: PromptStatus;
  line: string;
  submitted: string | undefined;
};

// A prompt shaped like an input prompt with a controllable async validation
// and a loading state: it exercises the hooks real prompts use (useKeypress,
// usePrefix and its timers, useEffect cleanups) while every settlement path
// stays reachable from the test.
function createRealPrompt(): RealPrompt {
  const input = new PassThrough();
  Object.defineProperty(input, 'isTTY', { value: true });

  const real: RealPrompt = {
    input,
    abortController: new AbortController(),
    answer: undefined,
    terminated: false,
    settled: false,
    settlementCount: 0,
    renderCount: 0,
    rendersAtSettle: undefined,
    strayKeypresses: 0,
    effectCleaned: false,
    pendingValidation: undefined,
    enterLoading: () => {},
    exitLoading: () => {},
  };

  const prompt = createPrompt<string, { message: string }>((config, done) => {
    real.renderCount += 1;
    const [value, setValue] = useState('');
    const [status, setStatus] = useState<PromptStatus>('idle');
    const prefix = usePrefix({ status });
    real.enterLoading = () => setStatus('loading');
    real.exitLoading = () => setStatus('idle');

    useEffect(
      () => () => {
        real.effectCleaned = true;
      },
      [],
    );

    useKeypress((key: KeypressEvent, rl) => {
      if (real.terminated) {
        real.strayKeypresses += 1;
        return;
      }
      if (status !== 'idle') return;
      if (matchKeypress(key, 'enter')) {
        const submitted = value;
        setStatus('validating');
        void new Promise<boolean>((resolve) => {
          real.pendingValidation = resolve;
        }).then((accepted) => {
          if (accepted) {
            setStatus('done');
            done(submitted);
          } else {
            // Like the real prompts (@inquirer/input and friends), a failed
            // validation keeps the submitted text in the input: readline
            // cleared its line on enter, so write the value back.
            rl.clearLine(0);
            rl.write(submitted);
            setStatus('idle');
          }
        });
      } else {
        setValue(rl.line);
      }
    });

    return `${prefix} ${config.message} ${status} ${value}`;
  });

  const answer = prompt(
    { message: 'Question' },
    { input, output: new PassThrough(), signal: real.abortController.signal },
  );
  real.answer = answer;
  void answer.then(
    () => {
      real.settled = true;
      real.settlementCount += 1;
      real.rendersAtSettle ??= real.renderCount;
    },
    () => {
      real.settled = true;
      real.settlementCount += 1;
      real.rendersAtSettle ??= real.renderCount;
    },
  );

  return real;
}

// node:timers/promises is not faked by vi.useFakeTimers(), so these wait on
// the real check phase even while the suite fakes timers.
// Two ticks: one for the deferred render, one for the readline close path,
// so they and the settlement microtasks all land before the invariants run.
async function settleEventLoop(): Promise<void> {
  await setImmediate();
  await setImmediate();
}

function assertInvariants(real: RealPrompt): void {
  expect(real.settlementCount, 'prompt settles at most once').toBeLessThanOrEqual(1);
  expect(real.strayKeypresses, 'no keypress reaches a terminated view').toBe(0);

  if (!real.settled) return;

  expect(
    real.input.listenerCount('keypress'),
    'keypress listeners are removed on settlement',
  ).toBe(0);
  expect(
    getEventListeners(real.abortController.signal, 'abort').length,
    'abort listeners are removed on settlement',
  ).toBe(0);
  expect(vi.getTimerCount(), 'no timer outlives the prompt').toBe(0);
  expect(real.effectCleaned, 'effect cleanups ran on settlement').toBe(true);
  expect(real.renderCount, 'a settled prompt never renders again').toBe(
    real.rendersAtSettle,
  );
}

// Shared tail of every command: let the loop settle, then check the model and
// the real prompt agree on settlement and that all invariants hold.
async function afterCommand(model: Model, real: RealPrompt): Promise<void> {
  await settleEventLoop();
  expect(real.settled).toBe(model.settled);
  assertInvariants(real);
}

class TypeChar implements fc.AsyncCommand<Model, RealPrompt> {
  readonly char: string;
  constructor(char: string) {
    this.char = char;
  }
  check(m: Model): boolean {
    return !m.settled && m.status === 'idle';
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.input.write(this.char);
    m.line += this.char;
    await afterCommand(m, r);
  }
  toString(): string {
    return `type:${this.char}`;
  }
}

class Submit implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled && m.status === 'idle';
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.input.write('\r');
    m.submitted = m.line;
    m.line = '';
    m.status = 'validating';
    await afterCommand(m, r);
  }
  toString(): string {
    return 'submit';
  }
}

class PassValidation implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled && m.status === 'validating';
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.pendingValidation?.(true);
    m.settled = true;
    m.status = 'done';
    await afterCommand(m, r);
    await expect(r.answer!, 'answer matches the submitted line').resolves.toBe(
      m.submitted,
    );
  }
  toString(): string {
    return 'validate:pass';
  }
}

class FailValidation implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled && m.status === 'validating';
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.pendingValidation?.(false);
    m.status = 'idle';
    // The submitted text stays in the input, so enter sends it again.
    m.line = m.submitted ?? '';
    await afterCommand(m, r);
  }
  toString(): string {
    return 'validate:fail';
  }
}

class StartLoading implements fc.AsyncCommand<Model, RealPrompt> {
  // Loading while validating is skipped (it would swallow the pending
  // validation), but once settled this command still runs: a late state
  // update must be a no-op on a settled prompt.
  check(m: Model): boolean {
    return m.settled || m.status !== 'validating';
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.enterLoading();
    if (!m.settled) m.status = 'loading';
    // Run the spinner long enough to create its interval timer.
    vi.advanceTimersByTime(1_000);
    await afterCommand(m, r);
  }
  toString(): string {
    return 'loading';
  }
}

class FinishLoading implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled && m.status === 'loading';
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.exitLoading();
    m.status = 'idle';
    await afterCommand(m, r);
  }
  toString(): string {
    return 'loading:done';
  }
}

class Abort implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.terminated = true;
    r.abortController.abort();
    m.settled = true;
    await afterCommand(m, r);
    await expect(r.answer!).rejects.toBeInstanceOf(AbortPromptError);
  }
  toString(): string {
    return 'abort';
  }
}

class Interrupt implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.input.write('\u0003');
    m.settled = true;
    await afterCommand(m, r);
    await expect(r.answer!).rejects.toBeInstanceOf(ExitPromptError);
  }
  toString(): string {
    return 'sigint';
  }
}

class CloseInput implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.input.end();
    m.settled = true;
    await afterCommand(m, r);
    await expect(r.answer!).rejects.toBeInstanceOf(ExitPromptError);
  }
  toString(): string {
    return 'eof';
  }
}

class AbortAndType implements fc.AsyncCommand<Model, RealPrompt> {
  check(m: Model): boolean {
    return !m.settled;
  }
  async run(m: Model, r: RealPrompt): Promise<void> {
    r.terminated = true;
    r.abortController.abort();
    // Same-tick input after the abort: settlement must detach the keypress
    // listener synchronously, so this character must not reach the view.
    r.input.write('a');
    m.settled = true;
    await afterCommand(m, r);
    await expect(r.answer!).rejects.toBeInstanceOf(AbortPromptError);
  }
  toString(): string {
    return 'abort+type';
  }
}

const commandArbs = [
  fc.constantFrom('a', 'b', 'c').map((char) => new TypeChar(char)),
  fc.constant(new Submit()),
  fc.constant(new PassValidation()),
  fc.constant(new FailValidation()),
  fc.constant(new StartLoading()),
  fc.constant(new FinishLoading()),
  fc.constant(new Abort()),
  fc.constant(new Interrupt()),
  fc.constant(new CloseInput()),
  fc.constant(new AbortAndType()),
];

test.prop([fc.commands(commandArbs, { maxCommands: 12 })], {
  numRuns: 200,
  examples: [
    // A failed validation keeps the submitted text in the input, so pressing
    // enter again submits that same text.
    [
      [
        new TypeChar('a'),
        new Submit(),
        new FailValidation(),
        new Submit(),
        new PassValidation(),
      ],
    ],
    // Typing after a failed validation appends to the restored line.
    [
      [
        new TypeChar('a'),
        new Submit(),
        new FailValidation(),
        new TypeChar('b'),
        new Submit(),
        new PassValidation(),
      ],
    ],
  ],
})(
  'a prompt settles exactly once and leaks no listener, timer or render',
  async (cmds) => {
    vi.useFakeTimers();
    try {
      const real = createRealPrompt();
      try {
        // The TTY input defers the first render cycle by one setImmediate
        // tick; settle it so commands start from a fully attached prompt.
        await settleEventLoop();
        const initialModel: Model = {
          settled: false,
          status: 'idle',
          line: '',
          submitted: undefined,
        };
        await fc.asyncModelRun(() => ({ model: initialModel, real }), cmds);
      } finally {
        real.terminated = true;
        if (!real.settled) {
          real.abortController.abort();
          await settleEventLoop();
        }
        await real.answer!.catch(() => {});
        // Leaked timers from one run must not bleed into the next one's
        // assertions; within the run they were already caught above.
        vi.clearAllTimers();
      }
    } finally {
      vi.useRealTimers();
    }
  },
);
