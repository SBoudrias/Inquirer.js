import { ValidationError } from './errors.ts';

export type KeypressEvent = {
  name: string;
  /** What the terminal sent: `*`, `?` or `é` have no `name`, only this. */
  sequence?: string;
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

// The one spelling of a key name, for a spec and a keypress alike.
function canonicalName(name: string): string {
  return nameAliases.get(name) ?? name;
}

// One spelling per key, with both modifiers explicit: a capital is its
// lowercase name with shift.
function toSpec(name: string, ctrl?: boolean, shift?: boolean): Required<KeySpec> {
  const capital = /^[A-Z]$/.test(name);
  return {
    name: capital ? name.toLowerCase() : canonicalName(name),
    ctrl: ctrl === true,
    shift: (capital ? (shift ?? true) : shift) === true,
  };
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

export function normalizeSpec(input: KeySpec | string): Required<KeySpec> {
  if (typeof input === 'string') return parseKeyString(input);
  if (typeof input.name !== 'string' || input.name === '') {
    throw new ValidationError('[@inquirer/core] A shortcut must name a key.');
  }
  return toSpec(input.name, input.ctrl, input.shift);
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
  const { name, ctrl, shift } = normalizeSpec(spec);
  // Readline names letters, digits and special keys only: `*`, `?` or `é`
  // come with no name, as the typed character in `sequence`. That one is
  // text, not an alias, so a typed `↑` isn't the arrow key.
  const pressed = key.name ? canonicalName(key.name) : key.sequence;
  // Both modifiers are strict: holding one changes the key the terminal
  // sends, so `a` must not fire on `A` or `ctrl+a`. A hand-made event may
  // leave a flag undefined, which `!` reads as not held.
  return pressed === name && !key.ctrl === !ctrl && !key.shift === !shift;
}

/**
 * The label for a spec or a keypress: `'ctrl+t'`, `'↑'`, `'shift+tab'`, `'A'`,
 * `'?'`. The label is itself a spec that matches the same keypresses.
 */
export function formatKey(
  key: { name: string; sequence?: string; ctrl?: boolean; shift?: boolean } | string,
): string {
  // A keypress readline gives no name (`?`, `é`) is its typed character.
  const spec =
    typeof key === 'object' && !key.name && key.sequence
      ? { ...key, name: key.sequence }
      : key;
  const { name, ctrl, shift } = normalizeSpec(spec);
  // readline reports `A` as `{ name: 'a', shift: true }`: shift prints as the
  // capital on a letter, and as `shift+` on a named key.
  const shiftedLetter = shift && /^[a-z]$/.test(name);
  const parts: string[] = [];
  if (ctrl) parts.push('ctrl');
  if (shift && !shiftedLetter) parts.push('shift');
  parts.push(shiftedLetter ? name.toUpperCase() : (glyphs.get(name) ?? name));
  return parts.join('+');
}

// Each helper below is `matchKeypress` on its key, so both modifiers are
// strict: `isTabKey()` matches tab, not `shift+tab`.

// The keys each navigation binding adds to the arrows: vim's `k`/`j`, and
// emacs' `ctrl+p` ("previous") and `ctrl+n` ("next").
const navigationKeys: Record<Keybinding, { up: string; down: string }> = {
  vim: { up: 'k', down: 'j' },
  emacs: { up: 'ctrl+p', down: 'ctrl+n' },
};

/**
 * Whether the key moves up: the up arrow, plus vim's `k` and emacs' `ctrl+p`
 * when `keybindings` holds them.
 */
export const isUpKey = (
  key: KeypressEvent,
  keybindings: ReadonlyArray<Keybinding> = [],
): boolean =>
  matchKeypress(key, 'up') ||
  (keybindings.includes('vim') && matchKeypress(key, navigationKeys.vim.up)) ||
  (keybindings.includes('emacs') && matchKeypress(key, navigationKeys.emacs.up));

/**
 * Whether the key moves down: the down arrow, plus vim's `j` and emacs'
 * `ctrl+n` when `keybindings` holds them.
 */
export const isDownKey = (
  key: KeypressEvent,
  keybindings: ReadonlyArray<Keybinding> = [],
): boolean =>
  matchKeypress(key, 'down') ||
  (keybindings.includes('vim') && matchKeypress(key, navigationKeys.vim.down)) ||
  (keybindings.includes('emacs') && matchKeypress(key, navigationKeys.emacs.down));

/**
 * Whether a shortcut is on a key the `binding` navigation reads. A theme drops
 * such a binding, so the shortcut fires and the arrows still move.
 */
export function claimsNavigationKey(
  binding: unknown,
  shortcut: { name: string; ctrl?: boolean; shift?: boolean } | string,
): boolean {
  if (typeof binding !== 'string' || !isKeybinding(binding)) return false;
  const { up, down } = navigationKeys[binding];
  return [up, down].some((key) => matchKeypress(normalizeSpec(key), shortcut));
}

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

/** Whether the key submits: `enter`, which readline also reports as `return`. */
export const isEnterKey = (key: KeypressEvent): boolean =>
  matchKeypress(key, { name: 'enter' });

/** Whether shift was held with the key. */
export const isShiftKey = (key: KeypressEvent): boolean => key.shift;
