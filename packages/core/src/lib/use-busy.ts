import { useRef } from './use-ref.ts';
import { useEffect } from './use-effect.ts';
import { terminal } from './hook-engine.ts';

/**
 * While `busy`, the prompt takes no key: none of its `useKeypress` handlers
 * runs, and readline gets only the keys that interrupt or end the input, so
 * its line stays as it is. A prompt is busy while any of its calls says so.
 */
export function useBusy(busy: boolean): void {
  // Each key renders before the next key of its chunk is dispatched, so the
  // value of the last render is the one the next key meets.
  const current = useRef(busy);
  current.current = busy;

  useEffect(() => terminal().busyWhile(() => current.current), []);
}
