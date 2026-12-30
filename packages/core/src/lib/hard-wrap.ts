import stringWidth from 'fast-string-width';

const ESC_CODE = 0x1b;
const CSI_CODE = 0x9b;
const BEL_CODE = 0x07;
const ST_CODE = 0x9c;
const OPEN_BRACKET_CODE = 0x5b;
const OSC_INTRODUCER_CODE = 0x5d;
const BACKSLASH_CODE = 0x5c;
const SGR_TERMINATOR_CODE = 0x6d;

// Lazily initialized: importing `@inquirer/core` must not pay ICU startup
// (#2509). `hardWrapAnsi` only runs for a line too long for one row.
let segmenter: Intl.Segmenter | undefined;

function graphemeSegmenter(): Intl.Segmenter {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return segmenter;
}

/**
 * Index just past the CSI sequence whose bytes start at `start`: parameter
 * bytes, intermediate bytes, then one final byte. `-1` when the sequence is
 * truncated.
 */
function csiEnd(line: string, start: number): number {
  let index = start;
  while (index < line.length) {
    const code = line.charCodeAt(index);
    if (code < 0x20 || code > 0x3f) break;
    index++;
  }
  const code = line.charCodeAt(index);
  return code >= 0x40 && code <= 0x7e ? index + 1 : -1;
}

/**
 * Index just past the escape sequence starting at `index`, or `-1` when a
 * visible character sits there. Recognises what a prompt emits: CSI sequences
 * (SGR colors, cursor moves), OSC sequences (an OSC-8 hyperlink, terminated by
 * BEL, ST or the 8-bit ST) and the two-character escapes.
 */
function escapeEnd(line: string, index: number): number {
  const code = line.charCodeAt(index);
  if (code === CSI_CODE) return csiEnd(line, index + 1);
  if (code !== ESC_CODE) return -1;

  const introducer = line.charCodeAt(index + 1);
  if (introducer === OPEN_BRACKET_CODE) return csiEnd(line, index + 2);

  if (introducer === OSC_INTRODUCER_CODE) {
    for (let i = index + 2; i < line.length; i++) {
      const oscCode = line.charCodeAt(i);
      if (oscCode === BEL_CODE || oscCode === ST_CODE) return i + 1;
      if (oscCode === ESC_CODE && line.charCodeAt(i + 1) === BACKSLASH_CODE) {
        return i + 2;
      }
    }
    return -1;
  }

  // A two-character escape: `ESC` followed by one of `@` to `_`.
  return introducer >= 0x40 && introducer <= 0x5f ? index + 2 : -1;
}

/**
 * A style an escape sequence opened: the bytes that reopen it, and the bytes
 * that close it on a row it does not continue on.
 */
type StyleSequence = { open: string; close: string };

type StyleState = {
  /** The SGR attributes open at this point of the line. */
  attributes: StyleSequence[];
  /** The OSC-8 hyperlink open at this point of the line, if any. */
  link: StyleSequence | undefined;
};

type SgrEffect = { kind: 'sgr'; params: string };
type LinkEffect = { kind: 'link'; opens: boolean; open: string; close: string };
type EscapeEffect = SgrEffect | LinkEffect;

const OSC8_INTRODUCER = '\u001b]8;';

/**
 * The OSC-8 hyperlink an escape sequence opens or closes: an empty URI closes
 * the link, any other opens it — with the bytes it was written with, params
 * and terminator included.
 */
function osc8Effect(raw: string): LinkEffect | undefined {
  if (!raw.startsWith(OSC8_INTRODUCER)) return undefined;
  const terminatorLength = raw.endsWith('\u001b\\') ? 2 : 1;
  const body = raw.slice(OSC8_INTRODUCER.length, raw.length - terminatorLength);
  const separator = body.indexOf(';');
  if (separator === -1) return undefined;

  const terminator = raw.slice(raw.length - terminatorLength);
  return {
    kind: 'link',
    opens: body.length > separator + 1,
    open: raw,
    close: `${OSC8_INTRODUCER};${terminator}`,
  };
}

