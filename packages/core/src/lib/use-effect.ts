import { depsEqual, effectScheduler, getHookStore } from './hook-engine.ts';
import type { InquirerReadline } from '@inquirer/type';

export function useEffect(
  cb: (rl: InquirerReadline) => void | (() => void),
  depArray: ReadonlyArray<unknown>,
): void {
  const store = getHookStore();
  const index = store.nextIndex();

  const oldDeps = index < store.hooks.length ? store.hooks[index] : undefined;
  if (!Array.isArray(oldDeps) || !depsEqual(oldDeps, depArray)) {
    effectScheduler.queue(index, cb);
  }
  store.hooks[index] = depArray;
}
