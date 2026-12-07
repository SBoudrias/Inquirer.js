import { stripVTControlCharacters } from 'node:util';
import cliWidth from 'cli-width';
// Measures wide characters for the fit check and right-edge check; it is the
// same package fast-wrap-ansi measures with internally, and both must stay on
// the same major so a wrapped row is never judged one column off by one side.
import stringWidth from 'fast-string-width';
import { wrapAnsi } from 'fast-wrap-ansi';
import { readline } from './hook-engine.ts';

function isPrintableAscii(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

/**
 * Measure a single logical line (containing no `\n`) when it fits within `width`
 * columns without wrapping. Returns the normalized line and its visible width
 * when it fits, or `null` when `wrapAnsi` must wrap it.
 *
 * Pure ASCII lines are already in NFC, so they skip both `.normalize()` and
 * `stringWidth()`. Non-ASCII lines are NFC-normalized to match `wrapAnsi`.
 */
function fitSingleRow(
  line: string,
  width: number,
): { line: string; width: number } | null {
  if (width <= 0) return null;
  if (line.length === 0) return { line, width: 0 };

  if (line.length <= width && isPrintableAscii(line)) {
    return { line, width: line.length };
  }

  if (line.includes('\r')) return null;

  const stripped = stripVTControlCharacters(line);
  if (stripped.length <= width && isPrintableAscii(stripped)) {
    return { line, width: stripped.length };
  }

  const normalized = line.normalize();
  const normalizedStripped =
    normalized === line ? stripped : stripVTControlCharacters(normalized);
  const visibleWidth = stringWidth(normalizedStripped);
  return visibleWidth <= width ? { line: normalized, width: visibleWidth } : null;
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

/**
 * Wrap `content` to `width` columns and return the physical rows as an array
 * of right-trimmed strings.
 */
export function wrapLines(content: string, width: number): string[] {
  if (content.length === 0) return [''];
  if (!content.includes('\n')) {
    const fit = fitSingleRow(content, width);
    if (fit !== null) return [fit.line.trimEnd()];
  }

  const out: string[] = [];
  for (let start = 0; ;) {
    const end = content.indexOf('\n', start);
    const line = end === -1 ? content.slice(start) : content.slice(start, end);

    const fit = fitSingleRow(line, width);
    if (fit !== null) {
      out.push(fit.line.trimEnd());
    } else {
      pushWrappedRows(out, wrapAnsi(line, width, { trim: false, wordWrap: false }));
    }

    if (end === -1) break;
    start = end + 1;
  }

  return out;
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
): { text: string; lastRowWidth: number; finalLineRows: number; totalRows: number } {
  if (content.length === 0) {
    return { text: '', lastRowWidth: 0, finalLineRows: 1, totalRows: 1 };
  }

  if (!content.includes('\n')) {
    const fit = fitSingleRow(content, width);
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

    const fit = fitSingleRow(line, width);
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
 * Returns the width of the active readline, or 80 as default value.
 * @returns {number}
 */
export function readlineWidth(): number {
  return cliWidth({ defaultWidth: 80, output: readline().output });
}
