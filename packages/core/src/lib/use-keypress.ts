import { AsyncResource } from 'node:async_hooks';
import type { InquirerReadline } from '@inquirer/type';
import type { CancelableKeypressEvent, Keypress } from './key-dispatch.ts';
import { useRef } from './use-ref.ts';
import { useState } from './use-state.ts';
import { useEffect } from './use-effect.ts';
import { keyDispatch, withUpdates } from './hook-engine.ts';

/**
 * Run `userHandler` on every key, before readline edits its line with it.
 * `event.preventDefault()` keeps the key from readline; it must come before the
 * handler uses `rl` or awaits, since readline gets the key at that point.
 */
export function useKeypress(
  userHandler: (
    event: CancelableKeypressEvent,
    rl: InquirerReadline,
  ) => void | Promise<void>,
): void {
  const signal = useRef(userHandler);
  signal.current = userHandler;

  // An error thrown by the handler (or by the promise it returns) can't reach
  // the caller of the prompt from inside an event listener. Store it, and
  // re-throw it during the next render, where the prompt rejects with it.
  const [failure, setFailure] = useState<{ error: unknown } | undefined>(undefined);
  if (failure) throw failure.error;

  useEffect(() => {
    let ignore = false;
    const fail = (error: unknown) => {
      // The cleanup also runs while the prompt is pending: piped stdin ending
      // closes the readline. Writing to it then throws ERR_USE_AFTER_CLOSE,
      // which is expected - drop it, and only it.
      const isClosedReadlineError =
        error instanceof Error && 'code' in error && error.code === 'ERR_USE_AFTER_CLOSE';
      if (ignore && isClosedReadlineError) return;
      setFailure({ error });
    };
    const handler = AsyncResource.bind(({ event, rl, applyEdit }: Keypress) => {
      if (ignore) return;
      withUpdates(() => {
        try {
          const result = signal.current(event, rl);
          if (result != null && typeof result.then === 'function') {
            Promise.resolve(result).catch(fail);
          }
          // The handler's synchronous part is over: readline gets the key now,
          // before the batched render reads the line.
          applyEdit();
        } catch (error: unknown) {
          fail(error);
        }
      });
    });

    const remove = keyDispatch().add(handler);
    return () => {
      ignore = true;
      remove();
    };
  }, []);
}
