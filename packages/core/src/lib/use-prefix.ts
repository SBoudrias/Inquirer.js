import { useState } from './use-state.ts';
import { useEffect } from './use-effect.ts';
import { useMemo } from './use-memo.ts';
import { useRef } from './use-ref.ts';
import { makeTheme } from './make-theme.ts';
import { defaultTheme } from './theme.ts';
import type { Theme, Status } from './theme.ts';

export function usePrefix({
  status = 'idle',
  theme,
}: {
  status?: Status;
  theme?: Theme;
}): string {
  const { prefix, spinner } = useMemo(
    () => (theme === undefined ? defaultTheme : makeTheme(theme)),
    [theme],
  );

  // The clock reads the latest spinner, so a new theme never restarts it.
  const spinnerRef = useRef(spinner);
  spinnerRef.current = spinner;
  // Ticks since the spinner appeared; `undefined` while it is hidden.
  const [tick, setTick] = useState<number>();

  useEffect((): void | (() => unknown) => {
    if (status !== 'loading') {
      setTick(undefined);
      return;
    }

    // A tick renders synchronously, so it can settle the prompt or end
    // `loading` before the chain arms its next timer.
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let count = -1;
    const next = () => {
      timer = setTimeout(() => {
        const latest = spinnerRef.current;
        if (latest.frames.length > 0) {
          count = (count + 1) % latest.frames.length;
          setTick(count);
        }
        if (active) next();
      }, spinnerRef.current.interval);
    };
    // Delay displaying the spinner by 300ms, to avoid flickering.
    timer = setTimeout(() => {
      setTick(0);
      if (active) next();
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [status]);

  const { frames } = spinner;
  if (status === 'loading' && tick !== undefined && frames.length > 0) {
    return frames[tick % frames.length]!;
  }

  // There's a delay before we show the loader. So we want to ignore `loading` here, and pass idle instead.
  const iconName = status === 'loading' ? 'idle' : status;
  if (typeof prefix === 'string') return prefix;
  // `status` is an open string type, so a caller can pass `toString` or
  // `__proto__`: the lookup only matches a prefix the theme declares.
  const icon = Object.hasOwn(prefix, iconName) ? prefix[iconName] : undefined;
  return icon ?? prefix['idle'];
}
