import { getHookStore, effectScheduler } from './hook-engine.ts';
import type { InquirerReadline } from '@inquirer/type';

export function useEffect(
  cb: (rl: InquirerReadline) => void | (() => void),
  depArray: ReadonlyArray<unknown>,
): void {
  const store = getHookStore();
  const { index } = store;

  const oldDeps = index < store.hooks.length ? store.hooks[index] : undefined;
  let hasChanged = !Array.isArray(oldDeps);
  if (Array.isArray(oldDeps)) {
    for (let i = 0; i < depArray.length; i++) {
      if (!Object.is(depArray[i], oldDeps[i])) {
        hasChanged = true;
        break;
      }
    }
  }

  if (hasChanged) {
    effectScheduler.queue(cb);
  }
  store.hooks[index] = depArray;
  store.index++;
}
