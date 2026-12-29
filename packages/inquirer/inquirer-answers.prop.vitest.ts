import { expect } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { AbortPromptError } from '@inquirer/core';
import inquirer from './src/index.ts';
import type { StreamOptions } from './src/types.ts';

// The question engine's answers bookkeeping: every answer is written at its
// dotted path on top of the answers the caller prefilled, the caller's own
// objects are left alone, and a question is asked once. Ten of a month's
// fixes landed here (#2575, #2588, #2610, #2615, #2631, #2599, #2609, #2508,
// #2564, #2608), so the checks below compare against a model of the merge
// instead of a written-out case.

// What the engine hands to the prompt: the config with its getters resolved,
// so the message is always a string.
type StubQuestion = {
  type: 'stub';
  name: string;
  message: string;
  default?: string;
  answer: unknown;
};

// What a config can say: `message` may be a getter resolving to nothing (a
// JavaScript user leaving it out lands there too), and `default` may be absent.
type StubConfig = Omit<StubQuestion, 'message' | 'default'> & {
  message: string | (() => undefined);
  default?: string;
};

// A minimal prompt: it records that it ran and hands back the answer its
// config carries. Nothing about the terminal is involved, only the engine.
function createStubPromptModule(
  onRun: (question: StubQuestion) => void,
  opt?: StreamOptions,
) {
  const promptModule = inquirer.createPromptModule<{
    stub: { answer?: unknown; message?: string; default?: string };
  }>(opt);
  promptModule.registerPrompt('stub', (question: StubQuestion) => {
    onRun(question);
    return Promise.resolve(question.answer);
  });
  return promptModule;
}

