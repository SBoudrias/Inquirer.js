import { ValidationError } from './errors.ts';

export type KeypressEvent = {
  name: string;
  ctrl: boolean;
  shift: boolean;
};

export type Keybinding = 'emacs' | 'vim';

/**
 * A keystroke, as {@link matchKeypress} reads it: `{ name, ctrl?, shift? }`.
 * The exported functions spell this shape out in their signatures rather than
 * export a name for it; write the object inline, or name the type off the
 * signature (`NonNullable<Parameters<typeof matchKeypress>[1]>`, which is
 * this shape or its string form).
 */
type KeySpec = {
  /** readline's `key.name`: `'a'`, `'tab'`, `'enter'`, `'space'`, `'up'`. */
  name: string;
  /** `true` requires ctrl, omitted requires it is not held, `'any'` ignores it. */
  ctrl?: boolean | 'any';
  /** `true` requires shift, omitted or `'any'` leaves it unchecked. */
  shift?: boolean | 'any';
};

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

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

// How `formatKey` prints a named key. The parser reads these back, so a
// user-facing string is the same on the way in and on the way out.
const glyphs: ReadonlyMap<string, string> = new Map([
  ['enter', '⏎'],
  ['up', '↑'],
  ['down', '↓'],
  ['left', '←'],
  ['right', '→'],
]);

// readline's event names, folded to the one spelling specs and strings share:
// Enter arrives as `enter` or `return`, and a typed space as `space`. The
// printed glyphs read back to their names too, and that direction is built by
// reversing `glyphs`, so the two can never drift apart.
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

// readline decodes these chords to another key's byte, so a terminal can never
// deliver them as the chord they name: the parser refuses them, and says why.
const unreachableChords: ReadonlyMap<string, string> = new Map([
  ['i', 'the terminal sends the same byte as tab'],
  ['j', 'the terminal sends the same byte as enter'],
  ['m', 'the terminal sends the same byte as enter'],
  ['h', 'the terminal sends the same byte as backspace'],
  ['space', 'the terminal sends a NUL byte, which readline reports as ctrl+`'],
]);

const singleLetterRegex = /^[a-z]$/;
const shiftedLetterRegex = /^[A-Z]$/;

function canonicalName(name: string): string {
  return nameAliases.get(name) ?? name;
}

function formatSpec(spec: KeySpec): string {
  const parts: string[] = [];
  if (spec.ctrl === true) parts.push('ctrl');
  // Shift is folded into a letter (readline reports `A` as `{ name: 'a', shift: true }`),
  // and written out on a named key.
  const shiftedLetter = spec.shift === true && singleLetterRegex.test(spec.name);
  if (spec.shift === true && !shiftedLetter) parts.push('shift');
  const key = shiftedLetter
    ? spec.name.toUpperCase()
    : (glyphs.get(spec.name) ?? spec.name);
  return [...parts, key].join('+');
}

function assertReachable(spec: KeySpec): void {
  if (spec.ctrl !== true) return;
  const reason = unreachableChords.get(spec.name);
  if (reason === undefined) return;
  throw new ValidationError(
    `[core] "${formatSpec(spec)}" can never fire as a shortcut: ${reason}.`,
  );
}

// A trailing `+` is the plus key, since `+` joins a chord: `+`, `ctrl++`,
// `ctrl+shift++`. `++` is not a chord: no modifier stands before the plus.
function splitChord(source: string): { chord: string[]; name: string } {
  if (source === '+') return { chord: [], name: '+' };
  if (source.length > 2 && source.endsWith('++')) {
    const head = source.slice(0, -2);
    return { chord: head === '' ? [] : head.split('+'), name: '+' };
  }
  const parts = source.split('+');
  const name = parts.pop() ?? '';
  return { chord: parts, name };
}

function namedSpec(
  name: string,
  ctrl: KeySpec['ctrl'],
  shift: KeySpec['shift'],
): KeySpec {
  const spec: KeySpec = { name: canonicalName(name) };
  if (ctrl !== undefined) spec.ctrl = ctrl;
  if (shift !== undefined) spec.shift = shift;
  assertReachable(spec);
  return spec;
}

function parseKeyString(source: string): KeySpec {
  if (source === '') {
    throw new ValidationError('[core] A shortcut cannot be an empty string.');
  }
  const { chord, name: rawName } = splitChord(source);

  let ctrl: boolean | undefined;
  let shift: boolean | undefined;
  for (const modifier of chord) {
    const parsed = modifiers.get(modifier);
    if (parsed === undefined) {
      throw new ValidationError(
        `[core] Unknown modifier "${modifier}" in the shortcut "${source}": use ctrl or shift.`,
      );
    }
    if (parsed === 'ctrl') ctrl = true;
    else shift = true;
  }

  if (rawName === '') {
    throw new ValidationError(
      `[core] The shortcut "${source}" names no key after its modifiers.`,
    );
  }

  // readline lowercases the name of a capital and sets `shift` on it.
  let name = rawName;
  if (shiftedLetterRegex.test(name)) {
    name = name.toLowerCase();
    shift = true;
  }

  return namedSpec(name, ctrl, shift);
}