/** What an escape sequence does to the style state, when it does anything. */
function escapeEffect(raw: string): EscapeEffect | undefined {
  const first = raw.charCodeAt(0);
  const introducer = raw.charCodeAt(1);

  let sgrStart = -1;
  if (first === CSI_CODE) sgrStart = 1;
  else if (first === ESC_CODE && introducer === OPEN_BRACKET_CODE) sgrStart = 2;

  if (sgrStart !== -1 && raw.charCodeAt(raw.length - 1) === SGR_TERMINATOR_CODE) {
    return { kind: 'sgr', params: raw.slice(sgrStart, raw.length - 1) };
  }
  if (first === ESC_CODE && introducer === OSC_INTRODUCER_CODE) {
    return osc8Effect(raw);
  }
  return undefined;
}

/**
 * The SGR attributes that close with a code of their own, as the range of
 * attribute codes that share it. A range of one is a single attribute.
 */
const SGR_CLOSE_GROUPS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 2, 22], // bold, dim
  [3, 3, 23], // italic
  [20, 20, 23], // fraktur
  [4, 4, 24], // underline
  [21, 21, 24], // double underline
  [5, 6, 25], // slow and rapid blink
  [7, 7, 27], // inverse
  [8, 8, 28], // reveal
  [9, 9, 29], // crossed-out
  [10, 19, 10], // the other fonts
  [30, 38, 39], // foreground
  [40, 48, 49], // background
  [90, 97, 39], // bright foreground
  [100, 107, 49], // bright background
  [51, 52, 54], // framed, encircled
  [53, 53, 55], // overlined
  [58, 58, 59], // underline color
  [73, 74, 75], // superscript, subscript
];

/** `code` to the close code of its group, for every attribute `SGR_CLOSE_GROUPS` holds. */
const SGR_CLOSE_BY_ATTRIBUTE = new Map<number, number>();
for (const [from, to, close] of SGR_CLOSE_GROUPS) {
  for (let code = from; code <= to; code++) {
    SGR_CLOSE_BY_ATTRIBUTE.set(code, close);
  }
}

/**
 * The SGR code that closes what `code` opens, when the attribute has one of its
 * own: a foreground color (`31`) is closed by `39`, underline (`4`) by `24`.
 * Attributes without one of their own (the rarely used ones) are left alone.
 */
function sgrCloseCode(code: number): number | undefined {
  return SGR_CLOSE_BY_ATTRIBUTE.get(code);
}

/** The SGR codes that close attributes rather than open one. */
const SGR_CLOSE_CODES = new Set([
  0, 10, 22, 23, 24, 25, 27, 28, 29, 39, 49, 54, 55, 59, 75,
]);

const wrapSgr = (params: number | string): string => `\u001b[${params}m`;

/**
 * The attributes an SGR sequence sets, one per attribute: `38;5;154` is one
 * attribute (a 256-color foreground) where `1;31` is two.
 */
function sgrAttributes(params: string): string[] {
  if (params.length === 0) return ['0'];
  const parts = params.split(';');
  const attributes: string[] = [];

  for (let index = 0; index < parts.length;) {
    const code = Number.parseInt(parts.at(index) ?? '', 10);
    // 38 (foreground), 48 (background) and 58 (underline color) carry the
    // color itself in the parameters that follow: `5;n` or `2;r;g;b`.
    const extended = code === 38 || code === 48 || code === 58;
    const mode = parts.at(index + 1);
    let length = 1;
    if (extended && mode === '5') length = 3;
    else if (extended && mode === '2') length = 5;

    attributes.push(parts.slice(index, index + length).join(';'));
    index += length;
  }
  return attributes;
}