// A value a path can walk into: the model keeps an existing container and
// makes a fresh object of anything else (null, a primitive).
function isContainer(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// The model: each answer is written at its dotted path, replacing a null or
// non-object container with an object and keeping what is already there.
function setPath(answers: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let container = answers;
  for (const [index, key] of keys.entries()) {
    if (index === keys.length - 1) {
      container[key] = value;
    } else {
      const child = container[key];
      const next: Record<string, unknown> = isContainer(child) ? child : {};
      container[key] = next;
      container = next;
    }
  }
}

function model(
  prefilled: Record<string, unknown>,
  asked: ReadonlyArray<{ name: string; answer: unknown }>,
): Record<string, unknown> {
  const answers = structuredClone(prefilled);
  for (const { name, answer } of asked) {
    setPath(answers, name, answer);
  }
  return answers;
}

// What a caller can have prefilled: nothing, an unrelated field, a null
// parent answer (#2575), and an object the caller still holds a reference to
// (#2588). Built from a tag, so every run gets a fresh object: a leaking run
// cannot poison the next one through the generator.
const prefilledArb = fc
  .constantFrom('empty', 'unrelated', 'nullParent', 'nested')
  .map((shape): Record<string, unknown> => {
    if (shape === 'unrelated') return { unrelated: 'kept' };
    if (shape === 'nullParent') return { db: null };
    if (shape === 'nested') return { user: { role: 'admin' } };
    return {};
  });

// Question names a config can use: plain, nested — through a null or a
// non-object container too — and Object.prototype members (#2610). No name is
// a prefix of another, so every question runs and only the merge rule and the
// skip-already-answered rule are exercised.
const nameArb = fc.constantFrom(
  'plain',
  'user.name',
  'db.host',
  'unrelated.deep',
  'server.hosts.0.80.port',
  'toString',
  'constructor',
  'valueOf',
);

const scenarioArb = fc.record({
  prefilled: prefilledArb,
  questions: fc.uniqueArray(
    fc.record({ name: nameArb, answer: fc.string({ maxLength: 3 }) }),
    { minLength: 1, maxLength: 4, selector: (question) => question.name },
  ),
});

const ran: string[] = [];
const promptModule = createStubPromptModule((question) => ran.push(question.name));

test.prop([scenarioArb], { numRuns: 40 })(
  'answers are the prefilled set with each answer at its dotted path, the prefilled object is untouched, and every question runs once',
  async ({ prefilled: shape, questions }) => {
    ran.length = 0;
    // The engine gets a copy the property owns, so a run that writes into it
    // cannot spoil the value fast-check keeps for shrinking.
    const prefilled = structuredClone(shape);
    const before = structuredClone(prefilled);
    const asked: StubQuestion[] = questions.map((question) => ({
      type: 'stub',
      name: question.name,
      message: 'message',
      answer: question.answer,
    }));

    const answers = await promptModule(asked, prefilled);

    // The answers object is the prefilled set with each answer written at its
    // dotted path — for plain names, nested paths and prototype members alike.
    expect(answers).toEqual(model(before, questions));
    // The caller's prefilled object, and every container inside it, is still
    // exactly what the caller passed in.
    expect(prefilled).toEqual(before);
    // Each question was asked, once, in order.
    expect(ran).toEqual(questions.map((question) => question.name));
  },
);

// Paths through names Object.prototype already answers for: writing an answer
// under them must make an own field of the answers, never a member of the
// shared prototype.
const prototypePathArb = fc.constantFrom(
  'toString',
  'constructor',
  'valueOf',
  'hasOwnProperty',
  '__proto__',
  'constructor.prototype.polluted',
  '__proto__.polluted',
  'toString.polluted',
);

const prototypeScenarioArb = fc.record({
  prefilled: prefilledArb,
  questions: fc.uniqueArray(
    fc.record({ name: prototypePathArb, answer: fc.string({ maxLength: 3 }) }),
    { minLength: 1, maxLength: 4, selector: (question) => question.name },
  ),
});

test.prop([prototypeScenarioArb], { numRuns: 30 })(
  'questions named after Object.prototype members leave Object.prototype as it was',
  async ({ prefilled, questions }) => {
    const before = Object.getOwnPropertyNames(Object.prototype);
    const asked: StubQuestion[] = questions.map((question) => ({
      type: 'stub',
      name: question.name,
      message: 'message',
      answer: question.answer,
    }));

    await promptModule(asked, prefilled);

    expect(Object.getOwnPropertyNames(Object.prototype)).toEqual(before);
  },
);

// The question the prompt receives is the config the caller wrote: a message
// the caller left out becomes the question's name (#2599), and a config with
// no `default` does not gain one (#2631).
const wrappedArb = fc.record({
  name: nameArb,
  message: fc.oneof(
    fc.string({ maxLength: 3 }),
    // A `message` getter resolving to nothing, which the engine treats like a
    // message the caller left out.
    fc.constant((): undefined => undefined),
  ),
  default: fc.option(fc.string({ maxLength: 3 }), { nil: undefined }),
});

test.prop([wrappedArb], { numRuns: 30 })(
  'a message the caller left out becomes the question name, and an unset default stays absent',
  async ({ name, message, default: defaultValue }) => {
    let received: StubQuestion | undefined;
    const recordingModule = createStubPromptModule((question) => {
      received = question;
    });

    const config: StubConfig = {
      type: 'stub',
      name,
      answer: 'answer',
      message,
      ...(defaultValue === undefined ? {} : { default: defaultValue }),
    };
    await recordingModule([config], {});

    const expectedMessage = typeof message === 'string' ? message : `${name}:`;
    expect(received?.message).toBe(expectedMessage);
    expect(Object.hasOwn(received ?? {}, 'default')).toBe(defaultValue !== undefined);
  },
);

// Aborting while a question runs must stop the session before the next one
// starts (#2615, #2564): the answer already given is bookkept, the remaining
// questions are never asked, and the run rejects.
test.prop([fc.uniqueArray(nameArb, { minLength: 1, maxLength: 4 })], { numRuns: 30 })(
  'aborting during a question leaves the following questions unasked',
  async (names) => {
    const controller = new AbortController();
    const asked: string[] = [];
    const abortingModule = createStubPromptModule(
      (question) => {
        asked.push(question.name);
        // The user hits ctrl-c while the first question is on screen.
        controller.abort();
      },
      { signal: controller.signal },
    );

    const questionList: StubQuestion[] = names.map((name) => ({
      type: 'stub',
      name,
      message: 'message',
      answer: 'answer',
    }));

    await expect(abortingModule(questionList, {})).rejects.toThrow(AbortPromptError);
    expect(asked).toEqual(names.slice(0, 1));
  },
);
