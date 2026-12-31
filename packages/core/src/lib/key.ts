import { ValidationError } from './errors.ts';

export type KeypressEvent = {
  name: string;
  ctrl: boolean;
  shift: boolean;
};

export type Keybinding = 'emacs' | 'vim';

type KeySpec = { name: string; ctrl?: boolean; shift?: boolean };

const keybindings = ['emacs', 'vim'] as const satisfies ReadonlyArray<Keybinding>;
const keybindingLookup: ReadonlySet<string> = new Set(keybindings);

function isKeybinding(value: string): value is Keybinding {
  return keybindingLookup.has(value);
}

export function getDefaultKeybindings(): ReadonlyArray<Keybinding> {
  const env = process.env['INQUIRER_KEYBINDINGS'];
  if (!env) return [];

  return Array.from(
    new Set(
      env
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(isKeybinding),
    ),
  );
}

// How `formatKey` prints a named key. The parser reads these back, so a
// printed label parses to the key it came from.
const glyphs: ReadonlyMap<string, string> = new Map([
  ['enter', '⏎'],
  ['up', '↑'],
  ['down', '↓'],
  ['left', '←'],
  ['right', '→'],
]);

// Other spellings of a key name, folded to the one the matcher compares:
// readline reports Enter as `enter` or `return`, and the glyphs read back as
// the names they print.
const nameAliases: ReadonlyMap<string, string> = new Map([
  ['return', 'enter'],
  [' ', 'space'],
  ...[...glyphs].map(([name, glyph]): [string, string] => [glyph, name]),
]);

const modifiers: ReadonlyMap<string, 'ctrl' | 'shift'> = new Map([
  ['ctrl', 'ctrl'],
  ['control', 'ctrl'],
  ['shift', 'shift'],
]);

// The terminal sends these ctrl chords as another key's byte, so no keypress
// can ever be the chord they name.
const unreachableChords: ReadonlyMap<string, string> = new Map([
  ['i', 'the terminal sends the same byte as tab'],
  ['j', 'the terminal sends the same byte as enter'],
  ['m', 'the terminal sends the same byte as enter'],
  ['h', 'the terminal sends the same byte as backspace'],
  ['space', 'the terminal sends a NUL byte, which readline reports as ctrl+`'],
]);

function formatSpec(spec: Required<KeySpec>): string {
  // readline reports `A` as `{ name: 'a', shift: true }`: shift prints as the
  // capital on a letter, and as `shift+` on a named key.
  const shiftedLetter = spec.shift && /^[a-z]$/.test(spec.name);
  const parts: string[] = [];
  if (spec.ctrl) parts.push('ctrl');
  if (spec.shift && !shiftedLetter) parts.push('shift');
  parts.push(
    shiftedLetter ? spec.name.toUpperCase() : (glyphs.get(spec.name) ?? spec.name),
  );
  return parts.join('+');
}

// One spelling per key, with both modifiers explicit: a capital is its
// lowercase name with shift, and an alias is the name it stands for. A key no
// keypress can deliver as a shortcut throws.
function toSpec(name: string, ctrl?: boolean, shift?: boolean): Required<KeySpec> {
  const capital = /^[A-Z]$/.test(name);
  const spec = {
    name: capital ? name.toLowerCase() : (nameAliases.get(name) ?? name),
    ctrl: ctrl === true,
    shift: (capital ? (shift ?? true) : shift) === true,
  };
  let reason = spec.ctrl ? unreachableChords.get(spec.name) : undefined;
  // A prompt reads Enter to submit, so only enter with ctrl or shift is free.
  if (spec.name === 'enter' && !spec.ctrl && !spec.shift) {
    reason = 'the prompt reads enter to submit';
  }
  if (reason !== undefined) {
    throw new ValidationError(
      `[@inquirer/core] "${formatSpec(spec)}" can never fire as a shortcut: ${reason}.`,
    );
  }
  return spec;
}

function parseKeyString(source: string): Required<KeySpec> {
  if (source === '') {
    throw new ValidationError('[@inquirer/core] A shortcut cannot be an empty string.');
  }
  // `+` joins a chord, so a trailing `+` after one is the plus key: `+`,
  // `ctrl++`, `ctrl+shift++`. `++` has no modifier before its plus.
  let chord: string[];
  let name: string;
  if (source === '+') {
    chord = [];
    name = '+';
  } else if (source.length > 2 && source.endsWith('++')) {
    chord = source.slice(0, -2).split('+');
    name = '+';
  } else {
    chord = source.split('+');
    name = chord.pop() ?? '';
  }

  let ctrl: boolean | undefined;
  let shift: boolean | undefined;
  for (const modifier of chord) {
    const parsed = modifiers.get(modifier);
    if (parsed === undefined) {
      throw new ValidationError(
        `[@inquirer/core] Unknown modifier "${modifier}" in the shortcut "${source}": use ctrl or shift.`,
      );
    }
    if (parsed === 'ctrl') ctrl = true;
    else shift = true;
  }

  if (name === '') {
    throw new ValidationError(
      `[@inquirer/core] The shortcut "${source}" names no key after its modifiers.`,
    );
  }
  return toSpec(name, ctrl, shift);
}

