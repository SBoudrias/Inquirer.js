import { useState } from './use-state.ts';
import { useEffect } from './use-effect.ts';
import { useMemo } from './use-memo.ts';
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
  const [tick, setTick] = useState<number>();
  const { prefix, spinner } = useMemo(
    () => (theme === undefined ? defaultTheme : makeTheme(theme)),
    [theme],
  );

  // Delay only the start of loading. Changing the spinner should not hide it
  // for another 300ms or leave a timer cycling through the old frames.
  useEffect((): void | (() => unknown) => {
    if (status !== 'loading') {
      setTick(undefined);
      return;
    }
    const delay = setTimeout(() => setTick(0), 300);
    return () => clearTimeout(delay);
  }, [status]);

  const { frames, interval } = spinner;
  const spinning = status === 'loading' && tick !== undefined;
  useEffect((): void | (() => unknown) => {
    if (!spinning || frames.length < 2) return;
    let next = 0;
    const timer = setInterval(() => {
      setTick(next);
      next = (next + 1) % frames.length;
    }, interval);
    return () => clearInterval(timer);
  }, [spinning, interval, frames.length]);

  if (spinning && frames.length > 0) {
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
