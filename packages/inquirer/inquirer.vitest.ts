/* oxlint-disable @typescript-eslint/no-explicit-any */
/**
 * Inquirer public API test
 */

import { getEventListeners } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import stream from 'node:stream';
import * as timers from 'node:timers/promises';
import tty from 'node:tty';
import readline from 'node:readline';
import { stripVTControlCharacters, styleText } from 'node:util';
import { vi, expect, beforeEach, afterEach, describe, it, expectTypeOf } from 'vitest';
import { from as observableFrom, map, of, Subject } from 'rxjs';
import { AbortPromptError, createPrompt, makeTheme } from '@inquirer/core';
import type { InquirerReadline } from '@inquirer/type';
import { screen } from '@inquirer/testing/vitest';
import inquirer from './src/index.ts';
import type {
  QuestionMap,
  Answers,
  Question,
  DistinctQuestion,
  WhenResult,
} from './src/index.ts';
import type { StreamOptions } from './src/types.ts';
import type { Observable, Observer, SubscriptionLike } from './src/utils/observable.ts';
import { _ } from './src/ui/prompt.ts';

const actualCreateInterface = readline.createInterface;

declare module './src/index.js' {
  interface QuestionMap {
    stub: { answer?: string | boolean; message: string; default?: string };
    stub2: { answer?: string | boolean; message: string; default: string };
    stubSelect: { choices: string[] };
    failing: { message: string };
    list: { message: string };
  }
}

type TestQuestions = {
  stub: { answer?: string | boolean; message: string };
  stub2: { answer?: string | boolean; message: string; default: string };
  stubSelect: { choices: string[] };
  failing: { message: string };
  list: { message: string };
};

function throwFunc(step: any): any {
  throw new Error(`askAnswered Error ${step}`);
}

class StubPrompt {
  question: QuestionMap['stub'];

  constructor(question: QuestionMap['stub']) {
    this.question = question;
  }

  run() {
    return Promise.resolve(this.question.answer ?? 'bar');
  }

  close() {}
}

class StubFailingPrompt {
  run() {
    return Promise.reject(new Error('This test prompt always reject'));
  }

  close() {}
}

class StubEventuallyFailingPrompt {
  async run() {
    await timers.setTimeout(1000);
    throw new Error('This test prompt always reject');
  }
}

function createTestPromptModule(options: StreamOptions = {}) {
  const module = inquirer.createPromptModule<TestQuestions>({
    output: screen.createOutput(),
    ...options,
  });
  module.registerPrompt('stub', StubPrompt);
  module.registerPrompt('failing', StubFailingPrompt);
  return module;
}

const promptModule = createTestPromptModule();

