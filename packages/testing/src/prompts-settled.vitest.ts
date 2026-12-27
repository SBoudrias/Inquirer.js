import { describe, expect, it, vi } from 'vitest';
import { inspect } from 'node:util';
import { createPrompt } from '@inquirer/core';
import input from '@inquirer/input';
import { assertPromptsSettled, render } from './index.ts';
import { countTrackedAnswers, trackPromptAnswer } from './prompts-settled.ts';

// Renders its message and waits: no keypress settles it, only its signal does.
const waitingPrompt = createPrompt<string, { message: string }>(
  (config) => config.message,
);

describe('assertPromptsSettled()', () => {
  it('reports a prompt the test left pending', async () => {
    const controller = new AbortController();
    const { answer } = await render(
      waitingPrompt,
      { message: 'Question?' },
      { signal: controller.signal },
    );

    expect(() => assertPromptsSettled()).toThrow(
      'a prompt rendered by render() was left unsettled at the end of the test — accept it or abort it (AbortController signal)',
    );

    // Settle it here so this test leaves nothing pending for the worker exit.
    controller.abort();
    await expect(answer).rejects.toThrow();
  });

  it('counts the prompts left pending, and forgets them once reported', async () => {
    const first = new AbortController();
    const one = await render(
      waitingPrompt,
      { message: 'One?' },
      { signal: first.signal },
    );
    const second = new AbortController();
    const two = await render(
      waitingPrompt,
      { message: 'Two?' },
      { signal: second.signal },
    );

    expect(() => assertPromptsSettled()).toThrow(/^2 prompts rendered by render\(\)/);
    expect(() => assertPromptsSettled()).not.toThrow();

    first.abort();
    second.abort();
    await expect(one.answer).rejects.toThrow();
    await expect(two.answer).rejects.toThrow();
  });

  it('passes once the answer settled', async () => {
    const { answer, events } = await render(input, { message: 'Your name' });
    events.type('ada');
    events.keypress('enter');
    await expect(answer).resolves.toBe('ada');

    expect(() => assertPromptsSettled()).not.toThrow();
  });

  it('reads pending promises whatever util.inspect prints around the state', () => {
    // Node 22 decorates promises with async_hooks symbols (the state then sits
    // on its own line), a prompt may attach its own properties, a subclass
    // prints its own name, and a user's util.inspect.defaultOptions can ask for
    // colors. None of that may hide a pending answer.
    class DerivedPromise<T> extends Promise<T> {}
    // Read the flag itself: `inspect.defaultOptions` is a mutable object, so
    // holding it would not keep the value it had before the test.
    const previousColors = inspect.defaultOptions.colors;
    const answers = [
      new Promise<never>(() => {}),
      Object.assign(new DerivedPromise<never>(() => {}), { cancel: () => {} }),
      Object.assign(new Promise<never>(() => {}), {
        [Symbol.for('prompt')]: true,
      }),
    ];

    try {
      inspect.defaultOptions.colors = true;
      for (const answer of answers) trackPromptAnswer(answer);

      expect(() => assertPromptsSettled()).toThrow(/^3 prompts rendered by render\(\)/);
    } finally {
      inspect.defaultOptions.colors = previousColors;
    }
  });

  it('does not count a settled promise whose value reads <pending>', async () => {
    const rejecting = Promise.reject(new Error('nope')).catch(() => '<pending>');
    trackPromptAnswer(Promise.resolve('<pending>'));
    trackPromptAnswer(Promise.resolve({ message: '<pending>' }));
    trackPromptAnswer(rejecting);
    // The catch handler runs in a microtask: awaiting it settles the answer.
    await rejecting;

    expect(() => assertPromptsSettled()).not.toThrow();
  });

  it('keeps only the answers still pending', async () => {
    trackPromptAnswer(Promise.resolve('settled'));
    expect(countTrackedAnswers()).toBe(1);

    // Tracking the next answer drops the one that settled since.
    trackPromptAnswer(Promise.resolve('settled too'));
    expect(countTrackedAnswers()).toBe(1);

    // …including when the next one is `render()`'s own.
    const controller = new AbortController();
    const { answer } = await render(
      waitingPrompt,
      { message: 'Question?' },
      { signal: controller.signal },
    );
    expect(countTrackedAnswers()).toBe(1);

    controller.abort();
    await expect(answer).rejects.toThrow();
    expect(() => assertPromptsSettled()).not.toThrow();
  });

  it('shares one list across module re-evaluations', async () => {
    // What `vi.resetModules()` does to a test file: the module runs again, and
    // the fresh copy must track into the list this file's copy reads —
    // otherwise the answers it records would never be reported.
    vi.resetModules();
    const reEvaluated = await import('./prompts-settled.ts');

    const controller = new AbortController();
    const { answer } = await render(
      waitingPrompt,
      { message: 'Question?' },
      { signal: controller.signal },
    );

    expect(reEvaluated.countTrackedAnswers()).toBe(1);
    expect(() => reEvaluated.assertPromptsSettled()).toThrow(/left unsettled/);

    controller.abort();
    await expect(answer).rejects.toThrow();
  });
});
