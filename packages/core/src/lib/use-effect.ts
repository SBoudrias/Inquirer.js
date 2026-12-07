import { depsEqual, effectScheduler, getPointer } from './hook-engine.ts';
import type { InquirerReadline } from '@inquirer/type';

export function useEffect(
  cb: (rl: InquirerReadline) => void | (() => void),
  depArray: ReadonlyArray<unknown>,
): void {
  const pointer = getPointer<ReadonlyArray<unknown>>();

  if (!pointer.initialized || !depsEqual(pointer.get(), depArray)) {
    effectScheduler.queue(pointer.index, cb);
  }
  pointer.set(depArray);
}