function armUncaughtErrorCapture(): {
  failure: Promise<unknown>;
  stop: () => void;
} {
  let resolve: (error: unknown) => void;
  const failure = new Promise<unknown>((r) => {
    resolve = r;
  });
  const handler = (error: unknown) => {
    process.removeListener('uncaughtException', handler);
    resolve(error);
  };
  process.on('uncaughtException', handler);
  return {
    failure,
    stop: () => process.removeListener('uncaughtException', handler),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type LeakyQuestionSource = {
  questions: Observable<Question>;
  emitNext: (question: Question) => void;
  emitError: (error: unknown) => void;
  emitComplete: () => void;
  unsubscribeCount: () => number;
};

// A question source that keeps emitting after the run stopped listening to
// it, the way a misbehaving Observable would.
function createLeakyQuestionSource(): LeakyQuestionSource {
  let observer: Observer<Question> | undefined;
  let unsubscribed = 0;

  const questions: Observable<Question> = {
    subscribe: (observerOrNext): SubscriptionLike => {
      observer =
        typeof observerOrNext === 'function'
          ? { next: observerOrNext }
          : (observerOrNext ?? {});
      return {
        unsubscribe: () => {
          unsubscribed += 1;
        },
      };
    },
  };

  return {
    questions,
    emitNext: (question) => {
      observer?.next?.(question);
    },
    emitError: (error) => {
      observer?.error?.(error);
    },
    emitComplete: () => {
      observer?.complete?.();
    },
    unsubscribeCount: () => unsubscribed,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  inquirer.restoreDefaultPrompts();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('exported types', () => {
  it('Question type is not any', () => {
    expectTypeOf({}).not.toExtend<Question>();
  });

  it('exported Question type requires name and message', () => {
    const question = {
      type: 'input',
      name: 'q1',
      message: 'message',
    } as const;
    expectTypeOf(question).toExtend<Question>();
    expectTypeOf(question).toExtend<DistinctQuestion>();
    expectTypeOf({ name: 'q1', message: 'message' }).toExtend<Question>();
    expectTypeOf({ type: 'stub', message: 'message' }).not.toExtend<Question>();
    expectTypeOf({ type: 'stub', name: 'q1' }).not.toExtend<Question>();
  });

  it('Exported types can be used with "as const satisfies Question" to keep prompt type inference', async () => {
    const question = {
      type: 'stub',
      name: 'q1',
      message: 'message',
    } as const satisfies Question;
    expectTypeOf(await promptModule(question)).toEqualTypeOf<{ q1: any }>();

    const questions = [
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
      {
        type: 'stub',
        name: 'q2',
        message: 'message',
      },
    ] as const satisfies Question[];
    expectTypeOf(await promptModule(questions)).toEqualTypeOf<{
      q1: any;
      q2: any;
    }>();

    const questions2 = [
      {
        type: 'input',
        name: 'q1',
        message: 'message',
        when: false,
      },
      {
        type: 'password',
        name: 'q2',
        message: 'message',
        when: false,
      },
    ] as const satisfies DistinctQuestion[];
    expectTypeOf(await promptModule(questions2)).toEqualTypeOf<{
      q1: any;
      q2: any;
    }>();
  });

  it('exported Answers type is not any', () => {
    expectTypeOf(false).not.toExtend<Answers>();
  });

  it('exported Answers type matches any object', () => {
    expectTypeOf({}).toExtend<Answers>();
    expectTypeOf({ foo: 'bar' }).toExtend<Answers>();
  });

  it('exported WhenResult accepts booleans and { ask, display } objects', () => {
    expectTypeOf(true).toExtend<WhenResult>();
    expectTypeOf({ ask: false, display: true }).toExtend<WhenResult>();
    expectTypeOf({ ask: false }).toExtend<WhenResult>();
    const questions = [
      {
        type: 'confirm',
        name: 'sweet',
        message: 'Is it sweet?',
        when: { ask: false, display: true },
      },
    ] as const satisfies DistinctQuestion[];
    expectTypeOf(questions).toExtend<readonly DistinctQuestion[]>();
  });
});

describe('promptModule(...)', () => {
  describe('interfaces', () => {
    it('takes a prompts array', async () => {
      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
        },
      ]);

      expect(answers).toEqual({
        q1: 'bar',
        q2: 'bar',
      });
      expectTypeOf(answers).toEqualTypeOf<{ q1: any; q2: any }>();
    });

    it('takes a question map object', async () => {
      const answers = await promptModule({
        q1: {
          type: 'stub',
          message: 'message',
        },
        q2: {
          type: 'stub',
          answer: 'Foo',
          message: 'message',
        },
      });

      expect(answers).toEqual({
        q1: 'bar',
        q2: 'Foo',
      });
      expectTypeOf(answers).toEqualTypeOf<{ q1: any; q2: any }>();
    });

    it('takes a single prompt', async () => {
      const answers = await promptModule({
        type: 'stub',
        name: 'q1',
        message: 'message',
      });
      expect(answers).toEqual({ q1: 'bar' });
      expectTypeOf(answers).toEqualTypeOf<{ q1: any }>();
    });

    it('defaults to input when prompt type is unset', async () => {
      const localPromptModule = createTestPromptModule();
      localPromptModule.registerPrompt('input', StubPrompt);

      const answers = await localPromptModule({
        name: 'q1',
        message: 'message',
      });

      expect(answers).toEqual({ q1: 'bar' });
    });

    it('throws when prompt type is not registered', async () => {
      const localPromptModule = createTestPromptModule();
      localPromptModule.registerPrompt('input', StubPrompt);

      await expect(
        localPromptModule({
          type: 'list',
          name: 'q1',
          message: 'message',
        }),
      ).rejects.toMatchObject({
        name: 'UnknownPromptTypeError',
        message:
          'Prompt type "list" is not registered. Available prompt types: checkbox, confirm, editor, expand, failing, input, number, password, rawlist, search, select, stub',
      });
    });

    it('takes an Observable', async () => {
      const answers = await promptModule(
        of(
          {
            type: 'stub',
            name: 'q1',
            message: 'message',
            answer: true,
          } as const,
          {
            type: 'stub',
            name: 'q2',
            message: 'message',
            answer: false,
          } as const,
        ),
      );

      expect(answers).toEqual({ q1: true, q2: false });
      expectTypeOf(answers).toEqualTypeOf<{ q1: any; q2: any }>();
    });

    it('takes an Observable that emits questions over time', async () => {
      const questions = new Subject<Question & { answer: boolean }>();
      const processEvents: unknown[] = [];

      const promise = promptModule(questions);
      promise.ui.process.subscribe((answer) => {
        processEvents.push(answer);
      });

      questions.next({
        type: 'stub',
        name: 'q1',
        message: 'message',
        answer: true,
      });
      questions.next({
        type: 'stub',
        name: 'q2',
        message: 'message',
        answer: false,
      });
      questions.complete();

      await expect(promise).resolves.toEqual({ q1: true, q2: false });
      expect(processEvents).toEqual([
        { name: 'q1', answer: true },
        { name: 'q2', answer: false },
      ]);
    });

    it('stops waiting for the first Observable question on ui.close()', async () => {
      const leaky = createLeakyQuestionSource();
      const promise = promptModule(leaky.questions);
      const onError = vi.fn();
      promise.ui.process.subscribe({ error: onError });

      promise.ui.close();
      leaky.emitComplete();

      await expect(promise).rejects.toThrow(AbortPromptError);
      expect(onError).toHaveBeenCalledWith(expect.any(AbortPromptError));
      expect(leaky.unsubscribeCount()).toBe(1);
    });

    it('aborts between Observable questions and preserves the reason', async () => {
      const controller = new AbortController();
      const localPrompt = createTestPromptModule({ signal: controller.signal });
      const questions = new Subject<Question>();
      const promise = localPrompt(questions);
      const events = promise.ui.process[Symbol.asyncIterator]();
      questions.next({ type: 'stub', name: 'q1', message: 'message' });
      await expect(events.next()).resolves.toEqual({
        done: false,
        value: { name: 'q1', answer: 'bar' },
      });

      controller.abort('cancelled');

      expect(questions.observed).toBe(false);
      await expect(promise).rejects.toMatchObject({
        name: 'AbortPromptError',
        cause: 'cancelled',
      });
      await expect(events.next()).rejects.toThrow(AbortPromptError);
    });

    it('does not subscribe to Observable questions when already aborted', async () => {
      const localPrompt = createTestPromptModule({ signal: AbortSignal.abort() });
      const questions = new Subject<Question>();
      const subscribe = vi.spyOn(questions, 'subscribe');
      const promise = localPrompt(questions);
      questions.complete();

      await expect(promise).rejects.toThrow(AbortPromptError);
      expect(subscribe).not.toHaveBeenCalled();
    });

    it('rejects if the Observable teardown throws during cancellation', async () => {
      const failure = new Error('Teardown failed');
      const questions: Observable<Question> = {
        subscribe: () => ({
          unsubscribe() {
            throw failure;
          },
        }),
      };
      const promise = promptModule(questions);
      promise.ui.close();

      await expect(promise).rejects.toBe(failure);
    });

    it('rejects when an Observable question source errors', async () => {
      const questions = new Subject<Question>();
      const error = new Error('Question source failed');
      const onError = vi.fn();

      const promise = promptModule(questions);
      promise.ui.process.subscribe({ error: onError });

      questions.error(error);

      await expect(promise).rejects.toBe(error);
      expect(onError).toHaveBeenCalledWith(error);
    });

    it('resolves with no answers when the Observable completes before emitting', async () => {
      const questions = new Subject<Question>();

      const promise = promptModule(questions);
      questions.complete();

      await expect(promise).resolves.toEqual({});
    });

    it('wraps non-Error failures coming from the Observable question source', async () => {
      const questions = new Subject<Question>();
      const promise = promptModule(questions);

      questions.error('Question source failed');

      await expect(promise).rejects.toMatchObject({
        message: 'Question source failed',
      });
    });

    it('rejects when the Observable throws while subscribing', async () => {
      const failure = new Error('Question source subscription failed');
      const questions: Observable<Question> = {
        subscribe() {
          throw failure;
        },
      };

      await expect(promptModule(questions)).rejects.toBe(failure);
    });

    it('ignores questions emitted after the Observable errored', async () => {
      const leaky = createLeakyQuestionSource();
      const promise = promptModule(leaky.questions);

      leaky.emitError(new Error('Question source failed'));
      leaky.emitNext({ type: 'stub', name: 'q1', message: 'message' });
      leaky.emitComplete();

      await expect(promise).rejects.toThrow('Question source failed');
    });

    it('ignores questions emitted after the Observable completed', async () => {
      const leaky = createLeakyQuestionSource();

      const promise = promptModule(leaky.questions);
      leaky.emitNext({ type: 'stub', name: 'q1', message: 'message' });
      leaky.emitComplete();
      leaky.emitNext({ type: 'stub', name: 'q2', message: 'message' });
      leaky.emitError(new Error('too late'));

      await expect(promise).resolves.toEqual({ q1: 'bar' });
    });

    it('unsubscribes from the Observable when a prompt fails mid-run', async () => {
      const leaky = createLeakyQuestionSource();
      const promise = promptModule(leaky.questions);

      leaky.emitNext({ type: 'failing', name: 'q1', message: 'message' });

      await expect(promise).rejects.toThrow('This test prompt always reject');

      // The failed run tore down its subscription: emitting more questions
      // neither runs prompts nor crashes the process.
      leaky.emitNext({ type: 'stub', name: 'q2', message: 'message' });
      leaky.emitError(new Error('too late'));
      leaky.emitComplete();

      expect(leaky.unsubscribeCount()).toBe(1);
    });
  });

  it("should close and create a new readline instances each time it's called", async () => {
    const actualCreateInterface = readline.createInterface;
    vi.spyOn(readline, 'createInterface').mockImplementation((opts) => {
      const rl = actualCreateInterface(opts);
      vi.spyOn(rl, 'close');
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      vi.spyOn((rl as unknown as InquirerReadline).output, 'end');
      return rl;
    });

    const promise = promptModule([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
    ]);

    await promise;
    /* oxlint-disable typescript/no-unsafe-type-assertion */
    const rl1 = vi.mocked(readline.createInterface).mock.results[0]!
      .value as InquirerReadline;
    /* oxlint-enable typescript/no-unsafe-type-assertion */
    expect(rl1.close).toHaveBeenCalledTimes(1);
    expect(rl1.output.end).toHaveBeenCalledTimes(1);

    const promise2 = promptModule([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
    ]);

    await promise2;
    /* oxlint-disable typescript/no-unsafe-type-assertion */
    const rl2 = vi.mocked(readline.createInterface).mock.results[1]!
      .value as InquirerReadline;
    /* oxlint-enable typescript/no-unsafe-type-assertion */
    expect(rl2.close).toHaveBeenCalledTimes(1);
    expect(rl2.output.end).toHaveBeenCalledTimes(1);

    expect(rl1).not.toBe(rl2);
  });

  it('should close readline instance on rejected promise', async () => {
    vi.spyOn(readline, 'createInterface').mockImplementation((opts) => {
      const rl = actualCreateInterface(opts);
      vi.spyOn(rl, 'close');
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      vi.spyOn((rl as unknown as InquirerReadline).output, 'end');
      return rl;
    });

    const promise = promptModule([
      {
        type: 'failing',
        name: 'q1',
        message: 'message',
      },
    ]);

    await expect(promise).rejects.toThrow();

    /* oxlint-disable typescript/no-unsafe-type-assertion */
    const rl = vi.mocked(readline.createInterface).mock.results[0]!
      .value as InquirerReadline;
    /* oxlint-enable typescript/no-unsafe-type-assertion */
    expect(rl.close).toHaveBeenCalledTimes(1);
    expect(rl.output.end).toHaveBeenCalledTimes(1);
  });

  it('should take a prompts array with nested names', async () => {
    const answers = await promptModule([
      {
        type: 'stub',
        name: 'foo.bar.q1',
        message: 'message',
      },
      {
        type: 'stub',
        name: 'foo.q2',
        message: 'message',
      },
    ]);
    expect(answers).toEqual({
      foo: {
        bar: {
          q1: 'bar',
        },
        q2: 'bar',
      },
    });
  });

  it('should default `message` to the question name', async () => {
    const messages: string[] = [];
    class FakePrompt {
      constructor(question: QuestionMap['stub']) {
        messages.push(question.message);
      }

      run() {
        return Promise.resolve();
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stub', FakePrompt);

    // @ts-expect-error The types require a message, but JavaScript users can omit it.
    await localPromptModule([{ type: 'stub', name: 'first' }]);
    // @ts-expect-error Same as above.
    await localPromptModule({ second: { type: 'stub' } });

    expect(messages).toEqual(['first:', 'second:']);
  });

  it('should parse `message` if passed as a function', async () => {
    const stubMessage = 'foo';
    class FakePrompt {
      constructor(question: QuestionMap['stub']) {
        expect(question.message).toEqual(stubMessage);
      }

      run() {
        return Promise.resolve();
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stub', FakePrompt);

    await localPromptModule(
      [
        {
          type: 'stub',
          name: 'name',
          message(answers) {
            expectTypeOf(answers).toEqualTypeOf<Partial<{ name: any; name1: string }>>();
            expect(answers).toEqual({ name1: 'bar' });
            return stubMessage;
          },
        },
      ],
      { name1: 'bar' },
    );
  });

  it('should run asynchronous `message`', async () => {
    const stubMessage = 'Stub message';
    class FakePrompt {
      question: QuestionMap['stub2'];

      constructor(question: QuestionMap['stub2']) {
        this.question = question;
        expect(question.message).toEqual(stubMessage);
      }

      run() {
        return Promise.resolve(this.question.answer);
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stub2', FakePrompt);

    const answers = await localPromptModule([
      {
        type: 'stub',
        name: 'name1',
        answer: 'bar',
        message: 'message',
      },
      {
        type: 'stub',
        name: 'name2',
        answer: 'foo',
        message(answers) {
          expectTypeOf(answers).toEqualTypeOf<Partial<{ name1: any; name2: any }>>();
          expect(answers).toEqual({ name1: 'bar' });
          const goOn = this.async();
          setTimeout(() => {
            goOn(null, stubMessage);
          }, 0);
        },
      },
    ]);

    expect(answers).toEqual({ name1: 'bar', name2: 'foo' });
  });

  it('should parse `default` if passed as a function', async () => {
    await promptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
      },
      {
        type: 'stub',
        name: 'name',
        message: 'message',
        default(answers: Partial<{ name1: string }>) {
          expect(answers.name1).toEqual('bar');
          return 'foo';
        },
      },
    ]);
  });

  it('should run asynchronous `default`', async () => {
    let goesInDefault = false;
    const input2Default = 'foo';

    class Stub2Prompt {
      constructor(question: QuestionMap['stub2']) {
        expect(question.default).toEqual(input2Default);
      }

      run() {
        return Promise.resolve();
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stub2', Stub2Prompt);

    await localPromptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
      },
      {
        type: 'stub2',
        name: 'q2',
        message: 'message',
        default(answers) {
          goesInDefault = true;
          expectTypeOf(answers).toEqualTypeOf<Partial<{ name1: any; q2: any }>>();
          expect(answers).toEqual({ name1: 'bar' });
          const goOn = this.async();
          setTimeout(() => {
            goOn(null, input2Default);
          }, 0);
        },
      },
    ]);
    expect(goesInDefault).toEqual(true);
  });

  it('should pass previous answers to the prompt constructor', async () => {
    class Stub2Prompt {
      constructor(
        _question: Record<string, any>,
        _rl: InquirerReadline,
        answers: Answers,
      ) {
        expect(answers['name1']).toEqual('bar');
      }

      run() {
        return Promise.resolve();
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stub2', Stub2Prompt);

    await localPromptModule([
      {
        type: 'stub',
        name: 'name1',
        answer: 'bar',
        message: 'message',
      },
      {
        type: 'stub2',
        name: 'name',
        message: 'message',
      },
    ]);
  });

  it('should pass previous answers to the validate function', async () => {
    const answers = promptModule<{ first_name: string; last_name: string }>([
      {
        type: 'stub',
        name: 'first_name',
        answer: 'John',
        message: 'First name',
      },
      {
        type: 'input',
        name: 'last_name',
        message: 'Last name',
        validate(value, previousAnswers) {
          expectTypeOf(value).toEqualTypeOf<string>();
          expectTypeOf(previousAnswers).toEqualTypeOf<
            Partial<{ first_name: string; last_name: string }>
          >();
          expect(previousAnswers).toEqual({ first_name: 'John' });
          return true;
        },
      },
    ]);

    await screen.next();
    screen.type('Doe');
    screen.keypress('enter');
    await expect(answers).resolves.toEqual({ first_name: 'John', last_name: 'Doe' });
  });

  it('should resolve asynchronous `filter`', async () => {
    const answers = await promptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
        filter: (value: string) => Promise.resolve(value.toUpperCase()),
      },
      {
        type: 'stub',
        name: 'name2',
        message: 'message',
        when(answers) {
          expect(answers).toEqual({ name1: 'BAR' });
          return true;
        },
      },
    ]);

    expect(answers).toEqual({ name1: 'BAR', name2: 'bar' });
  });

  it('should resolve a `filter` using the legacy this.async() callback', async () => {
    const legacyFilter = function (
      this: { async: () => (error: Error | null, value: string) => void },
      value: string,
    ) {
      const done = this.async();
      setTimeout(() => done(null, value.toUpperCase()), 5);
    };

    const answers = await promptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
        filter: legacyFilter,
      },
    ]);

    expect(answers).toEqual({ name1: 'BAR' });
  });

  it('should reject when an asynchronous `filter` rejects', async () => {
    await expect(
      promptModule([
        {
          type: 'stub',
          name: 'name1',
          message: 'message',
          filter: () => Promise.reject(new Error('filter failed')),
        },
      ]),
    ).rejects.toThrow('filter failed');
  });

  it('should support a `validate` using the legacy this.async() callback', async () => {
    const legacyValidate = function (
      this: { async: () => (error: string | null, value?: boolean) => void },
      value: string,
    ) {
      const done = this.async();
      setTimeout(() => {
        if (value === '42') {
          done(null, true);
        } else {
          done('You need to provide 42');
        }
      }, 5);
    };

    const answers = promptModule([
      /* oxlint-disable typescript/no-unsafe-type-assertion */
      {
        type: 'input',
        name: 'name1',
        message: 'message',
        validate: legacyValidate,
      } as any,
      /* oxlint-enable typescript/no-unsafe-type-assertion */
    ]);

    await screen.next();
    screen.type('1');
    screen.keypress('enter');
    await screen.next();
    expect(screen.getScreen()).toContain('You need to provide 42');

    screen.keypress('backspace');
    screen.type('42');
    screen.keypress('enter');
    await expect(answers).resolves.toEqual({ name1: '42' });
  });

  it('should show the message when `validate` rejects with a string', async () => {
    let calls = 0;
    const answers = promptModule([
      {
        type: 'input',
        name: 'name1',
        message: 'message',
        // A string rejection is a validation message (v9 behavior), not an error.
        validate: () =>
          /* oxlint-disable-next-line typescript/prefer-promise-reject-errors */
          calls++ === 0 ? Promise.reject('nope') : true,
      },
    ]);

    await screen.next();
    screen.type('1');
    screen.keypress('enter');
    await screen.next();
    expect(screen.getScreen()).toContain('nope');

    screen.keypress('enter');
    await expect(answers).resolves.toEqual({ name1: '1' });
  });

  it('should show the default message when the legacy this.async() callback reports false', async () => {
    let calls = 0;
    const legacyValidate = function (this: {
      async: () => (error: string | null, value?: boolean) => void;
    }) {
      const done = this.async();
      setTimeout(() => done(null, calls++ > 0), 5);
    };
    const answers = promptModule([
      {
        type: 'input',
        name: 'name1',
        message: 'message',
        validate: legacyValidate,
      },
    ]);

    await screen.next();
    screen.type('1');
    screen.keypress('enter');
    await screen.next();
    expect(screen.getScreen()).toContain('You must provide a valid value');

    screen.keypress('enter');
    await expect(answers).resolves.toEqual({ name1: '1' });
  });

  it('should recheck a reused global-pattern question across prompt modules', async () => {
    // A question object shared between createPromptModule() calls keeps its
    // pattern regex between asks; a global-flag regex must not stay stuck at
    // its moved lastIndex and reject the second submission.
    const question = {
      type: 'input',
      name: 'name1',
      message: 'message',
      pattern: /^[0-9]+$/g,
    };

    const firstAnswers = promptModule([{ ...question }]);
    await screen.next();
    screen.type('42');
    screen.keypress('enter');
    await expect(firstAnswers).resolves.toEqual({ name1: '42' });

    const localPromptModule = createTestPromptModule();
    const secondAnswers = localPromptModule([{ ...question }]);
    await screen.next();
    screen.type('42');
    screen.keypress('enter');
    await expect(secondAnswers).resolves.toEqual({ name1: '42' });
  });

  it('should parse `choices` if passed as a function', async () => {
    const stubChoices = ['foo', 'bar'];

    class FakeSelect {
      constructor(question: QuestionMap['stubSelect']) {
        expect(question.choices).toEqual(
          stubChoices.map((choice) => ({ name: choice, value: choice })),
        );
      }

      run() {
        return Promise.resolve();
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stubSelect', FakeSelect);

    const answers = await localPromptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
      },
      {
        type: 'stubSelect',
        name: 'name',
        message: 'message',
        choices(answers) {
          expectTypeOf(answers).toEqualTypeOf<Partial<{ name1: any; name: any }>>();
          expect(answers).toEqual({ name1: 'bar' });
          return stubChoices;
        },
      },
    ]);
    expect(answers).toEqual({ name1: 'bar', name: undefined });
  });

  it('should use `default` when passed along `choices`', async () => {
    class FakeSelect {
      constructor(question: QuestionMap['stubSelect']) {
        expect(question.choices).toEqual([
          { name: 'A', value: 'A', checked: false },
          { name: 'B', value: 'B', checked: true },
        ]);
      }

      run() {
        return Promise.resolve();
      }

      close() {}
    }
    const localPromptModule = createTestPromptModule();
    localPromptModule.registerPrompt('stubSelect', FakeSelect);

    const answers = await localPromptModule([
      {
        type: 'stubSelect',
        name: 'name',
        message: 'message',
        choices: ['A', 'B'],
        default: ['B'],
      },
    ]);
    expect(answers).toEqual({ name: undefined });
  });

  it('should accept numeric choices like the README documents', async () => {
    const localPromptModule = createTestPromptModule();
    const answers = localPromptModule([
      {
        type: 'select',
        name: 'year',
        message: 'Year?',
        choices: [2024, 2025, 2026],
      },
    ]);

    await screen.next();
    // Type-to-search compares against the choice names.
    screen.type('x');
    screen.keypress('down');
    screen.keypress('enter');

    await expect(answers).resolves.toEqual({ year: 2025 });
    expect(screen.getScreen()).toBe('✔ Year? 2025');
  });

  it('should render the answer of a numeric rawlist choice', async () => {
    const localPromptModule = createTestPromptModule();
    const answers = localPromptModule([
      {
        type: 'rawlist',
        name: 'year',
        message: 'Year?',
        choices: [2024, 2025, 2026],
      },
    ]);

    await screen.next();
    screen.type('2');
    screen.keypress('enter');

    await expect(answers).resolves.toEqual({ year: 2025 });
    expect(screen.getScreen()).toBe('✔ Year? 2025');
  });

  it('should resolve `disabled` choice functions with the current answers', async () => {
    const localPromptModule = createTestPromptModule();
    const answers = localPromptModule([
      { type: 'stub', name: 'size', message: 'Size', answer: 'small' },
      {
        type: 'checkbox',
        name: 'toppings',
        message: 'Toppings?',
        choices: [
          { value: 'cheese', disabled: ({ size }: Answers) => size === 'large' },
          { value: 'ham', disabled: ({ size }: Answers) => size === 'small' },
          {
            value: 'olives',
            disabled: ({ size }: Answers) => size === 'small' && '(large only)',
          },
          'mushrooms',
        ],
      },
    ]);

    await screen.next();
    expect(screen.getScreen()).toMatchInlineSnapshot(`
      "? Toppings?
      ❯◯ cheese
       - ham (disabled)
       - olives (large only)
       ◯ mushrooms

      ↑↓ navigate • space select • a all • i invert • ⏎ submit"
    `);

    screen.keypress('a');
    screen.keypress('enter');

    await expect(answers).resolves.toEqual({
      size: 'small',
      toppings: ['cheese', 'mushrooms'],
    });
  });

  it('should expose the Reactive interface', async () => {
    const spy = vi.fn();

    const promise = promptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
      },
      {
        type: 'stub',
        name: 'name',
        message: 'message',
        answer: 'doe',
      },
    ]);
    promise.ui.process.subscribe(spy);

    await promise;
    expect(spy).toHaveBeenCalledWith({ name: 'name1', answer: 'bar' });
    expect(spy).toHaveBeenCalledWith({ name: 'name', answer: 'doe' });
  });

  it('should expose an RxJS-compatible Reactive interface', async () => {
    const processEvents: string[] = [];

    const promise = promptModule([
      {
        type: 'stub',
        name: 'name1',
        message: 'message',
        answer: 'bar',
      },
      {
        type: 'stub',
        name: 'name',
        message: 'message',
        answer: 'doe',
      },
    ]);
    observableFrom(promise.ui.process)
      .pipe(map(({ name, answer }) => `${name}:${String(answer)}`))
      .subscribe((answer) => {
        processEvents.push(answer);
      });

    await promise;
    expect(processEvents).toEqual(['name1:bar', 'name:doe']);
  });

  it('should notify process subscribers on error and completion', async () => {
    const events: string[] = [];

    const failing = promptModule([{ type: 'failing', name: 'q1', message: 'message' }]);
    failing.ui.process.subscribe(
      ({ name }) => events.push(`next:${name}`),
      (error) => events.push(`error:${errorMessage(error)}`),
      () => events.push('complete'),
    );

    await expect(failing).rejects.toThrow('This test prompt always reject');
    expect(events).toEqual(['error:This test prompt always reject']);

    const completing = promptModule([
      { type: 'stub', name: 'q1', message: 'message', answer: 'bar' },
    ]);
    completing.ui.process.subscribe(
      ({ name }) => events.push(`next:${name}`),
      (error) => events.push(`error:${errorMessage(error)}`),
      () => events.push('complete'),
    );

    await expect(completing).resolves.toEqual({ q1: 'bar' });
    expect(events).toEqual([
      'error:This test prompt always reject',
      'next:q1',
      'complete',
    ]);
  });

  it('should notify process subscribers of errors with a null next handler', async () => {
    const onError = vi.fn();
    const promise = promptModule([{ type: 'failing', name: 'q1', message: 'message' }]);
    promise.ui.process.subscribe(null, onError);

    await expect(promise).rejects.toThrow('This test prompt always reject');
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'This test prompt always reject' }),
    );
  });

  it('should notify process subscribers of completion without a next handler', async () => {
    const onComplete = vi.fn();
    const promise = promptModule([{ type: 'stub', name: 'q1', message: 'message' }]);
    promise.ui.process.subscribe(undefined, null, onComplete);

    await promise;
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('should stop notifying subscribers that unsubscribe while an answer is being processed', async () => {
    const seen: string[] = [];
    const promise = promptModule([
      { type: 'stub', name: 'q1', message: 'message' },
      { type: 'stub', name: 'q2', message: 'message' },
    ]);

    const subscription = promise.ui.process.subscribe(({ name }) => {
      seen.push(name);
      subscription.unsubscribe();
    });

    await promise;
    expect(seen).toEqual(['q1']);
  });

  it('should report errors thrown inside process observers instead of failing the run', async () => {
    const { failure, stop } = armUncaughtErrorCapture();

    const promise = promptModule([
      { type: 'stub', name: 'q1', message: 'message', answer: 'bar' },
    ]);
    promise.ui.process.subscribe(({ name }) => {
      throw new Error(`observer blew up on ${name}`);
    });

    await expect(promise).resolves.toEqual({ q1: 'bar' });
    await expect(failure).resolves.toMatchObject({
      message: 'observer blew up on q1',
    });
    stop();
  });

  it('should report process errors as uncaught when no error handler subscribed', async () => {
    const { failure, stop } = armUncaughtErrorCapture();

    const promise = promptModule([{ type: 'failing', name: 'q1', message: 'message' }]);
    promise.ui.process.subscribe(({ name }) => name);
    const rejection = expect(promise).rejects.toThrow('This test prompt always reject');

    await expect(failure).resolves.toMatchObject({
      message: 'This test prompt always reject',
    });
    await rejection;
    stop();
  });

  it('should replay completion to subscribers joining after the run finished', async () => {
    const events: string[] = [];
    const promise = promptModule([]);
    await promise;

    const subscription = promise.ui.process.subscribe({
      complete: () => events.push('complete'),
    });

    expect(events).toEqual(['complete']);
    expect(subscription.closed).toBe(true);
  });

  it('should support iterating the process as an async stream of answers', async () => {
    const events: Array<{ name: string; answer: unknown }> = [];
    const promise = promptModule([
      { type: 'stub', name: 'q1', message: 'message', answer: 'bar' },
      { type: 'stub', name: 'q2', message: 'message', answer: 'doe' },
    ]);

    const iteration = (async () => {
      for await (const event of promise.ui.process) {
        events.push(event);
      }
    })();

    await promise;
    await iteration;

    expect(events).toEqual([
      { name: 'q1', answer: 'bar' },
      { name: 'q2', answer: 'doe' },
    ]);
  });

  it('should expose the process observable through interop accessors', async () => {
    const promise = promptModule([{ type: 'stub', name: 'q1', message: 'message' }]);

    expect(promise.ui.process['@@observable']()).toBe(promise.ui.process);

    await promise;
  });

  it('should expose a completed process stream before the runner is started', () => {
    const runner = new inquirer.ui.Prompt({});

    const events: string[] = [];
    const subscription = runner.process.subscribe({
      complete: () => events.push('complete'),
    });

    expect(events).toEqual(['complete']);
    expect(subscription.closed).toBe(true);
  });

  it('should replay errors to subscribers joining after the run failed', async () => {
    const seenErrors: unknown[] = [];
    const promise = promptModule([{ type: 'failing', name: 'q1', message: 'message' }]);

    await expect(promise).rejects.toThrow('This test prompt always reject');

    const subscription = promise.ui.process.subscribe({
      error: (error) => seenErrors.push(error),
    });

    expect(seenErrors).toHaveLength(1);
    expect(seenErrors[0]).toBeInstanceOf(Error);
    expect(seenErrors[0]).toMatchObject({
      message: 'This test prompt always reject',
    });
    expect(subscription.closed).toBe(true);
  });

  it('should tolerate subscribing to the process without any handler', async () => {
    const promise = promptModule([{ type: 'stub', name: 'q1', message: 'message' }]);

    const subscription = promise.ui.process.subscribe();

    await expect(promise).resolves.toEqual({ q1: 'bar' });
    expect(subscription.closed).toBe(true);
  });

  it('should expose the UI', async () => {
    const promise = promptModule([]);
    expect(promise.ui.answers).toBeTypeOf('object');

    await promise;
  });

  describe('hierarchical mode (`when`)', () => {
    it('should pass current answers to `when`', async () => {
      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
          when(answers) {
            expect(answers).toEqual({ q1: 'bar' });
            return true;
          },
        },
      ]);

      expect(answers).toEqual({
        q1: 'bar',
        q2: 'bar',
      });
    });

    it('should run prompt if `when` returns true', async () => {
      const when = vi.fn(() => true);

      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
          when,
        },
      ]);
      expect(when).toHaveBeenCalledOnce();
      expect(answers).toEqual({ q1: 'bar', q2: 'bar' });
    });

    it('should run prompt if `when` is true', async () => {
      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
          when: true,
        },
      ]);

      expect(answers).toEqual({ q1: 'bar', q2: 'bar' });
    });

    it('should not run prompt if `when` returns false', async () => {
      const when = vi.fn(() => false);
      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
          when,
        },
        {
          type: 'stub',
          name: 'q3',
          message: 'message',
        },
      ]);

      expect(when).toHaveBeenCalledOnce();
      expect(answers).toEqual({ q1: 'bar', q3: 'bar' });
    });

    it('should not run prompt if `when` is false', async () => {
      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
          when: false,
        },
        {
          type: 'stub',
          name: 'q3',
          message: 'message',
          default: 'foo',
        },
      ]);
      expect(answers).toEqual({ q1: 'bar', q3: 'bar' });
    });

    it('should run asynchronous `when`', async () => {
      let goesInWhen = false;

      const answers = await promptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'message',
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'message',
          answer: 'answer from running',
          when(answers) {
            expect(answers).toEqual({ q1: 'bar' });
            expectTypeOf(answers).not.toBeAny();
            expectTypeOf(answers).toEqualTypeOf<Partial<{ q1: any; q2: any }>>();

            goesInWhen = true;
            const goOn = this.async();
            setTimeout(() => {
              goOn(null, true);
            }, 0);
          },
        },
      ]);
      expect(goesInWhen).toEqual(true);
      expect(answers).toEqual({ q1: 'bar', q2: 'answer from running' });
    });

    it('should get the value which set in `when` on returns false', async () => {
      const answers = await promptModule([
        {
          type: 'input',
          name: 'q',
          message: 'message',
          when(answers) {
            expectTypeOf(answers).toEqualTypeOf<Partial<{ q: any }>>();
            answers.q = 'foo';
            return false;
          },
        },
      ]);
      expect(answers).toEqual({ q: 'foo' });
    });

    it('should display dimmed skipped question when `when` returns `{ ask: false, display: true }`', async () => {
      vi.stubEnv('FORCE_COLOR', '1');
      const localPromptModule = createTestPromptModule();
      const processSpy = vi.fn();

      const promise = localPromptModule([
        {
          type: 'stub',
          name: 'fruit',
          message: 'Is it a fruit?',
          answer: true,
        },
        {
          type: 'confirm',
          name: 'sweet',
          message: 'Is it sweet?',
          default: true,
          when(answers) {
            return { ask: !answers.fruit, display: true };
          },
        },
      ]);
      promise.ui.process.subscribe(processSpy);

      const answers = await promise;

      expect(answers).toEqual({ fruit: true });
      expect(processSpy).toHaveBeenCalledTimes(1);
      expect(processSpy).toHaveBeenCalledWith({ name: 'fruit', answer: true });
      const { prefix } = makeTheme();
      const idlePrefix = typeof prefix === 'string' ? prefix : prefix['idle'];
      expect(await screen.getFullOutput()).toBe('? Is it sweet? Yes');
      expect(await screen.getFullOutput({ raw: true })).toContain(
        styleText(
          'dim',
          `${idlePrefix} ${styleText('bold', 'Is it sweet?')} ${styleText('cyan', 'Yes')}`,
        ),
      );
    });

    it('should support static `{ ask: false, display: true }` object on `when`', async () => {
      const localPromptModule = createTestPromptModule();

      const answers = await localPromptModule([
        {
          type: 'input',
          name: 'skipped',
          message: 'Project name?',
          default: 'my-app',
          when: { ask: false, display: true },
        },
      ]);

      expect(answers).toEqual({});
      expect(await screen.getFullOutput()).toBe('? Project name? my-app');
    });

    it('should not display skipped question when `when` returns `{ ask: false, display: false }` or `{ ask: false }`', async () => {
      const localPromptModule = createTestPromptModule();

      const answers = await localPromptModule([
        {
          type: 'input',
          name: 'q1',
          message: 'Hidden 1?',
          default: 'a',
          when: () => ({ ask: false, display: false }),
        },
        {
          type: 'input',
          name: 'q2',
          message: 'Hidden 2?',
          default: 'b',
          when: { ask: false },
        },
      ]);

      expect(answers).toEqual({});
      expect(await screen.getFullOutput()).toBe('');
    });

    it('should run prompt normally when `when` returns `{ ask: true, display: true }` or `{ ask: true }`', async () => {
      const localPromptModule = createTestPromptModule();

      const answers = await localPromptModule([
        {
          type: 'stub',
          name: 'q1',
          message: 'First?',
          answer: 'one',
          when: () => ({ ask: true, display: true }),
        },
        {
          type: 'stub',
          name: 'q2',
          message: 'Second?',
          answer: 'two',
          when: { ask: true, display: false },
        },
      ]);

      expect(answers).toEqual({ q1: 'one', q2: 'two' });
      expect(await screen.getFullOutput()).toBe('');
    });

    it('should support async `when` (Promise and legacy this.async()) returning `{ ask: false, display: true }`', async () => {
      const localPromptModule = createTestPromptModule();

      const answers = await localPromptModule([
        {
          type: 'confirm',
          name: 'q1',
          message: 'Async promise?',
          default: false,
          when() {
            return Promise.resolve({ ask: false, display: true });
          },
        },
        {
          type: 'input',
          name: 'q2',
          message: 'Async callback?',
          default: 'cb-val',
          when() {
            const done = this.async();
            setTimeout(() => {
              done(null, { ask: false, display: true });
            }, 0);
          },
        },
      ]);

      expect(answers).toEqual({});
      expect(await screen.getFullOutput()).toBe(
        '? Async promise? No\n? Async callback? cb-val',
      );
    });

    it('should resolve dynamic `message` and `default` functions for displayed skipped questions', async () => {
      const localPromptModule = createTestPromptModule();

      const answers = await localPromptModule([
        {
          type: 'stub',
          name: 'pkg',
          message: 'Package?',
          answer: 'demo',
        },
        {
          type: 'input',
          name: 'dir',
          message: (ans) => `Directory for ${String(ans.pkg)}?`,
          default: (ans) => Promise.resolve(`./${String(ans.pkg)}`),
          when: { ask: false, display: true },
        },
      ]);

      expect(answers).toEqual({ pkg: 'demo' });
      expect(await screen.getFullOutput()).toBe('? Directory for demo? ./demo');
    });

    it('should display the answer set inside `when` when returning `{ ask: false, display: true }`', async () => {
      const localPromptModule = createTestPromptModule();

      const answers = await localPromptModule([
        {
          type: 'confirm',
          name: 'sweet',
          message: 'Is it sweet?',
          default: true,
          when(ans) {
            ans.sweet = false;
            return { ask: false, display: true };
          },
        },
      ]);

      expect(answers).toEqual({ sweet: false });
      expect(await screen.getFullOutput()).toBe('? Is it sweet? No');
    });

    it('should respect custom `theme` options when displaying skipped questions', async () => {
      const localPromptModule = createTestPromptModule();

      await localPromptModule([
        {
          type: 'confirm',
          name: 'sweet',
          message: 'Est-ce sucré?',
          default: true,
          theme: {
            prefix: { skipped: '-' },
            keywords: { yes: 'Oui', no: 'Non' },
            style: {
              message: (text: string, status: string) => `${text} [${status}]`,
              answer: (text: string) => `(${text})`,
            },
          },
          when: { ask: false, display: true },
        },
      ]);

      expect(await screen.getFullOutput()).toBe('- Est-ce sucré? [skipped] (Oui)');
    });

    it('should not invoke a `choices` function on a displayed skipped question', async () => {
      const localPromptModule = createTestPromptModule();
      const choicesFn = vi.fn(() => ['a', 'b']);

      await localPromptModule([
        {
          type: 'select',
          name: 'choice',
          message: 'Pick one?',
          choices: choicesFn,
          when: { ask: false, display: true },
        },
      ]);

      expect(choicesFn).not.toHaveBeenCalled();
      expect(await screen.getFullOutput()).toBe('? Pick one?');
    });

    it('should format static choices, masked password, and unset type on displayed skipped questions', async () => {
      const localPromptModule = createTestPromptModule();

      await localPromptModule([
        {
          name: 'plain',
          message: 'Plain?',
          default: 'ok',
          when: { ask: false, display: true },
        },
        {
          type: 'select',
          name: 'fruit',
          message: 'Fruit?',
          choices: [{ name: 'Red Apple', value: 'apple', short: 'Apple' }],
          default: 'apple',
          when: { ask: false, display: true },
        },
        {
          type: 'password',
          name: 'secret',
          message: 'Secret?',
          default: 'abcd',
          mask: '*',
          when: { ask: false, display: true },
        },
      ]);

      expect(await screen.getFullOutput()).toBe(
        '? Plain? ok\n? Fruit? Apple\n? Secret? ****',
      );
    });

    it('should render skipped questions inline between interactive prompts', async () => {
      const skippedChunks: string[] = [];
      const output = new stream.Writable({
        write(chunk: Buffer, _encoding, callback) {
          skippedChunks.push(chunk.toString());
          callback();
        },
      });
      const localPromptModule = createTestPromptModule({ output });

      const promise = localPromptModule([
        {
          type: 'confirm',
          name: 'fruit',
          message: 'Is it a fruit?',
          default: true,
        },
        {
          type: 'confirm',
          name: 'sweet',
          message: 'Is it sweet?',
          default: true,
          when(answers) {
            return { ask: !answers.fruit, display: true };
          },
        },
        {
          type: 'confirm',
          name: 'example',
          message: 'Is it a good example?',
          default: true,
        },
      ]);

      await screen.next();
      expect(screen.getScreen()).toContain('Is it a fruit?');
      screen.keypress('enter');

      await screen.next();
      expect(screen.getScreen()).toContain('Is it a good example?');
      expect(stripVTControlCharacters(skippedChunks.join(''))).toBe(
        '? Is it sweet? Yes\n',
      );
      screen.keypress('enter');

      const answers = await promise;
      expect(answers).toEqual({ fruit: true, example: true });
    });
  });

  describe('Prefilling answers', () => {
    it('should take a prompts array and answers and return answers', async () => {
      const answers = await promptModule(
        [
          {
            type: 'stub',
            name: 'q1',
            message: 'message',
            answer: 'stub answer',
          },
        ],
        { prefilled: true },
      );
      expect(answers).toEqual({
        q1: 'stub answer',
        prefilled: true,
      });
      expectTypeOf(answers).toEqualTypeOf<{ q1: any; prefilled: boolean }>();
      expectTypeOf(answers).not.toBeAny();
    });

    it('should not run prompt if answer exists for question', async () => {
      const answers = await promptModule(
        [
          {
            type: 'input',
            name: 'prefilled',
            when: throwFunc,
            validate: throwFunc,
            transformer: throwFunc,
            message: 'message',
            default: 'newValue',
          },
        ],
        { prefilled: 'prefilled' },
      );

      expect(answers).toEqual({ prefilled: 'prefilled' });
      expectTypeOf(answers).not.toBeAny();
      expectTypeOf(answers).toEqualTypeOf<{ prefilled: string }>();
    });

    it('should not run prompt if nested answer exists for question', async () => {
      const answers = await promptModule(
        [
          {
            type: 'input',
            name: 'prefilled.nested',
            when: throwFunc,
            validate: throwFunc,
            transformer: throwFunc,
            message: 'message',
            default: 'newValue',
          },
        ],
        {
          prefilled: { nested: 'prefilled' },
        },
      );
      expect(answers.prefilled.nested).toEqual('prefilled');
      expectTypeOf(answers).not.toBeAny();
      expectTypeOf(answers).toEqualTypeOf<{ prefilled: { nested: string } }>();
      expectTypeOf(answers.prefilled).not.toBeAny();
      expectTypeOf(answers.prefilled).toEqualTypeOf<{ nested: string }>();
    });

    it('should run prompt for a question named after an Object.prototype member', async () => {
      const answers = await promptModule([
        { type: 'stub', name: 'toString', message: 'message', answer: 'bar' },
      ]);

      expect(answers).toEqual({ toString: 'bar' });
    });

    it('should run prompt for a nested question named after an Object.prototype member', async () => {
      const answers = await promptModule(
        [{ type: 'stub', name: 'user.toString', message: 'message', answer: 'bar' }],
        { user: {} },
      );

      expect(answers).toEqual({ user: { toString: 'bar' } });
    });

    it('should not run prompt if an own answer named after an Object.prototype member exists', async () => {
      const answers = await promptModule(
        [{ type: 'input', name: 'toString', message: 'message', when: throwFunc }],
        { toString: 'prefilled' },
      );

      expect(answers).toEqual({ toString: 'prefilled' });
    });

    it('should not write nested answers into the prefilled answers', async () => {
      const prefilled = { user: { role: 'admin' } };

      const first = await promptModule(
        [{ type: 'stub', name: 'user.name', message: 'message', answer: 'Ada' }],
        prefilled,
      );
      const second = await promptModule(
        [{ type: 'stub', name: 'user.name', message: 'message', answer: 'Grace' }],
        prefilled,
      );

      expect(first).toEqual({ user: { role: 'admin', name: 'Ada' } });
      expectTypeOf(first.user).toEqualTypeOf<{ role: string; name: any }>();
      expect(second).toEqual({ user: { role: 'admin', name: 'Grace' } });
      expect(prefilled).toEqual({ user: { role: 'admin' } });
    });

    it('keeps prompted and prefilled siblings in a nested question map', async () => {
      const answers = await promptModule(
        {
          'db.server.host': { type: 'stub', message: 'Host', answer: 'localhost' },
          'db.server.port': { type: 'stub', message: 'Port', when: throwFunc },
        },
        { db: { server: { port: 5432 } } },
      );

      expect(answers).toEqual({ db: { server: { host: 'localhost', port: 5432 } } });
      expectTypeOf(answers.db.server).toEqualTypeOf<{ host: any; port: number }>();
    });

    it('keeps an array prefilled value as an array', async () => {
      const prefilled = { items: [{ a: 1 }] };
      const answers = await promptModule(
        [{ type: 'stub', name: 'items.b', message: 'B', answer: 'x' }],
        prefilled,
      );

      expectTypeOf(answers.items).toEqualTypeOf<readonly { a: number }[]>();
    });

    it('uses the whole prefilled value for a question without a dotted name', async () => {
      const prefilled = { user: { role: 'admin' } };
      const answers = await promptModule<
        { user: { role: string; name: string } },
        typeof prefilled
      >({ type: 'input', name: 'user', message: 'User', when: throwFunc }, prefilled);

      expect(answers).toEqual(prefilled);
      expectTypeOf(answers).toEqualTypeOf<typeof prefilled>();
    });

    it('should run prompt for a nested question whose parent answer is null', async () => {
      const answers = await promptModule(
        [{ type: 'stub', name: 'db.host', message: 'message', answer: 'bar' }],
        { db: null },
      );

      expect(answers).toEqual({ db: { host: 'bar' } });
    });

    it('should not run prompt if the nested answer itself is null', async () => {
      // A null leaf already counted as answered before this change: it pins
      // that a null intermediate (the test above) is the only case that flips.
      const answers = await promptModule(
        [{ type: 'input', name: 'db.host', message: 'message', when: throwFunc }],
        { db: { host: null } },
      );

      expect(answers).toEqual({ db: { host: null } });
    });

    it('should run prompt if answer exists for question and askAnswered is set', async () => {
      const answers = await promptModule(
        [
          {
            askAnswered: true,
            type: 'stub',
            name: 'prefilled',
            message: 'message',
            answer: 'bar',
          },
        ],
        { prefilled: 'prefilled' },
      );
      expect(answers).toEqual({ prefilled: 'bar' });
      expectTypeOf(answers.prefilled).not.toBeAny();
      expectTypeOf(answers.prefilled).toEqualTypeOf<string>();
    });

    it('should run prompt if nested answer exists for question and askAnswered is set', async () => {
      const answers = await promptModule(
        [
          {
            askAnswered: true,
            type: 'stub',
            name: 'prefilled.nested',
            message: 'message',
            answer: 'newValue',
          },
        ],
        {
          prefilled: { nested: 'prefilled' },
        },
      );
      expect(answers).toEqual({ prefilled: { nested: 'newValue' } });
      expectTypeOf(answers.prefilled.nested).toEqualTypeOf<string>();
      expectTypeOf(answers).toEqualTypeOf<{ prefilled: { nested: string } }>();
      expectTypeOf(answers.prefilled).toEqualTypeOf<{ nested: string }>();
      expectTypeOf(answers.prefilled).not.toBeAny();
    });

    describe('Partial<T> prefilled answers (issue #1888)', () => {
      it('should accept Partial-like objects and strip undefined from types', async () => {
        // Use a partial object without explicit Partial<T> type annotation
        const partial = {
          displayName: 'Custom Widget',
          technology: 'vue',
        };

        const result = await promptModule(
          [
            {
              name: 'displayName',
              type: 'stub',
              message: 'Widget Display Name',
              answer: 'My Widget',
            },
            {
              name: 'technology',
              type: 'stub',
              message: 'Technology',
              answer: 'react',
            },
            {
              name: 'iconUrl',
              type: 'stub',
              message: 'Icon URL',
              answer: 'https://example.com/icon.png',
            },
          ],
          partial,
        );

        // Runtime behavior: prefilled values are used
        expect(result.displayName).toEqual('Custom Widget');
        expect(result.technology).toEqual('vue');
        expect(result.iconUrl).toEqual('https://example.com/icon.png');

        // Type checks: result properties are string, not string | undefined
        expectTypeOf(result.displayName).toEqualTypeOf<string>();
        expectTypeOf(result.technology).toEqualTypeOf<string>();
        expectTypeOf(result).not.toBeAny();
      });

      it('should handle prefilled answers with some fields undefined', async () => {
        const partial = {
          field1: 'value1',
          field2: undefined as string | undefined,
        };

        const result = await promptModule(
          [
            {
              name: 'field1',
              type: 'stub',
              message: 'Field 1',
              answer: 'default1',
            },
            {
              name: 'field2',
              type: 'stub',
              message: 'Field 2',
              answer: 'default2',
            },
          ],
          partial,
        );

        // field1 should be prefilled, field2 should be prompted
        expect(result.field1).toEqual('value1');
        expect(result.field2).toEqual('default2');
        expectTypeOf(result.field1).toEqualTypeOf<string>();
        expectTypeOf(result.field2).toEqualTypeOf<string>();
        expectTypeOf(result).not.toBeAny();
      });

      it('should handle multiple prefilled fields of same type', async () => {
        const partial = {
          name: 'Custom Name',
          description: 'Custom Description',
        };

        const result = await promptModule(
          [
            {
              name: 'name',
              type: 'stub',
              message: 'Name',
              answer: 'Default Name',
            },
            {
              name: 'description',
              type: 'stub',
              message: 'Description',
              answer: 'Default Description',
            },
            {
              name: 'email',
              type: 'stub',
              message: 'Email',
              answer: 'default@example.com',
            },
          ],
          partial,
        );

        expect(result.name).toEqual('Custom Name');
        expect(result.description).toEqual('Custom Description');
        expect(result.email).toEqual('default@example.com');
        expectTypeOf(result.name).toEqualTypeOf<string>();
        expectTypeOf(result.description).toEqualTypeOf<string>();
        expectTypeOf(result).not.toBeAny();
      });
    });
  });

  describe('nested answers', () => {
    it('should not write nested answers into the value of an earlier answer', async () => {
      const server = { hosts: [{ name: 'eu' }] };

      const answers = await promptModule([
        { type: 'stub', name: 'server', message: 'message', filter: () => server },
        { type: 'stub', name: 'server.hosts.0.port', message: 'message', answer: '80' },
      ]);

      expect(answers).toEqual({ server: { hosts: [{ name: 'eu', port: '80' }] } });
      expect(server).toEqual({ hosts: [{ name: 'eu' }] });
    });
  });

  describe('#registerPrompt()', () => {
    it('register new prompt types', async () => {
      class FakePrompt {
        constructor(
          question: { type: 'stub'; name: string; message: string },
          _rl: InquirerReadline,
          answers: Answers,
        ) {
          expect(question).toEqual({
            type: 'stub2',
            name: 'foo',
            message: 'message',
          });
          expect(answers).toEqual({ extra: 'bar' });
        }

        run() {
          return Promise.resolve('bar');
        }

        close() {}
      }

      const localPromptModule = createTestPromptModule();
      localPromptModule.registerPrompt('stub2', FakePrompt);

      const answers = await localPromptModule([
        { type: 'stub', name: 'extra', message: 'message' },
        { type: 'stub2', name: 'foo', message: 'message' },
      ]);
      expect(answers).toEqual({ extra: 'bar', foo: 'bar' });
    });

    it('should not end the caller-provided output stream', async () => {
      const output = new stream.PassThrough();
      const localPromptModule = createTestPromptModule({ output });
      localPromptModule.registerPrompt('stub', StubPrompt);

      const answers = await localPromptModule([
        { type: 'stub', name: 'q1', message: 'message' },
        { type: 'stub', name: 'q2', message: 'message' },
      ]);

      expect(answers).toEqual({ q1: 'bar', q2: 'bar' });
      expect(output.writableEnded).toBe(false);
      expect(getEventListeners(output, 'drain')).toHaveLength(0);
    });
  });

  describe('#restoreDefaultPrompts()', () => {
    it('restore default prompts', () => {
      class StubPrompt {
        run = vi.fn(() => Promise.resolve('bar'));

        close() {}
      }

      const ConfirmPrompt = inquirer.prompt.prompts['confirm'];
      inquirer.registerPrompt('confirm', StubPrompt);
      inquirer.restoreDefaultPrompts();
      expect(ConfirmPrompt).toEqual(inquirer.prompt.prompts['confirm']);
    });
  });
});