/** The SGR code an attribute starts with: `38` for `38;5;154`, `4` for `4:3`. */
function leadingCode(attribute: string): number {
  return Number.parseInt(attribute.split(/[;:]/)[0] ?? '', 10);
}

/**
 * The SGR close codes whose group holds one attribute at a time: the last
 * foreground (`39`), background (`49`), underline color (`59`) or font (`10`)
 * set replaces the one before it. Bold and dim (`22`) are additive and keep
 * their own entries.
 */
const EXCLUSIVE_CLOSE_CODES = new Set([10, 39, 49, 59]);

function applySgr(state: StyleState, params: string): void {
  for (const attribute of sgrAttributes(params)) {
    const code = leadingCode(attribute);
    if (Number.isNaN(code)) continue;

    if (SGR_CLOSE_CODES.has(code)) {
      const close = wrapSgr(code);
      state.attributes =
        code === 0 ? [] : state.attributes.filter((entry) => entry.close !== close);
      continue;
    }

    const closeCode = sgrCloseCode(code);
    if (closeCode === undefined) continue;
    const open = wrapSgr(attribute);
    const close = wrapSgr(closeCode);
    // Setting a color replaces the one open in its group, the way the terminal
    // painted it: reopening the earlier one as well would repaint over the
    // later one on the next row. An attribute set again moves to the end, so
    // the rows reopen in the order the styles were last applied.
    const kept = state.attributes.filter(
      (entry) =>
        entry.open !== open &&
        !(EXCLUSIVE_CLOSE_CODES.has(closeCode) && entry.close === close),
    );
    kept.push({ open, close });
    state.attributes = kept;
  }
}

function applyLink(state: StyleState, effect: LinkEffect): void {
  state.link = effect.opens ? { open: effect.open, close: effect.close } : undefined;
}

/** Apply one escape sequence to `state`. */
function applyEscape(state: StyleState, effect: EscapeEffect | undefined): void {
  if (effect === undefined) return;
  if (effect.kind === 'sgr') applySgr(state, effect.params);
  else applyLink(state, effect);
}

/**
 * Whether an escape only closes styles `state` has open: it opens nothing and
 * undoes something. Such an escape belongs to the row it follows, not to the
 * row a break would move it to.
 */
function closesOnly(state: StyleState, effect: EscapeEffect | undefined): boolean {
  if (effect === undefined) return false;
  if (effect.kind === 'link') return !effect.opens && state.link !== undefined;

  let closes = false;
  for (const attribute of sgrAttributes(effect.params)) {
    const code = leadingCode(attribute);
    if (Number.isNaN(code) || !SGR_CLOSE_CODES.has(code)) return false;
    const open =
      code === 0
        ? state.attributes.length > 0
        : state.attributes.some((entry) => entry.close === wrapSgr(code));
    if (open) closes = true;
  }
  return closes;
}

/** The sequences that close everything `state` has open. */
function closeState(state: StyleState): string {
  const closes = new Set<string>();
  for (const attribute of state.attributes) closes.add(attribute.close);
  if (state.link !== undefined) closes.add(state.link.close);
  return [...closes].join('');
}

/** The sequences that reopen everything `state` has open. */
function openState(state: StyleState): string {
  let sequences = '';
  for (const attribute of state.attributes) sequences += attribute.open;
  if (state.link !== undefined) sequences += state.link.open;
  return sequences;
}

type EscapeAtom = { raw: string; effect: EscapeEffect | undefined };

const rawOf = (atoms: ReadonlyArray<EscapeAtom>): string =>
  atoms.map((atom) => atom.raw).join('');

