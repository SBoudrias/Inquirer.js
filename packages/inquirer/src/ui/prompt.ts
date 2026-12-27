/* oxlint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment */
import readline from 'node:readline';
import runAsync from 'run-async';
import MuteStream from 'mute-stream';
import { AbortPromptError } from '@inquirer/core';
import { cursorShow } from '@inquirer/ansi';
import type { InquirerReadline } from '@inquirer/type';
import type {
  Answers,
  Question,
  AsyncGetterFunction,
  PromptSession,
  StreamOptions,
} from '../types.ts';
import {
  EMPTY,
  createObservableController,
  isObservableLike,
  observableToAsyncIterable,
} from '../utils/observable.ts';
import type { InteropObservable } from '../utils/observable.ts';
import { renderSkippedQuestion } from './render-skipped.ts';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  // A null-prototype object counts as plain too: the caller may hold it, so it gets
  // copied like any other container.
  return prototype === Object.prototype || prototype === null;
}

// Assigning to `__proto__` would set the object's prototype instead of
// storing an answer under that name, so define it as an own data property.
// Other names (`constructor`, `toString`, ...) shadow the inherited member
// with a plain assignment.
function setOwnValue(
  pointer: Record<string, unknown>,
  key: string,
  value: unknown,
): void {
  if (key === '__proto__') {
    Object.defineProperty(pointer, key, {
      configurable: true,
      enumerable: true,
      value,
      writable: true,
    });
  } else {
    pointer[key] = value;
  }
}

export const _ = {
  set: (obj: Record<string, unknown>, path = '', value: unknown): void => {
    let pointer = obj;
    path.split('.').forEach((key, index, arr) => {
      if (index === arr.length - 1) {
        setOwnValue(pointer, key, value);
      } else if (
        !Object.hasOwn(pointer, key) ||
        pointer[key] === null ||
        typeof pointer[key] !== 'object'
      ) {
        // Only an own container is walked into: an inherited one (the
        // `__proto__` prototype, a class prototype property) is not an
        // answer container, and writing into it would mutate shared state.
        setOwnValue(pointer, key, {});
      } else {
        // The caller may still hold this object (prefilled answers, choice values), so
        // write into a copy. Anything else (a class instance, a Date, a Map...) is still
        // written through in place: a copy would lose its prototype.
        const child = pointer[key];
        if (Array.isArray(child)) {
          setOwnValue(pointer, key, [...child]);
        } else if (isPlainObject(child)) {
          setOwnValue(pointer, key, { ...child });
        }
      }

      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      pointer = pointer[key] as Record<string, unknown>;
    });
  },
  get: (
    obj: object,
    path: string | number | symbol = '',
    defaultValue?: unknown,
  ): any => {
    const travel = (regexp: RegExp) =>
      String.prototype.split
        .call(path, regexp)
        .filter(Boolean)
        .reduce(
          // Only own properties count as answers: an inherited member
          // (`toString`, `constructor`, `__proto__`, ...) or an inherited
          // accessor must not make a question look already answered.
          (res: unknown, key: string): unknown =>
            res != null && Object.hasOwn(res, key)
              ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion
                (res as Record<string, unknown>)[key]
              : undefined,
          obj,
        );
    const result = travel(/[,[\]]+?/) ?? travel(/[,.[\]]+?/);
    return result === undefined || result === obj ? defaultValue : result;
  },
};

/**
 * Resolve a question property value if it is passed as a function.
 * This method will overwrite the property on the question object with the received value.
 */
async function fetchAsyncQuestionProperty<
  A extends Answers,
  Prop extends keyof Q,
  Q extends Question<A>,