describe('AbortSignal support', () => {
  it('throws on aborted signal', async () => {
    const localPrompt = createTestPromptModule({
      signal: AbortSignal.abort(),
    });
    localPrompt.registerPrompt('stub', StubEventuallyFailingPrompt);

    const promise = localPrompt({
      type: 'stub',
      name: 'q1',
      message: 'message',
    });
    await expect(promise).rejects.toThrow(AbortPromptError);
  });

  it('legacy prompts can be aborted by module signal', async () => {
    const abortController = new AbortController();
    const localPrompt = createTestPromptModule({
      signal: abortController.signal,
    });
    localPrompt.registerPrompt('stub', StubEventuallyFailingPrompt);

    const promise = localPrompt({
      type: 'stub',
      name: 'q1',
      message: 'message',
    });
    setTimeout(() => abortController.abort(), 0);
    await expect(promise).rejects.toThrow(AbortPromptError);
  });

  it('modern prompts can be aborted by module signal', async () => {
    const abortController = new AbortController();
    const localPrompt = createTestPromptModule({
      signal: abortController.signal,
    });
    localPrompt.registerPrompt(
      'stub',
      createPrompt(() => 'dummy prompt'),
    );

    const promise = localPrompt({
      type: 'stub',
      name: 'q1',
      message: 'message',
    });
    abortController.abort();
    await expect(promise).rejects.toThrow(AbortPromptError);
  });

  it('modern prompts can be aborted using ui.close()', async () => {
    const localPrompt = createTestPromptModule();
    localPrompt.registerPrompt(
      'stub',
      createPrompt(() => 'dummy prompt'),
    );

    const promise = localPrompt({
      type: 'stub',
      name: 'q1',
      message: 'message',
    });
    promise.ui.close();
    await expect(promise).rejects.toThrow(AbortPromptError);
  });

  it('displayed skipped questions can be aborted by module signal', async () => {
    const abortController = new AbortController();
    const localPrompt = createTestPromptModule({
      signal: abortController.signal,
    });

    const promise = localPrompt({
      type: 'input',
      name: 'q1',
      message: 'message',
      default() {
        abortController.abort('cancelled');
        return 'foo';
      },
      when: { ask: false, display: true },
    });

    await expect(promise).rejects.toMatchObject({
      name: 'AbortPromptError',
      cause: 'cancelled',
    });
    expect(await screen.getFullOutput()).toBe('');
  });
});

