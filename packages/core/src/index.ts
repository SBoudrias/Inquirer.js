// The named-key helpers are deprecated in favour of `matchKeypress` and stay
// exported, deprecated, for existing code.
/* oxlint-disable typescript/no-deprecated */
export {
  isUpKey,
  isDownKey,
  isSpaceKey,
  isBackspaceKey,
  isTabKey,
  isNumberKey,
  isEnterKey,
  isShiftKey,
  matchKeypress,
  formatKey,
  type KeypressEvent,
  type Keybinding,
} from './lib/key.ts';
export * from './lib/errors.ts';
export { usePrefix } from './lib/use-prefix.ts';
export { useState } from './lib/use-state.ts';
export { useEffect } from './lib/use-effect.ts';
export { useMemo } from './lib/use-memo.ts';
export { useRef } from './lib/use-ref.ts';
export { useKeypress } from './lib/use-keypress.ts';
export { useAsyncSource } from './lib/use-async-source.ts';
export { makeTheme } from './lib/make-theme.ts';
export type { Theme, Status } from './lib/theme.ts';
export { createPrompt } from './lib/create-prompt.ts';
export { Separator } from './lib/Separator.ts';
