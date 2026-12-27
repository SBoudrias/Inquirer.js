import { useRef } from './use-ref.ts';
import { useState } from './use-state.ts';

type ReducerSlot<State, Action> = {
  reducer: (state: State, action: Action) => State;
  dispatch: ((action: Action) => void) | undefined;
};

function isFactory<State>(value: State | (() => State)): value is () => State {
  return typeof value === 'function';
}

/**
 * A state machine for a prompt: `reducer` folds each `dispatch` action into
 * the current state, and the returned `dispatch` is the only way to change it.
 *
 * Built on `useState`'s functional updater: the updater already reads the
 * latest state synchronously and skips the render when the reducer returns
 * the same reference, and its setter is bound to the prompt's async context
 * (`AsyncResource`), so a `dispatch` from a timer or a resolved promise works.
 *
 * `reducer` is read through a ref, so an inline closure over the current
 * render's props/theme is fine; `dispatch` is created once and stays stable.
 *
 * ```ts
 * const [state, dispatch] = useReducer(
 *   (state, action) => (action.type === 'submit' ? { status: 'done' } : state),
 *   { status: 'idle' },
 * );
 * ```
 */
export function useReducer<State, Action>(
  reducer: (state: State, action: Action) => State,
  initialState: State | (() => State),
): [State, (action: Action) => void] {
  const [state, setState] = useState<State>(() =>
    isFactory(initialState) ? initialState() : initialState,
  );

  const slot = useRef<ReducerSlot<State, Action>>({ reducer, dispatch: undefined });
  slot.current.reducer = reducer;
  slot.current.dispatch ??= (action: Action) => {
    setState((current) => slot.current.reducer(current, action));
  };

  return [state, slot.current.dispatch];
}