describe('Non-TTY checks', () => {
  let original: boolean;

  beforeEach(() => {
    original = process.stdin.isTTY;
    process.stdin.isTTY = false;
  });

  afterEach(() => {
    process.stdin.isTTY = original;
  });

  it('Throw an exception when run in non-tty', async () => {
    const localPrompt = createTestPromptModule({
      skipTTYChecks: false,
    });

    const promise = localPrompt([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
    ]);
    await expect(promise).rejects.toHaveProperty('isTtyError', true);
  });

  it("Don't throw an exception when run in non-tty by default ", async () => {
    const localPrompt = createTestPromptModule();

    await localPrompt([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
      {
        type: 'stub',
        name: 'q2',
        message: 'message',
      },
    ]);
  });

  it("Don't throw an exception when run in non-tty and skipTTYChecks is true ", async () => {
    const localPrompt = createTestPromptModule({
      skipTTYChecks: true,
    });

    await localPrompt([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
      {
        type: 'stub',
        name: 'q2',
        message: 'message',
      },
    ]);
  });

  it("Don't throw an exception when run in non-tty and custom input is provided async ", async () => {
    const localPrompt = createTestPromptModule({
      input: new stream.Readable({
        // We must have a default read implementation
        // for this to work, if not it will error out
        // with the following error message during testing
        // Uncaught Error [ERR_METHOD_NOT_IMPLEMENTED]: The _read() method is not implemented
        read() {},
      }),
    });

    await localPrompt([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
      {
        type: 'stub',
        name: 'q2',
        message: 'message',
      },
    ]);
  });

  it('Throw an exception when run in non-tty and custom input is provided with skipTTYChecks: false', async () => {
    const localPrompt = createTestPromptModule({
      input: new stream.Readable(),
      skipTTYChecks: false,
    });

    const promise = localPrompt([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
    ]);
    await expect(promise).rejects.toHaveProperty('isTtyError', true);
  });

  it.skipIf(
    os.type() === 'Windows_NT' || process.env['GITHUB_ACTIONS'] || !process.stdout.isTTY,
  )('No exception when using tty other than process.stdin', async () => {
    const input = new tty.ReadStream(fs.openSync('/dev/tty', 'r+'));

    // Uses manually opened tty as input instead of process.stdin
    const localPrompt = createTestPromptModule({
      input,
      skipTTYChecks: false,
    });

    const promise = localPrompt([
      {
        type: 'stub',
        name: 'q1',
        message: 'message',
      },
    ]);

    // Release the input tty socket
    input.unref();

    await expect(promise).resolves.toEqual({ q1: 'bar' });
  });
});

