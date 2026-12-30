/**
 * Inquirer.js
 * A collection of common interactive command line user interfaces.
 */

import {
  input,
  select,
  number,
  confirm,
  rawlist,
  expand,
  checkbox,
  password,
  editor,
  search,
  Separator,
} from '@inquirer/prompts';
import PromptsRunner from './ui/prompt.ts';
import type { PromptCollection, LegacyPromptConstructor, PromptFn } from './ui/prompt.ts';
import type {
  Answers,
  StreamOptions,
  QuestionMap,
  PromptSession,
  PromptModulePublicQuestion,
  PromptModuleSpecificQuestion,
  PromptModuleNamedQuestion,
  QuestionSequence,
  MergedAnswers,
  DictionaryAnswers,
} from './types.ts';

type PublicQuestions<A extends Answers, Prefilled extends Answers> = QuestionSequence<
  PromptModulePublicQuestion<MergedAnswers<A, Prefilled>, A>
>;

type InternalQuestions<
  A extends Answers,
  Prefilled extends Answers,
  Prompts extends Record<string, Record<string, unknown>>,
> = QuestionSequence<PromptModuleNamedQuestion<MergedAnswers<A, Prefilled>, Prompts, A>>;

type QuestionsDictionary<
  A extends Answers,
  Prefilled extends Answers,
  Prompts extends Record<string, Record<string, unknown>>,
> = {
  [name in keyof A]: PromptModuleSpecificQuestion<MergedAnswers<A, Prefilled>, Prompts>;
};

type PromptModuleApi<Prompts extends Record<string, Record<string, unknown>> = never> = {
  <const A extends Answers, const Prefilled extends Answers = object>(
    questions: PublicQuestions<A, Prefilled> | InternalQuestions<A, Prefilled, Prompts>,
    answers?: Prefilled,
  ): PromptReturnType<MergedAnswers<A, Prefilled>>;
  <const A extends Answers, const Prefilled extends Answers = object>(
    questions: QuestionsDictionary<A, Prefilled, Prompts>,
    answers?: Prefilled,
  ): PromptReturnType<DictionaryAnswers<A, Prefilled>>;
  <A extends Answers>(
    questions: PromptSession<A>,
    answers?: Partial<A>,
  ): PromptReturnType<A>;
} & {
  /**
   * The registry of prompt types, keyed by the `type` a question passes.
   *
   * @deprecated Register prompt types with `registerPrompt()` and read them
   * back with `prompts[name]` only for legacy interoperability: the registry
   * object is an implementation detail, so its shape may change in a future
   * major version.
   */
  prompts: PromptCollection;
  registerPrompt(
    name: string,
    prompt: LegacyPromptConstructor | PromptFn,
  ): PromptModuleApi<Prompts>;
  restoreDefaultPrompts(): void;
};

export type {
  QuestionMap,
  Question,
  DistinctQuestion,
  Answers,
  PromptSession,
} from './types.ts';

const builtInPrompts: PromptCollection = {
  input,
  select,
  number,
  confirm,
  rawlist,
  expand,
  checkbox,
  password,
  editor,
  search,
};

type PromptReturnType<T extends Answers> = Promise<T> & {
  ui: PromptsRunner<T>;
};

/**
 * Create a new self-contained prompt module.
 */
export function createPromptModule<
  Prompts extends Record<string, Record<string, unknown>> = never,
>(opt?: StreamOptions): PromptModuleApi<Prompts> {
  function promptModule<
    const A extends Answers,
    const PrefilledAnswers extends Answers = object,
  >(
    questions:
      | PublicQuestions<A, PrefilledAnswers>
      | InternalQuestions<A, PrefilledAnswers, Prompts>,
    answers?: PrefilledAnswers,
  ): PromptReturnType<MergedAnswers<A, PrefilledAnswers>>;
  function promptModule<
    const A extends Answers,
    const PrefilledAnswers extends Answers = object,
  >(
    questions: QuestionsDictionary<A, PrefilledAnswers, Prompts>,
    answers?: PrefilledAnswers,
  ): PromptReturnType<DictionaryAnswers<A, PrefilledAnswers>>;
  function promptModule<A extends Answers>(
    questions: PromptSession<A>,
    answers?: Partial<A>,
  ): PromptReturnType<A>;
  function promptModule<A extends Answers>(
    questions: PromptSession<A>,
    answers?: Partial<A>,
  ): PromptReturnType<A> {
    const runner = new PromptsRunner<A>(promptModule.prompts, opt);

    const promptPromise = runner.run(questions, answers);
    return Object.assign(promptPromise, { ui: runner });
  }

  promptModule.prompts = { ...builtInPrompts };

  /**
   * Register a prompt type
   */
  promptModule.registerPrompt = function (
    name: string,
    prompt: LegacyPromptConstructor | PromptFn,
  ) {
    // Written in place: a session already running took this registry object
    // when it started, so replacing it would hide the new prompt from it.
    if (name === '__proto__') {
      // Assigning that key would set the registry's prototype instead of
      // registering the prompt, so define it as an own data property.
      Object.defineProperty(promptModule.prompts, name, {
        configurable: true,
        enumerable: true,
        value: prompt,
        writable: true,
      });
    } else {
      promptModule.prompts[name] = prompt;
    }
    return this;
  };

  /**
   * Register the defaults provider prompts
   */
  promptModule.restoreDefaultPrompts = function () {
    promptModule.prompts = { ...builtInPrompts };
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion
  return promptModule as unknown as PromptModuleApi<Prompts>;
}

/**
 * Public CLI helper interface
 */
// oxlint-disable-next-line @typescript-eslint/no-generated-empty-object-type -- `Omit` intentionally resolves to `{}` when `QuestionMap` is not augmented; module augmentation of `QuestionMap` still adds custom prompt types dynamically.
const prompt = createPromptModule<Omit<QuestionMap, '__dummy'>>();

// Expose helper functions on the top level for easiest usage by common users
function registerPrompt(name: string, newPrompt: LegacyPromptConstructor | PromptFn) {
  prompt.registerPrompt(name, newPrompt);
}

function restoreDefaultPrompts() {
  prompt.restoreDefaultPrompts();
}

const inquirer = {
  prompt,
  ui: {
    Prompt: PromptsRunner,
  },
  createPromptModule,
  registerPrompt,
  restoreDefaultPrompts,
  Separator,
};

export default inquirer;
