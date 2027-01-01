import { stripVTControlCharacters } from 'node:util';
// Measures wide characters for the fit check and right-edge check, with the
// same measure `hardWrapAnsi` counts the grapheme clusters it breaks between:
// both sides must agree or a wrapped row is judged one column off.
import stringWidth from 'fast-string-width';
import type { InquirerReadline } from '@inquirer/type';
import { hardWrapAnsi } from './hard-wrap.ts';

/**
 * Code unit ranges that are already NFC and paint as one column: printable
 * Latin-1 but the soft hyphen (U+00AD, which terminals leave unpainted), the
 * arrows, box drawing and block elements, and the Braille patterns the spinner
 * frames run on. Printable ASCII has its own comparison in `isSingleWidthNfc`:
 * it is what almost every line is made of.
 */
const SINGLE_WIDTH_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0xa0, 0xac],
  [0xae, 0xff],
  [0x2190, 0x2193],
  [0x2500, 0x259f],
  [0x2800, 0x28ff],
];

/**
 * The single-width code units that no range above covers: the dashes and
 * bullets of a page, the return symbol, the geometric check and cursor glyphs,
 * and the filled and hollow circles.
 */
const SINGLE_WIDTH_POINTS = new Set([
  0x2013, 0x2014, 0x2022, 0x2026, 0x203a, 0x23ce, 0x25c9, 0x25ce, 0x25cf, 0x25ef, 0x2714,
  0x2716, 0x276f,
]);

/**
 * Checks whether every UTF-16 code unit in `str` is a single-column,
 * already-NFC, non-combining, non-emoji-presentation character.
 *
 * Printable ASCII is settled by range alone, with no lookup and no call: it is
 * what almost every line is made of. The rest has to be one of the single-width
 * UI symbols in `SINGLE_WIDTH_RANGES` or `SINGLE_WIDTH_POINTS`. Any other code
 * unit—including combining marks, variation selectors (VS16), surrogates,
 * CJK/wide glyphs, or control characters—returns `false` and falls back to
 * `normalize()` + `stringWidth()`.
 */
function isSingleWidthNfc(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) continue;
    if (SINGLE_WIDTH_POINTS.has(code)) continue;

    let singleWidth = false;
    for (const range of SINGLE_WIDTH_RANGES) {
      if (code >= range[0] && code <= range[1]) {
        singleWidth = true;
        break;
      }
    }
    if (!singleWidth) return false;
  }
  return true;
}

/**
 * Measure a single logical line (containing no `\n`) when it fits within `width`
 * columns without wrapping. Returns the normalized line and its visible width
 * when it fits, or `null` when wrapping is required.
 *
 * Lines made entirely of single-width NFC characters skip both `.normalize()`
 * and `stringWidth()`. Other non-ASCII lines are NFC-normalized, visible text
 * only: an escape sequence is never normalized into, since a combining mark
 * after it would compose with its `m` terminator.
 */
function fitSingleRow(
  line: string,
  width: number,
  preStripped?: string,
): { line: string; width: number } | null {
  if (width <= 0) return null;
  if (line.length === 0) return { line, width: 0 };

  if (preStripped === undefined && isSingleWidthNfc(line)) {
    return line.length <= width ? { line, width: line.length } : null;
  }

  if (line.includes('\r')) return null;

  const stripped = preStripped ?? stripVTControlCharacters(line);
  if (isSingleWidthNfc(stripped)) {
    return stripped.length <= width ? { line, width: stripped.length } : null;
  }

  // Measured on the normalized visible text: that is what the terminal paints
  // once the glyphs are composed.
  const normalizedStripped = stripped.normalize();
  const visibleWidth = stringWidth(normalizedStripped);
  if (visibleWidth > width) return null;

  return {
    line: normalizeVisible(line, stripped, normalizedStripped),
    width: visibleWidth,
  };
}

/**
 * NFC-normalize `line` — its visible text only, its escape sequences as
 * written. Returns `line` unchanged when its visible text is already NFC (what
 * the callers check on `normalizedStripped`), or when normalizing would corrupt
 * an escape sequence: a combining mark right after a sequence composes with the
 * sequence's `m` terminator instead of the text it belongs to (`[22m` + U+0301
 * becomes `[22ḿ`), which stops it being a sequence at all. That shows as the
 * visible text of the normalized line differing from the normalized visible
 * text; the line then keeps its escapes and paints the same glyphs in their
 * decomposed form.
 */
function normalizeVisible(
  line: string,
  stripped: string,
  normalizedStripped: string,
): string {
  if (normalizedStripped === stripped) return line;

  const normalized = line.normalize();
  return normalized !== line &&
    stripVTControlCharacters(normalized) === normalizedStripped
    ? normalized
    : line;
}

/**
 * NFC-normalize a wrapped row the way `fitSingleRow` normalizes a line that
 * fits on one row: a row of wrapped text is painted like any other.
 */
function normalizeRow(row: string): string {
  const stripped = stripVTControlCharacters(row);
  return normalizeVisible(row, stripped, stripped.normalize());
}

/**
 * Push all physical rows of a single-width NFC line (containing no ANSI escape
 * sequences, `\r`, or `\n`) by slicing directly on column `width`, returning
 * the untrimmed final row width and row count.
 */