function normalizeSpec(input: KeySpec | string): Required<KeySpec> {
  if (typeof input === 'string') return parseKeyString(input);
  if (typeof input.name !== 'string' || input.name === '') {
    throw new ValidationError('[@inquirer/core] A shortcut must name a key.');
  }
  return toSpec(input.name, input.ctrl, input.shift);
}

// A flag a hand-made event leaves undefined reads as not held.
function isHeld(flag: boolean | undefined): boolean {
  return flag === true;
}

// Both modifiers are strict: holding one changes the key the terminal sends,
// so `a` must not fire on `A` or `ctrl+a`.
function specMatches(key: KeypressEvent, spec: Required<KeySpec>): boolean {
  return (
    (nameAliases.get(key.name) ?? key.name) === spec.name &&
    isHeld(key.ctrl) === spec.ctrl &&
    isHeld(key.shift) === spec.shift
  );
}

/**
 * Whether a keypress is the one a spec describes.
 *
 * A spec is `{ name, ctrl?, shift? }` (`name` is readline's `key.name`:
 * `'a'`, `'tab'`, `'up'`; an omitted modifier must not be held) or its
 * user-facing string (`'a'`, `'ctrl+t'`, `'↑'`). `null`/`undefined` never
 * match: a shortcut the user turned off.
 */
export function matchKeypress(
  key: KeypressEvent,
  spec: { name: string; ctrl?: boolean; shift?: boolean } | string | null | undefined,
): boolean {
  if (spec == null) return false;
  return specMatches(key, normalizeSpec(spec));
}

/**
 * The label a help line prints for a spec: `'ctrl+t'`, `'↑'`, `'shift+tab'`,
 * `'A'`. The label is itself a spec that matches the same keypresses.
 */
export function formatKey(
  spec: { name: string; ctrl?: boolean; shift?: boolean } | string,
): string {
  return formatSpec(normalizeSpec(spec));
}

// Each helper below is `matchKeypress` on its key, so both modifiers are
// strict: `isTabKey()` matches tab, not `shift+tab`.

/**
 * Whether the key moves up: the up arrow, plus vim's `k` and emacs' `ctrl+p`
 * when `keybindings` holds them.
 */
export const isUpKey = (
  key: KeypressEvent,
  keybindings: ReadonlyArray<Keybinding> = [],
): boolean =>
  matchKeypress(key, 'up') ||
  // Vim keybinding: hjkl keys map to left/down/up/right
  (keybindings.includes('vim') && matchKeypress(key, 'k')) ||
  // Emacs keybinding: Ctrl+P means "previous" and Ctrl+N "next"
  (keybindings.includes('emacs') && matchKeypress(key, 'ctrl+p'));

/**
 * Whether the key moves down: the down arrow, plus vim's `j` and emacs'
 * `ctrl+n` when `keybindings` holds them.
 */
export const isDownKey = (
  key: KeypressEvent,
  keybindings: ReadonlyArray<Keybinding> = [],
): boolean =>
  matchKeypress(key, 'down') ||
  (keybindings.includes('vim') && matchKeypress(key, 'j')) ||
  (keybindings.includes('emacs') && matchKeypress(key, 'ctrl+n'));

/** Whether the key is `space`. */
export const isSpaceKey = (key: KeypressEvent): boolean =>
  matchKeypress(key, { name: 'space' });

/** Whether the key is `backspace`. */
export const isBackspaceKey = (key: KeypressEvent): boolean =>
  matchKeypress(key, { name: 'backspace' });

/** Whether the key is `tab`. */
export const isTabKey = (key: KeypressEvent): boolean =>
  matchKeypress(key, { name: 'tab' });

/** Whether the key is a digit: `0` to `9`. */
export const isNumberKey = (key: KeypressEvent): boolean =>
  '1234567890'.split('').some((name) => matchKeypress(key, { name }));

/**
 * Whether the key submits: `enter`, which readline also reports as `return`.
 * `matchKeypress` refuses a plain enter spec (no shortcut can take it), so
 * this reads the key directly.
 */
export const isEnterKey = (key: KeypressEvent): boolean =>
  specMatches(key, { name: 'enter', ctrl: false, shift: false });

/** Whether shift was held with the key. */
export const isShiftKey = (key: KeypressEvent): boolean => key.shift;
