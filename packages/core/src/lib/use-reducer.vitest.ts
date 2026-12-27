import { describe, expect, it } from 'vitest';
import { render } from '@inquirer/testing';
import { createPrompt, isEnterKey, useKeypress, useReducer } from '../index.ts';

type CounterState = { count: number; label: string };

type CounterAction =
  | { type: 'add'; step: number }
  | { type: 'relabel'; label: string }
  | { type: 'noop' };

// `dispatches` collects the dispatch returned by each render, `renders` what
// each render displayed: a render that the reducer left unchanged is skipped,
// so `renders` doubles as a render counter.
function makePrompt(renders: string[], dispatches?: Array<(a: CounterAction) => void>) {
  return createPrompt<number, { label: string }>((config, done) => {
    // Changes on every render: the reducer reads it to prove it is the
    // current render's closure, not the one created on mount.
    const renderStep = renders.length + 1;

    const [state, dispatch] = useReducer<CounterState, CounterAction>(
      (state, action) => {
        switch (action.type) {
          case 'add':
            return { ...state, count: state.count + action.step };
          case 'relabel':
            return { ...state, label: action.label };
          case 'noop':
            return state;
          default:
            return state;
        }
      },
      { count: 0, label: config.label },
    );
    dispatches?.push(dispatch);
    renders.push(`${state.count}:${state.label}`);

    useKeypress((key, rl) => {
      if (isEnterKey(key)) {
        done(state.count);
      } else if (key.name === 'a') {
        dispatch({ type: 'add', step: renderStep });
      } else if (key.name === 'b') {
        dispatch({ type: 'noop' });
      } else if (key.name === 'c') {
        // Dispatch from an async continuation, outside the keypress batch.
        void Promise.resolve().then(() => dispatch({ type: 'relabel', label: rl.line }));
      } else {
        dispatch({ type: 'relabel', label: rl.line });
      }
    });

    return `${state.count}:${state.label}`;
  });
}

describe('useReducer', () => {
  it('folds dispatched actions into the state and skips a render left unchanged', async () => {
    const renders: string[] = [];
    const { answer, events, getScreen } = await render(makePrompt(renders), {
      label: 'x',
    });

    expect(getScreen()).toBe('0:x');
    expect(renders).toEqual(['0:x']);

    events.keypress('a');
    expect(getScreen()).toBe('1:x');
    expect(renders).toEqual(['0:x', '1:x']);

    // The reducer returns the same state: no render.
    events.keypress('b');
    expect(renders).toEqual(['0:x', '1:x']);

    events.keypress('enter');
    await expect(answer).resolves.toBe(1);
  });

  it('reads the reducer of the latest render and returns a stable dispatch', async () => {
    const renders: string[] = [];
    const dispatches: Array<(a: CounterAction) => void> = [];
    const { answer, events, getScreen } = await render(makePrompt(renders, dispatches), {
      label: 'x',
    });

    // First render: step 1. The render it triggers sees step 2, then step 3.
    events.keypress('a');
    expect(getScreen()).toBe('1:x');
    events.keypress('a');
    expect(getScreen()).toBe('3:x');

    expect(dispatches.length).toBe(3);
    for (const dispatch of dispatches) {
      expect(dispatch).toBe(dispatches[0]);
    }

    events.keypress('enter');
    await expect(answer).resolves.toBe(3);
  });

  it('dispatches from an async continuation', async () => {
    const renders: string[] = [];
    const { answer, events, getScreen, nextRender } = await render(makePrompt(renders), {
      label: 'x',
    });

    events.keypress('c');
    await nextRender();
    expect(getScreen()).toBe('0:c');

    events.keypress('enter');
    await expect(answer).resolves.toBe(0);
  });
});
