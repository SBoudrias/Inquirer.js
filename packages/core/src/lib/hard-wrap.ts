import stringWidth from 'fast-string-width';

const ESC_CODE = 0x1b;
const CSI_CODE = 0x9b;
const BEL_CODE = 0x07;
const OPEN_BRACKET_CODE = 0x5b;
const OSC_INTRODUCER_CODE = 0x5d;
const BACKSLASH_CODE = 0x5c;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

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
 * BEL or by ST) and the two-character escapes.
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
      if (oscCode === BEL_CODE) return i + 1;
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
 * Hard wraps one logical line (containing no newline) at `width` columns,
 * returning its physical rows, untrimmed.
 *
 * Rows break between the grapheme clusters of the *visible* text: an escape
 * sequence takes no column and is emitted byte for byte in its original
 * position, so
 * - a combining mark is never stranded at the start of the next row, even
 *   after a space (43081j/fast-wrap-ansi#124),
 * - an escape inside a grapheme — the style boundary `#2649` is about —
 *   moves the row break not at all, since the break is read off the visible
 *   text, and never composes with a mark (nothing is normalized here),
 * - an OSC-8 hyperlink wraps like the text it paints.
 *
 * A style or link left open at the end of a row stays open on the next one:
 * the rows are painted in a single write, so the terminal carries the state
 * across the newline.
 */
export function hardWrapAnsi(line: string, width: number): string[] {
  // The visible text decides where the rows break, so the clusters are read
  // from it; the escapes are then carried along, in order, by the cluster they
  // sit in.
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
  let row = '';
  let rowWidth = 0;
  let cursor = 0;

  for (const { segment } of segmenter.segment(visible)) {
    // Escapes before a cluster lead it: the row break goes between the escape
    // and the cluster it opens, never inside the cluster itself.
    const start = cursor;
    let remaining = segment.length;
    while (remaining > 0 && cursor < line.length) {
      const end = escapeEnd(line, cursor);
      if (end === -1) {
        cursor++;
        remaining--;
      } else {
        cursor = end;
      }
    }

    const rowSegmentWidth = stringWidth(segment);
    // A cluster wider than the whole row (a wide glyph in a one-column
    // terminal) still gets a row of its own rather than being split.
    if (rowWidth > 0 && rowWidth + rowSegmentWidth > width) {
      rows.push(row);
      row = '';
      rowWidth = 0;
    }
    row += line.slice(start, cursor);
    rowWidth += rowSegmentWidth;
  }

  // Escapes after the last grapheme — a closing style, a link terminator —
  // close the last row.
  rows.push(row + line.slice(cursor));
  return rows;
}
