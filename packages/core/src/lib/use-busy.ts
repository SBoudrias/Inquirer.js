import { useRef } from './use-ref.ts';
import { useEffect } from './use-effect.ts';
import { terminal } from './hook-engine.ts';

/**
 * While `busy`, the prompt takes no key: none of its `useKeypress` handlers
 * runs, and readline gets no key, so its line stays as it is. Only the ways
 * out still reach readline: Ctrl+C and Ctrl+Z, and on an empty line the keys
 * that end the input (Ctrl+D). Several calls in a prompt: it is busy while
 * any of them says so. It draws nothing; `usePrefix` shows the spinner.
 */
export function useBusy(busy: boolean): void {
  // Each key renders before the next key of its chunk is dispatched, so the
  // value of the last render is the one the next key meets.
  const current = useRef(busy);
  current.current = busy;

  useEffect(() => terminal().busyWhile(() => current.current), []);
}