describe('listener and subscription cleanup', () => {
  it('cleans up process exit and abort listeners when a legacy prompt constructor throws', async () => {
    const controller = new AbortController();
    const localPrompt = inquirer.createPromptModule<TestQuestions>({
      input: new stream.PassThrough(),
      output: new stream.PassThrough(),
      signal: controller.signal,
    });

    class ThrowingCtorPrompt {
      constructor() {
        throw new Error('constructor failed');
      }
      run() {
        return Promise.resolve('never');
      }
    }

    localPrompt.registerPrompt('failing', ThrowingCtorPrompt);

    const exitBefore = process.listenerCount('exit');
    const abortBefore = getEventListeners(controller.signal, 'abort').length;

    await expect(
      localPrompt([{ type: 'failing', name: 'a', message: 'Q' }]),
    ).rejects.toThrow('constructor failed');

    expect(process.listenerCount('exit')).toBe(exitBefore);
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(abortBefore);
  });

  it('cleans up process exit and abort listeners when a legacy prompt run() throws synchronously', async () => {
    const controller = new AbortController();
    const localPrompt = inquirer.createPromptModule<TestQuestions>({
      input: new stream.PassThrough(),
      output: new stream.PassThrough(),
      signal: controller.signal,
    });

    class ThrowingRunPrompt {
      run(): Promise<string> {
        throw new Error('sync run failed');
      }
    }

    localPrompt.registerPrompt('failing', ThrowingRunPrompt);

    const exitBefore = process.listenerCount('exit');
    const abortBefore = getEventListeners(controller.signal, 'abort').length;

    await expect(
      localPrompt([{ type: 'failing', name: 'a', message: 'Q' }]),
    ).rejects.toThrow('sync run failed');

    expect(process.listenerCount('exit')).toBe(exitBefore);
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(abortBefore);
  });

  it('cleans up module AbortSignal listeners when a prompt function throws synchronously', async () => {
    const controller = new AbortController();
    const localPrompt = inquirer.createPromptModule<TestQuestions>({
      signal: controller.signal,
    });

    localPrompt.registerPrompt('failing', () => {
      throw new Error('sync prompt failed');
    });

    const abortBefore = getEventListeners(controller.signal, 'abort').length;

    await expect(
      localPrompt([{ type: 'failing', name: 'a', message: 'Q' }]),
    ).rejects.toThrow('sync prompt failed');

    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(abortBefore);
  });

  it('unsubscribes from observable question sources upon synchronous and asynchronous completion', async () => {
    const localPrompt = inquirer.createPromptModule<TestQuestions>();
    localPrompt.registerPrompt('stub', () => Promise.resolve('ok'));

    let syncUnsubscribed = 0;
    const syncSource: Observable<Question<Answers>> = {
      subscribe(observerOrNext) {
        const obs =
          typeof observerOrNext === 'function'
            ? { next: observerOrNext }
            : (observerOrNext ?? {});
        obs.next?.({ type: 'stub', name: 'a', message: 'Q1' });
        obs.complete?.();
        return {
          unsubscribe() {
            syncUnsubscribed++;
          },
        };
      },
    };

    await expect(localPrompt(syncSource)).resolves.toEqual({ a: 'ok' });
    expect(syncUnsubscribed).toBe(1);

    let asyncUnsubscribed = 0;
    const asyncSource: Observable<Question<Answers>> = {
      subscribe(observerOrNext) {
        const obs =
          typeof observerOrNext === 'function'
            ? { next: observerOrNext }
            : (observerOrNext ?? {});
        queueMicrotask(() => {
          obs.next?.({ type: 'stub', name: 'b', message: 'Q2' });
          obs.complete?.();
        });
        return {
          unsubscribe() {
            asyncUnsubscribed++;
          },
        };
      },
    };

    await expect(localPrompt(asyncSource)).resolves.toEqual({ b: 'ok' });
    expect(asyncUnsubscribed).toBe(1);
  });
});