>(
  question: Q,
  prop: Prop,
  answers: A,
): Promise<Exclude<Q[Prop], AsyncGetterFunction<any, any>>> {
  type RawValue = Exclude<Q[Prop], AsyncGetterFunction<any, any>>;

  const propGetter = question[prop];
  if (typeof propGetter === 'function') {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return runAsync(propGetter as (...args: unknown[]) => Promise<RawValue>)(answers);
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return propGetter as RawValue;
}

/**
 * Whether the `disabled` property of a choice is a function of the answers. It must be
 * resolved before reaching the prompts, which would see any function as truthy.
 */
function isDisabledGetter(
  disabled: unknown,
): disabled is (answers: Answers) => boolean | string {
  return typeof disabled === 'function';
}

export interface PromptBase {
  /**
   * Runs the prompt.
   *
   * @returns
   * The result of the prompt.
   */
  run(): Promise<any>;
}

/**
 * Provides the functionality to initialize new prompts.
 *
 * @param question
 * The question to prompt.
 *
 * @param readLine
 * An object for reading from the command-line.
 *
 * @param answers
 * The answers provided by the user.
 */
export type LegacyPromptConstructor = new (
  question: any,
  readLine: InquirerReadline,
  answers: Record<string, any>,
) => PromptBase;

export type PromptFn<Value = any, Config = any> = (
  config: Config,
  context: StreamOptions & { signal: AbortSignal },
) => Promise<Value>;

/**
 * Provides a set of prompt-constructors.
 */
export type PromptCollection = Record<string, PromptFn | LegacyPromptConstructor>;

class UnknownPromptTypeError extends Error {
  override name = 'UnknownPromptTypeError';

  constructor(type: string, prompts: PromptCollection) {
    const availableTypes = Object.keys(prompts).toSorted().join(', ');
    super(
      `Prompt type "${type}" is not registered. Available prompt types: ${availableTypes}`,
    );
  }
}

type AnswerEvent = { name: string; answer: unknown };

class TTYError extends Error {
  override name = 'TTYError';
  isTtyError = true;
}

function setupReadlineOptions(opt: StreamOptions) {
  // Inquirer 8.x:
  // opt.skipTTYChecks = opt.skipTTYChecks === undefined ? opt.input !== undefined : opt.skipTTYChecks;
  opt.skipTTYChecks = opt.skipTTYChecks ?? true;

  // Default `input` to stdin
  const input = opt.input ?? process.stdin;

  // Check if prompt is being called in TTY environment
  // If it isn't return a failed promise
  // @ts-expect-error: ignore isTTY type error
  if (!opt.skipTTYChecks && !input.isTTY) {
    throw new TTYError(
      'Prompts can not be meaningfully rendered in non-TTY environments',
    );
  }

  // Add mute capabilities to the output
  const ms = new MuteStream();
  // Do not end the caller-provided stream: it can be shared between prompts.
  ms.pipe(opt.output ?? process.stdout, { end: false });
  const output = ms;

  return {
    terminal: true,
    ...opt,
    input,
    output,
  };
}

function isQuestionArray<A extends Answers>(
  questions: PromptSession<A>,
): questions is readonly Question<A>[] {
  return Array.isArray(questions);
}

function isQuestionMap<A extends Answers>(
  questions: PromptSession<A>,
): questions is Record<string, Omit<Question<A>, 'name'>> {
  return Object.values(questions).every(
    (maybeQuestion) =>
      typeof maybeQuestion === 'object' &&
      !Array.isArray(maybeQuestion) &&
      maybeQuestion != null,
  );
}

function isWhenConfig(
  value: unknown,
): value is { readonly ask: unknown; readonly display?: unknown } {
  return typeof value === 'object' && value !== null && 'ask' in value;
}

function isPromptConstructor(
  prompt: PromptFn | LegacyPromptConstructor,
): prompt is LegacyPromptConstructor {
  return Boolean(
    prompt.prototype &&
    'run' in prompt.prototype &&
    // oxlint-disable-next-line @typescript-eslint/no-unsafe-member-access
    typeof prompt.prototype.run === 'function',
  );
}

/**
 * Base interface class other can inherits from
 */
export default class PromptsRunner<A extends Answers> {
  private readonly prompts: PromptCollection;
  answers: Partial<A> = {};
  process: InteropObservable<AnswerEvent> = EMPTY;
  private abortController: AbortController = new AbortController();
  private readonly opt: StreamOptions;

  constructor(prompts: PromptCollection, opt: StreamOptions = {}) {
    this.opt = opt;
    this.prompts = prompts;
  }

  async run(questions: PromptSession<A>, answers?: Partial<A>): Promise<A> {
    this.abortController = new AbortController();
    const signal = this.opt.signal
      ? AbortSignal.any([this.abortController.signal, this.opt.signal])
      : this.abortController.signal;
    const processController = createObservableController<AnswerEvent>();
    this.process = processController.observable;

    // Keep global reference to the answers
    this.answers = typeof answers === 'object' ? { ...answers } : {};

    try {
      for await (const question of this.getQuestions(questions, signal)) {
        const { ask, display } = await this.evaluateWhen(question);
        if (ask) {
          const answer = await this.fetchAnswer(question, signal);
          _.set(this.answers, answer.name, answer.answer);
          processController.next(answer);
        } else if (display) {
          await this.displaySkipped(question, signal);
        }
      }

      processController.complete();
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      return this.answers as A;
    } catch (error: unknown) {
      processController.error(error);
      throw error;
    } finally {
      this.close();
    }
  }

  private async *getQuestions(
    questions: PromptSession<A>,
    signal: AbortSignal,
  ): AsyncGenerator<Question<A>, void> {
    if (isQuestionArray(questions)) {
      yield* questions;
    } else if (isObservableLike(questions)) {
      yield* observableToAsyncIterable(questions, signal);
    } else if (isQuestionMap(questions)) {
      // Case: Called with a set of { name: question }
      for (const [name, question] of Object.entries(questions)) {
        yield Object.assign({}, question, { name });
      }
    } else {
      // Case: Called with a single question config
      yield questions;
    }
  }

  private readonly prepareQuestion = async (question: Question<A>) => {
    const type = question.type ?? 'input';
    if (!Object.hasOwn(this.prompts, type)) {
      throw new UnknownPromptTypeError(type, this.prompts);
    }

    const [message, defaultValue, resolvedChoices] = await Promise.all([
      fetchAsyncQuestionProperty(question, 'message', this.answers),
      fetchAsyncQuestionProperty(question, 'default', this.answers),
      fetchAsyncQuestionProperty(question, 'choices', this.answers),
    ]);

    let choices;
    if (Array.isArray(resolvedChoices)) {
      choices = resolvedChoices.map((choice: unknown) => {
        let choiceObj: { name?: string; value?: unknown; disabled?: boolean | string };
        if (typeof choice === 'object' && choice != null) {
          const disabled = 'disabled' in choice ? choice.disabled : undefined;

          let value: unknown;
          if ('value' in choice) {
            value = choice.value;
          } else if ('name' in choice) {
            value = choice.name;
          }

          choiceObj = {
            ...choice,
            value,
            // The legacy `disabled` function form receives the answers.
            ...(isDisabledGetter(disabled) ? { disabled: disabled(this.answers) } : {}),
          };
        } else {
          // Primitive choices (the README documents numbers) keep their raw
          // value, but the prompts render and search the name as a string.
          choiceObj = { name: String(choice), value: choice };
        }

        if ('value' in choiceObj && Array.isArray(defaultValue)) {
          // Add checked to question for backward compatibility. default was supported as alternative of per choice checked.
          return {
            checked: defaultValue.includes(choiceObj.value),
            ...choiceObj,
          };
        }

        return choiceObj;
      });
    }

    // Wrap the validate function to pass answers as second parameter for backward compatibility
    const wrappedQuestion = Object.assign({}, question, {
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- The types require a message, but JavaScript users can omit it, and a `message` getter returning undefined lands here too
      message: message ?? `${question.name}:`,
      default: defaultValue,
      choices,
      type,
    });

    if (question.validate) {
      const originalValidate = question.validate;
      wrappedQuestion.validate = (value: any) =>
        // Run through runAsync for the legacy this.async() callback. A string
        // rejection (done('msg'), Promise.reject('msg')) is a validation
        // message, like in v9.
        runAsync(originalValidate)(value, this.answers).catch((error: unknown) => {
          if (typeof error === 'string') return error;
          throw error;
        });
    }

    return wrappedQuestion;
  };

  private readonly fetchAnswer = async (
    rawQuestion: Question<A>,
    signal: AbortSignal,
  ) => {
    const question = await this.prepareQuestion(rawQuestion);
    const prompt = this.prompts[question.type];

    if (prompt == null) {
      throw new Error(`Prompt for type ${question.type} not found`);
    }

    const promptFn: PromptFn<A> = isPromptConstructor(prompt)
      ? (q, opt) =>
          new Promise<A>((resolve, reject) => {
            const { signal } = opt;
            if (signal.aborted) {
              reject(new AbortPromptError({ cause: signal.reason }));
              return;
            }

            /* oxlint-disable typescript/no-unsafe-type-assertion */
            const rl = readline.createInterface(
              setupReadlineOptions(opt),
            ) as unknown as InquirerReadline;
            /* oxlint-enable typescript/no-unsafe-type-assertion */

            /**
             * Handle the ^C exit
             */
            const onForceClose = () => {
              this.close();
              process.kill(process.pid, 'SIGINT');
              process.stdout.write('\n');
            };

            let cleanedUp = false;
            const cleanup = () => {
              if (cleanedUp) return;
              cleanedUp = true;
              signal.removeEventListener('abort', abort);
              process.removeListener('exit', onForceClose);
              rl.removeListener('SIGINT', onForceClose);
              rl.setPrompt('');
              rl.output.unmute();
              rl.output.write(cursorShow);
              // Reset cursor to column 0. On Windows terminals, \n moves the
              // cursor down without resetting the column when the rendered
              // prompt+answer wraps past the terminal width. Without this,
              // all subsequent output starts at the wrong horizontal offset.
              readline.cursorTo(rl.output, 0);
              rl.output.end();
              rl.close();
            };

            const abort = () => {
              reject(new AbortPromptError({ cause: signal.reason }));
              cleanup();
            };
            signal.addEventListener('abort', abort);

            // Make sure new prompt start on a newline when closing
            process.on('exit', onForceClose);
            rl.on('SIGINT', onForceClose);

            try {
              const activePrompt = new prompt(q, rl, this.answers);
              void Promise.resolve(activePrompt.run())
                .then(resolve, reject)
                .finally(cleanup);
            } catch (error: unknown) {
              cleanup();
              throw error;
            }
          })
      : prompt;

    const { filter = (value) => value } = question;
    const answer: unknown = await promptFn(question, { ...this.opt, signal });
    return {
      name: question.name,
      answer: await runAsync(filter)(answer, this.answers),
    };
  };

  /**
   * Close the interface and cleanup listeners
   */
  close = (): void => {
    this.abortController.abort();
  };

  private readonly displaySkipped = async (
    question: Question<A>,
    signal: AbortSignal,
  ): Promise<void> => {
    const [message, defaultValue] = await Promise.all([
      fetchAsyncQuestionProperty(question, 'message', this.answers),
      fetchAsyncQuestionProperty(question, 'default', this.answers),
    ]);

    if (signal.aborted) {
      throw new AbortPromptError({ cause: signal.reason });
    }

    const existingAnswer = _.get(this.answers, question.name);
    const value = existingAnswer !== undefined ? existingAnswer : defaultValue;

    const mask =
      'mask' in question &&
      (typeof question['mask'] === 'boolean' || typeof question['mask'] === 'string')
        ? question['mask']
        : undefined;

    const line = renderSkippedQuestion({
      type: question.type ?? 'input',
      message,
      value,
      choices: Array.isArray(question.choices) ? question.choices : undefined,
      mask,
      transformer: question.transformer,
      theme: question.theme,
    });

    const output = this.opt.output ?? process.stdout;
    output.write(`${line}\n`);
  };

  private readonly evaluateWhen = async (
    question: Question<A>,
  ): Promise<{ ask: boolean; display: boolean }> => {
    if (
      question.askAnswered !== true &&
      _.get(this.answers, question.name) !== undefined
    ) {
      return { ask: false, display: false };
    }

    const { when } = question;
    if (typeof when === 'function') {
      const result: unknown = await runAsync(when)(this.answers);
      if (isWhenConfig(result)) {
        return {
          ask: Boolean(result.ask),
          display: Boolean(result.display),
        };
      }
      return { ask: Boolean(result), display: false };
    }

    if (isWhenConfig(when)) {
      return {
        ask: when.ask,
        display: Boolean(when.display),
      };
    }

    return { ask: when !== false, display: false };
  };
}