function normalizeSpec(input: KeySpec | string): KeySpec {
  if (typeof input === 'string') return parseKeyString(input);

  let name = input.name;
  let shift = input.shift;
  if (typeof name !== 'string' || name === '') {
    throw new ValidationError('[core] A shortcut must name a key.');
  }
  if (shiftedLetterRegex.test(name)) {
    name = name.toLowerCase();
    shift ??= true;
  }

  return namedSpec(name, input.ctrl, shift);
}

// A flag on the event: readline sets it, while an event a caller made up may
// leave it undefined, which reads as not held.
function isHeld(flag: boolean | undefined): boolean {
  return flag === true;
}

function specMatches(key: KeypressEvent, spec: KeySpec): boolean {
  if (canonicalName(key.name) !== spec.name) return false;
  // ctrl is strict: a spec that did not name it must not fire on a chord.
  if (spec.ctrl !== 'any' && isHeld(key.ctrl) !== (spec.ctrl === true)) return false;
  // shift is only checked when the spec asks for it: readline folds it into
  // the letter, and terminals disagree about it on named keys.
  if (
    spec.shift !== 'any' &&
    spec.shift !== undefined &&
    isHeld(key.shift) !== spec.shift
  ) {
    return false;
  }
  return true;
}

/**
 * Whether a keypress is the one a spec describes.
 *
 * A spec is the `{ name, ctrl?, shift? }` object or its user-facing string
 * form (`'a'`, `'ctrl+t'`, `'⏎'`), or `null`/`undefined` (nothing matches — a
 * shortcut the user turned off).
 */
export function matchKeypress(
  key: KeypressEvent,
  spec:
    | { name: string; ctrl?: boolean | 'any'; shift?: boolean | 'any' }
    | string
    | null
    | undefined,
): boolean {
  if (spec == null) return false;
  return specMatches(key, normalizeSpec(spec));
}

/**
 * The user-facing string of a spec: `'ctrl+t'`, `'⏎'`, `'shift+tab'`, `'A'`.
 *
 * `formatKey` and the parser round-trip: for every keypress,
 * `matchKeypress(key, spec)` and `matchKeypress(key, formatKey(spec))` agree.
 * The object-only forms have no spelling in a string and are left out: the
 * don't-care `ctrl: 'any'`, and `shift: false` (shift must not be held, which
 * prints as the plain key and so matches the shifted one too).
 */
export function formatKey(
  spec: { name: string; ctrl?: boolean | 'any'; shift?: boolean | 'any' } | string,
): string {
  return formatSpec(normalizeSpec(spec));
}

// ---------------------------------------------------------------------------
// The named-key helpers (deprecated: use `matchKeypress`)
// ---------------------------------------------------------------------------

// Each helper reads a spec with `ctrl` left strict: holding ctrl changes the
// byte the terminal sends, so a chord does not fire a plain key's action (#2677).
// `shift` stays unwritten, which leaves it unchecked — `isTabKey()` still
// matches `shift+tab`.
const spaceSpec: KeySpec = { name: 'space' };
const backspaceSpec: KeySpec = { name: 'backspace' };
const tabSpec: KeySpec = { name: 'tab' };
const enterSpec: KeySpec = { name: 'enter' };
const numberSpecs: KeySpec[] = '1234567890'.split('').map((name) => ({ name }));

/**
 * @deprecated Use `matchKeypress(key, 'up')` — with `theme.keybindings`, add
 * vim's `'k'` and emacs' `'ctrl+p'`.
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
 * @deprecated Use `matchKeypress(key, 'down')` — with `theme.keybindings`, add
 * vim's `'j'` and emacs' `'ctrl+n'`.
 */
export const isDownKey = (
  key: KeypressEvent,
  keybindings: ReadonlyArray<Keybinding> = [],
): boolean =>
  matchKeypress(key, 'down') ||
  (keybindings.includes('vim') && matchKeypress(key, 'j')) ||
  (keybindings.includes('emacs') && matchKeypress(key, 'ctrl+n'));

/** @deprecated Use `matchKeypress(key, 'space')`. */
export const isSpaceKey = (key: KeypressEvent): boolean => matchKeypress(key, spaceSpec);

/** @deprecated Use `matchKeypress(key, 'backspace')`. */
export const isBackspaceKey = (key: KeypressEvent): boolean =>
  matchKeypress(key, backspaceSpec);

/** @deprecated Use `matchKeypress(key, 'tab')`. */
export const isTabKey = (key: KeypressEvent): boolean => matchKeypress(key, tabSpec);

/** @deprecated Use `matchKeypress(key, '1')` and its digits. */
export const isNumberKey = (key: KeypressEvent): boolean =>
  numberSpecs.some((spec) => matchKeypress(key, spec));

/** @deprecated Use `matchKeypress(key, 'enter')`. */
export const isEnterKey = (key: KeypressEvent): boolean => matchKeypress(key, enterSpec);

/** @deprecated Read `key.shift` directly. */
export const isShiftKey = (key: KeypressEvent): boolean => key.shift;
