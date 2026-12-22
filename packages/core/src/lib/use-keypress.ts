import { AsyncResource } from 'node:async_hooks';
import type { InquirerReadline } from '@inquirer/type';
import type { KeypressEvent } from './key.ts';
import { useRef } from './use-ref.ts';
import { useState } from './use-state.ts';
import { useEffect } from './use-effect.ts';
import { withUpdates } from './hook-engine.ts';

export function useKeypress(
  userHandler: (event: KeypressEvent, rl: InquirerReadline) => void | Promise<void>,
): void {
  const signal = useRef(userHandler);
  signal.current = userHandler;

  // An error thrown by the handler (or by the promise it returns) can't reach
  // the caller of the prompt from inside an event listener. Store it, and
  // re-throw it during the next render, where the prompt rejects with it.
  const [failure, setFailure] = useState<{ error: unknown } | undefined>(undefined);
  if (failure) throw failure.error;

  useEffect((rl) => {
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
    const handler = AsyncResource.bind((_input: string, event: KeypressEvent) => {
      if (ignore) return;
      withUpdates(() => {
        try {
          const result = signal.current(event, rl);
          if (result != null && typeof result.then === 'function') {
            Promise.resolve(result).catch(fail);
          }
        } catch (error: unknown) {
          fail(error);
        }
      });
    });

    rl.input.on('keypress', handler);
    return () => {
      ignore = true;
      rl.input.removeListener('keypress', handler);
    };
  }, []);
}