describe('set utility function tests', () => {
  /* oxlint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */

  it('Should set an objects property when provided a path and a value', () => {
    const obj: any = {};
    const path = 'a.b';
    const value = 'c';

    _.set(obj, path, value);

    expect(obj.a.b).toBe('c');
  });

  it('Should set an objects property when provided a path and an array value', () => {
    const obj: any = {};
    const path = 'a.b';
    const value = ['c', 'd'];

    _.set(obj, path, value);

    expect(obj.a.b[0]).toBe('c');
    expect(obj.a.b[1]).toBe('d');
  });

  it('Should replace a boolean with an object when a path is provided that overrides that boolean', () => {
    const obj: any = { a: true };
    const path = 'a.b';
    const value = 'c';

    _.set(obj, path, value);

    expect(obj.a.b).toBe('c');
  });

  it('Should replace a string with an object when a path is provided that overrides that string', () => {
    const obj: any = { a: 'test' };
    const path = 'a.b';
    const value = 'c';

    _.set(obj, path, value);

    expect(obj.a.b).toBe('c');
  });

  it('Should not mutate the objects it walks through', () => {
    const nested = { c: 1 };
    const obj: any = { a: { b: nested } };

    _.set(obj, 'a.b.c', 2);

    expect(obj.a.b.c).toBe(2);
    expect(nested.c).toBe(1);
  });

  it('Should write through a class instance in place', () => {
    class Store {
      port = 80;
    }
    const store = new Store();
    const obj: any = { a: { store } };

    _.set(obj, 'a.store.port', 443);

    expect(obj.a.store).toBe(store);
    expect(store.port).toBe(443);
  });

  it('Should store a __proto__ path as an own property without polluting Object.prototype', () => {
    const obj: any = {};

    _.set(obj, '__proto__.polluted', 'x');

    expect(Object.hasOwn(obj, '__proto__')).toBe(true);
    expect(obj.__proto__).toEqual({ polluted: 'x' });
    const probe: any = {};
    expect(probe.polluted).toBeUndefined();
  });

  it('Should store a constructor answer as an own property', () => {
    const obj: any = {};

    _.set(obj, 'constructor', 'c');

    expect(Object.hasOwn(obj, 'constructor')).toBe(true);
    expect(obj.constructor).toBe('c');
  });

  it('Should not write through an inherited container', () => {
    class Holder {
      declare cache: Map<string, unknown>;
    }
    const shared = new Map<string, unknown>();
    Holder.prototype.cache = shared;
    const obj: any = { a: new Holder() };

    _.set(obj, 'a.cache.x', 1);

    expect(Object.hasOwn(obj.a, 'cache')).toBe(true);
    expect(obj.a.cache).toEqual({ x: 1 });
    expect(shared).not.toHaveProperty('x');
  });

  it('Should not let a __proto__ segment overwrite a sibling answer', () => {
    const obj: any = { a: { b: 1 } };

    _.set(obj, 'a.__proto__.b', 2);

    expect(obj.a.b).toBe(1);
    expect(obj.a.__proto__).toEqual({ b: 2 });
  });

  it('Should replace null with an object when a path is provided that overrides that null', () => {
    const obj: any = { a: null };
    const path = 'a.b';
    const value = 'c';

    _.set(obj, path, value);

    expect(obj.a.b).toBe('c');
  });

  /* oxlint-enable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
});