function pushSingleWidthWrappedRows(
  out: string[],
  line: string,
  width: number,
): { lastRowWidth: number; rows: number } {
  let rows = 0;
  let lastRowWidth = 0;

  for (let offset = 0; offset < line.length; offset += width) {
    const end = offset + width;
    const row = end >= line.length ? line.slice(offset) : line.slice(offset, end);
    out.push(row.trimEnd());
    rows++;
    lastRowWidth = row.length;
  }

  return { lastRowWidth, rows };
}

/**
 * Force line returns at specific width. This function is ANSI code friendly and it'll
 * ignore invisible codes during width calculation.
 * @param {string} content
 * @param {number} width
 * @return {string}
 */
export function breakLines(content: string, width: number): string {
  if (content.length === 0) return '';
  if (!content.includes('\n')) {
    const fit = fitSingleRow(content, width);
    if (fit !== null) return fit.line.trimEnd();
  }
  return wrapContent(content, width).text;
}

// Wraps `content` and reports the geometry of its final logical line:
// `lastRowWidth` is the visible column width of that line's untrimmed final
// physical row, `finalLineRows` is how many rows the final logical line spans,
// and `totalRows` is the total number of physical rows in `text` (used by the
// screen manager to place the cursor back on the prompt line and track screen
// height). `lastRowWidth` is measured before trimming: readline counts trailing
// spaces when reporting the cursor position, so trimming here would make a line
// that ends exactly at the terminal edge look one column short.
export function wrapContent(
  content: string,
  width: number,
  lastLineStripped?: string,
): { text: string; lastRowWidth: number; finalLineRows: number; totalRows: number } {
  if (content.length === 0) {
    return { text: '', lastRowWidth: 0, finalLineRows: 1, totalRows: 1 };
  }

  if (!content.includes('\n')) {
    if (width > 0 && isSingleWidthNfc(content)) {
      if (content.length <= width) {
        return {
          text: content.trimEnd(),
          lastRowWidth: content.length,
          finalLineRows: 1,
          totalRows: 1,
        };
      }
      const out: string[] = [];
      const { lastRowWidth, rows } = pushSingleWidthWrappedRows(out, content, width);
      return {
        text: out.join('\n'),
        lastRowWidth,
        finalLineRows: rows,
        totalRows: rows,
      };
    }

    const fit = fitSingleRow(content, width, lastLineStripped);
    if (fit !== null) {
      return {
        text: fit.line.trimEnd(),
        lastRowWidth: fit.width,
        finalLineRows: 1,
        totalRows: 1,
      };
    }
  }

  const out: string[] = [];
  let start = 0;
  for (let end = content.indexOf('\n'); end !== -1; end = content.indexOf('\n', start)) {
    pushLineRows(out, content.slice(start, end), width);
    start = end + 1;
  }

  const rowsBefore = out.length;
  const lastRowWidth = pushLineRows(out, content.slice(start), width, lastLineStripped);
  return {
    text: out.join('\n'),
    lastRowWidth,
    finalLineRows: out.length - rowsBefore,
    totalRows: out.length,
  };
}

/**
 * Push the physical rows of one logical line (containing no `\n`) to `out`,
 * trimmed, and return the visible width of its untrimmed final row. A
 * single-width NFC line is sliced on column `width`, a line that fits is one
 * row, and anything else is hard wrapped on grapheme clusters.
 */
function pushLineRows(
  out: string[],
  line: string,
  width: number,
  preStripped?: string,
): number {
  if (width > 0 && isSingleWidthNfc(line)) {
    if (line.length <= width) {
      out.push(line.trimEnd());
      return line.length;
    }
    return pushSingleWidthWrappedRows(out, line, width).lastRowWidth;
  }

  const fit = fitSingleRow(line, width, preStripped);
  if (fit !== null) {
    out.push(fit.line.trimEnd());
    return fit.width;
  }

  const wrappedRows = hardWrapAnsi(line, width).map(normalizeRow);
  for (const row of wrappedRows) {
    out.push(row.trimEnd());
  }
  return stringWidth(stripVTControlCharacters(wrappedRows.at(-1) ?? ''));
}

/**
 * Register an event listener and return its disposer, so registrations collapse
 * into a single statement: `cleanups.add(listenTo(rl, 'close', handler))`.
 *
 * `prepend` places the listener ahead of the ones already registered on that
 * event: an emitter that has its own listener there (readline's `data` one)
 * only lets a listener registered before it run first.
 */
export function listenTo(
  target:
    | Pick<InquirerReadline, 'on' | 'removeListener'>
    | Pick<NodeJS.ReadableStream, 'on' | 'prependListener' | 'removeListener'>
    | Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  event: string,
  // An event emitter's listener, whatever arguments its event carries.
  listener: Parameters<NodeJS.ReadableStream['on']>[1],
  { prepend = false }: { prepend?: boolean } = {},
): () => void {
  if (!('on' in target)) {
    // A DOM-style target (an AbortSignal): the listener takes no event.
    const onEvent = () => listener();
    target.addEventListener(event, onEvent);
    return () => target.removeEventListener(event, onEvent);
  }

  if (prepend && 'prependListener' in target) {
    target.prependListener(event, listener);
  } else {
    target.on(event, listener);
  }
  return () => target.removeListener(event, listener);
}
