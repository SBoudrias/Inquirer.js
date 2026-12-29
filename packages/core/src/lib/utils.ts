import { stripVTControlCharacters } from 'node:util';
import cliWidth from 'cli-width';
// Measures wide characters for the fit check and right-edge check; it is the
// same package fast-wrap-ansi measures with internally, and both must stay on
// the same major so a wrapped row is never judged one column off by one side.
import stringWidth from 'fast-string-width';
import { wrapAnsi } from 'fast-wrap-ansi';
import type { InquirerReadline } from '@inquirer/type';
import { readline } from './hook-engine.ts';

/**
 * Checks whether every UTF-16 code unit in `str` is a single-column,
 * already-NFC, non-combining, non-emoji-presentation character.
 *
 * Covers printable ASCII, printable Latin-1 (excluding soft hyphen), and the
 * single-width UI symbol ranges used across prompts (bullets, arrows, return
 * symbol, box drawing, block elements, geometric check/cursor glyphs, and
 * Braille spinner frames). Any other code unit—including combining marks,
 * variation selectors (VS16), surrogates, CJK/wide glyphs, or control
 * characters—returns `false` and falls back to `normalize()` + `stringWidth()`.
 */
function isSingleWidthNfc(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) continue;
    if (
      (code >= 0xa0 && code <= 0xff && code !== 0xad) ||
      (code >= 0x2500 && code <= 0x259f) ||
      (code >= 0x2800 && code <= 0x28ff) ||
      (code >= 0x2190 && code <= 0x2193) ||
      code === 0x2022 ||
      code === 0x2026 ||
      code === 0x2013 ||
      code === 0x2014 ||
      code === 0x203a ||
      code === 0x23ce ||
      code === 0x25c9 ||
      code === 0x25ce ||
      code === 0x25cf ||
      code === 0x25ef ||
      code === 0x276f ||
      code === 0x2714 ||
      code === 0x2716
    ) {
      continue;
    }
    return false;
  }
  return true;
}

/**
 * Measure a single logical line (containing no `\n`) when it fits within `width`
 * columns without wrapping. Returns the normalized line and its visible width
 * when it fits, or `null` when wrapping is required.
 *
 * Lines made entirely of single-width NFC characters skip both `.normalize()`
 * and `stringWidth()`. Other non-ASCII lines are NFC-normalized to match
 * `wrapAnsi`, visible text only: an escape sequence is never normalized into,
 * since a combining mark after it would compose with its `m` terminator.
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

  // Measured on the normalized visible text: that is what `wrapAnsi` measures,
  // and what the terminal paints once the glyphs are composed.
  const normalizedStripped = stripped.normalize();
  const visibleWidth = stringWidth(normalizedStripped);
  if (visibleWidth > width) return null;

  if (normalizedStripped === stripped) {
    // The visible text is already NFC: nothing to normalize, and normalizing
    // the raw line could only compose a combining mark into an escape.
    return { line, width: visibleWidth };
  }

  // Normalizing the raw line is only safe while its escape sequences stay
  // intact, which shows as its visible text coming out equal to the normalized
  // visible text. A combining mark right after a sequence composes with the
  // sequence's `m` terminator instead of the text it belongs to (`[22m` +
  // U+0301 becomes `[22ḿ`), which stops it being a sequence at all: the check
  // then fails and the line keeps its escapes as written, painting the same
  // glyphs in their decomposed form.
  const normalized = line.normalize();
  if (
    normalized !== line &&
    stripVTControlCharacters(normalized) === normalizedStripped
  ) {
    return { line: normalized, width: visibleWidth };
  }

  return { line, width: visibleWidth };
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
 * Push all physical rows of a single wrapped logical line (trimmed on the right)
 * into `out`, returning the untrimmed final physical row and row count.
 */
function pushWrappedRows(
  out: string[],
  wrapped: string,
): { lastRow: string; rows: number } {
  let rows = 0;

  for (let start = 0; ;) {
    const end = wrapped.indexOf('\n', start);
    const row = end === -1 ? wrapped.slice(start) : wrapped.slice(start, end);
    out.push(row.trimEnd());
    rows++;
    if (end === -1) {
      return { lastRow: row, rows };
    }
    start = end + 1;
  }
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
  let lastRowWidth = 0;
  let finalLineRows = 0;

  for (let start = 0; ;) {
    const end = content.indexOf('\n', start);
    const isLastLine = end === -1;
    const line = isLastLine ? content.slice(start) : content.slice(start, end);

    if (width > 0 && isSingleWidthNfc(line)) {
      if (line.length <= width) {
        out.push(line.trimEnd());
        if (isLastLine) {
          lastRowWidth = line.length;
          finalLineRows = 1;
        }
      } else {
        const wrappedLine = pushSingleWidthWrappedRows(out, line, width);
        if (isLastLine) {
          lastRowWidth = wrappedLine.lastRowWidth;
          finalLineRows = wrappedLine.rows;
        }
      }
    } else {
      const fit = fitSingleRow(line, width, isLastLine ? lastLineStripped : undefined);
      if (fit !== null) {
        out.push(fit.line.trimEnd());
        if (isLastLine) {
          lastRowWidth = fit.width;
          finalLineRows = 1;
        }
      } else {
        const { lastRow, rows } = pushWrappedRows(
          out,
          wrapAnsi(line, width, { trim: false, wordWrap: false }),
        );
        if (isLastLine) {
          lastRowWidth = stringWidth(stripVTControlCharacters(lastRow));
          finalLineRows = rows;
        }
      }
    }

    if (isLastLine) break;
    start = end + 1;
  }

  return {
    text: out.join('\n'),
    lastRowWidth,
    finalLineRows,
    totalRows: out.length,
  };
}

/**
 * Returns the width of the given output, defaulting to the active readline's,
 * or 80 as default value.
 * @returns {number}
 */
export function readlineWidth(
  output: InquirerReadline['output'] = readline().output,
): number {
  return cliWidth({ defaultWidth: 80, output });
}