/**
 * Hard wraps one logical line (containing no newline) at `width` columns,
 * returning its physical rows, untrimmed.
 *
 * Rows break between the grapheme clusters of the *visible* text: an escape
 * sequence takes no column and is emitted byte for byte where it sits, so
 * - a combining mark is never stranded at the start of the next row, even
 *   behind a space (43081j/fast-wrap-ansi#124),
 * - an escape inside a grapheme — the style boundary #2649 is about — moves no
 *   row break, since the breaks are read off the visible text, and nothing is
 *   normalized here, so no mark can compose with an escape terminator,
 * - an OSC-8 hyperlink wraps like the text it paints.
 *
 * Every row is self-contained: a style or link a row leaves open is closed at
 * its end and reopened at the start of the next row, so a caller that paints
 * one row on its own — a clipped page, a scrolled-out list row — paints the
 * same glyphs and leaks nothing into what follows. An escape that only closes
 * what the row opened stays on that row, where it was written.
 */
export function hardWrapAnsi(line: string, width: number): string[] {
  // The visible text decides where the rows break, so the clusters are read
  // from it; the escapes are then carried along, in order, by the row they sit
  // in.
  let visible = '';
  for (let index = 0; index < line.length;) {
    const end = escapeEnd(line, index);
    if (end === -1) {
      visible += line.charAt(index);
      index++;
    } else {
      index = end;
    }
  }
  if (visible.length === 0) return [line];

  const rows: string[] = [];
  const state: StyleState = { attributes: [], link: undefined };
  let row = '';
  let rowWidth = 0;
  let cursor = 0;
  // Escapes seen since the last cluster: a row break splits them into the ones
  // that close the row they follow and the ones that lead the next row.
  let pending: EscapeAtom[] = [];

  const emitCluster = (segmentLength: number, segmentWidth: number): void => {
    // Escapes before a cluster lead it: the row break goes between the escape
    // and the cluster it opens, never inside the cluster itself.
    while (cursor < line.length) {
      const end = escapeEnd(line, cursor);
      if (end === -1) break;
      const raw = line.slice(cursor, end);
      pending.push({ raw, effect: escapeEffect(raw) });
      cursor = end;
    }

    const start = cursor;
    let remaining = segmentLength;
    const inner: EscapeEffect[] = [];
    while (remaining > 0 && cursor < line.length) {
      const end = escapeEnd(line, cursor);
      if (end === -1) {
        cursor++;
        remaining--;
        continue;
      }
      const effect = escapeEffect(line.slice(cursor, end));
      if (effect !== undefined) inner.push(effect);
      cursor = end;
    }

    // A cluster wider than a whole row (a wide glyph in a one-column terminal)
    // still gets a row of its own rather than being split.
    if (rowWidth > 0 && rowWidth + segmentWidth > width) {
      let split = 0;
      for (const atom of pending) {
        if (!closesOnly(state, atom.effect)) break;
        applyEscape(state, atom.effect);
        split++;
      }
      const leading = pending.slice(split);
      rows.push(`${row}${rawOf(pending.slice(0, split))}${closeState(state)}`);
      row = `${openState(state)}${rawOf(leading)}`;
      rowWidth = 0;
      for (const atom of leading) applyEscape(state, atom.effect);
    } else {
      row += rawOf(pending);
      for (const atom of pending) applyEscape(state, atom.effect);
    }

    pending = [];
    row += line.slice(start, cursor);
    rowWidth += segmentWidth;
    for (const effect of inner) applyEscape(state, effect);
  };

  // Every printable ASCII character is a grapheme cluster of its own and one
  // column wide, so visible text made only of those needs neither the segmenter
  // nor the width table: that is the common case of a styled ASCII line.
  if (isPrintableAscii(visible)) {
    for (const character of visible) emitCluster(character.length, 1);
  } else {
    for (const { segment } of graphemeSegmenter().segment(visible)) {
      emitCluster(segment.length, stringWidth(segment));
    }
  }

  // Escapes after the last grapheme — a closing style, a link terminator —
  // close the last row. What that row leaves open is the caller's to continue.
  rows.push(row + line.slice(cursor));
  return rows;
}

/** Whether every code unit of `text` is a printable ASCII character. */
function isPrintableAscii(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
}
