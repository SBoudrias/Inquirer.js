import { stripVTControlCharacters } from 'node:util';
import cliWidth from 'cli-width';
import { wrapContent } from './utils.ts';
import {
  cursorDown,
  cursorLeft,
  cursorUp,
  cursorTo,
  cursorShow,
  eraseLines,
} from '@inquirer/ansi';
import type { InquirerReadline } from '@inquirer/type';

const lastLine = (content: string): string => {
  const idx = content.lastIndexOf('\n');
  return idx === -1 ? content : content.slice(idx + 1);
};

/**
 * The text `line` shows before `cursor`. A prompt can write styled text into
 * readline's line with `rl.write()` (a styled default, a styled keyword), so
 * the line holds escape sequences that take no column. When the cursor sits
 * inside one of them, cutting the line there splits the sequence and the
 * stripper keeps the bytes of the cut sequence as if they were visible: walk
 * back to the nearest cut the stripper agrees with, which is where that
 * sequence starts.
 */
function visibleBeforeCursor(line: string, cursor: number): string {
  const visibleLine = stripVTControlCharacters(line);
  for (let end = cursor; end >= 0; end--) {
    const before = stripVTControlCharacters(line.slice(0, end));
    if (before + stripVTControlCharacters(line.slice(end)) === visibleLine) {
      return before;
    }
  }
  // Unreachable: cutting the line at 0 always agrees with the whole line.
  return '';
}

type CursorPosition = {
  rows: number;
  cols: number;
};

/**
 * Where the end of `text` sits on screen when it wraps at `width` columns:
 * `rows` from the first row of `text`, `cols` from the start of its row. It
 * reads the geometry the frame is wrapped with, so the cursor and the painted
 * rows never disagree on how many rows the text takes.
 */
function displayPosition(text: string, width: number): CursorPosition {
  const { lastRowWidth, finalLineRows } = wrapContent(text, width);
  const offset = (finalLineRows - 1) * width + lastRowWidth;
  const cols = offset % width;
  return { rows: (offset - cols) / width, cols };
}

export default class ScreenManager {
  // These variables are keeping information to allow correct prompt re-rendering
  private height = 0;
  private extraLinesUnderPrompt = 0;
  // Last row of the painted frame, counted from the start of the prompt line
  // like `cursorPos.rows`.
  private lastRow = 0;
  private cursorPos: CursorPosition;
  // The prompt last handed to readline, without escape sequences.
  private prompt = '';
  private lastPrompt: string | undefined;
  private lastLine = '';
  private lastCursor: number | undefined;
  private lastColumns: number | undefined;
  private held = false;
  private heldFrame: (() => void) | undefined;
  private readonly rl: InquirerReadline;

  constructor(rl: InquirerReadline) {
    this.rl = rl;
    this.cursorPos = rl.getCursorPos();
    this.syncCursorSnapshot();
  }

  /** The output's width in columns, or 80 when it reports none. */
  get width(): number {
    return cliWidth({ defaultWidth: 80, output: this.rl.output });
  }

  private getCursor(): number | undefined {
    return 'cursor' in this.rl && typeof this.rl.cursor === 'number'
      ? this.rl.cursor
      : undefined;
  }

  private getColumns(): number | undefined {
    return 'columns' in this.rl.output && typeof this.rl.output.columns === 'number'
      ? this.rl.output.columns
      : undefined;
  }

  private syncCursorSnapshot(): void {
    this.lastLine = this.rl.line;
    this.lastCursor = this.getCursor();
    this.lastColumns = this.getColumns();
  }

  write(content: string): void {
    this.rl.output.unmute();
    this.rl.output.write(content);
    this.rl.output.mute();
  }

  hold = (): void => {
    this.held = true;
  };

  release(): void {
    this.held = false;
    const paint = this.heldFrame;
    this.heldFrame = undefined;
    paint?.();
    this.checkCursorPos();
  }

  render(content: string, bottomContent = ''): void {
    // Keys handled before `release()` can still edit the line without rendering,
    // so the length must be read now to match `content`. A prompt can write
    // styled text into the line with `rl.write()`, and those escape sequences
    // take no column in the rendered prompt line, so count the visible text.
    const lineLength = stripVTControlCharacters(this.rl.line).length;
    if (this.held) {
      this.heldFrame = () => this.paint(content, bottomContent, lineLength);
    } else {
      this.paint(content, bottomContent, lineLength);
    }
  }

  private paint(content: string, bottomContent: string, lineLength: number): void {
    // Write message to screen and setPrompt to control backspace
    const promptLine = lastLine(content);
    const rawPromptLine = stripVTControlCharacters(promptLine);

    // Remove the rl.line from our prompt. We can't rely on the content of
    // rl.line (mainly because of the password prompt), so just rely on it's
    // length.
    let prompt = rawPromptLine;
    if (lineLength > 0) {
      prompt = prompt.slice(0, -lineLength);
    }

    this.rl.setPrompt(prompt);
    this.prompt = prompt;

    // Recompute cursor position only when an input to it (prompt, line, cursor,
    // columns) has changed.
    const cursor = this.getCursor();
    const columns = this.getColumns();
    if (
      cursor === undefined ||
      columns === undefined ||
      prompt !== this.lastPrompt ||
      this.rl.line !== this.lastLine ||
      cursor !== this.lastCursor ||
      columns !== this.lastColumns
    ) {
      this.cursorPos = this.getCursorPos();
      this.lastPrompt = prompt;
      this.lastLine = this.rl.line;
      this.lastCursor = cursor;
      this.lastColumns = columns;
    }

    const { width } = this;
    const wrapped = wrapContent(content, width, rawPromptLine);
    let wrappedText = wrapped.text;

    let bottomRows = 0;
    let wrappedBottomText = '';
    if (bottomContent) {
      const wrappedBottom = wrapContent(bottomContent, width);
      wrappedBottomText = wrappedBottom.text;
      if (wrappedBottomText) {
        bottomRows = wrappedBottom.totalRows;
      }
    }

    // `>=` rather than `===` so a degenerate 1-column terminal (where every
    // row is the full width) still inserts the extra line.
    const atRightEdge = wrapped.lastRowWidth >= width;

    // Manually insert an extra line if we're at the end of the line.
    // This prevent the cursor from appearing at the beginning of the
    // current line. The `rawPromptLine.length === 0` half keeps the old
    // `0 % width === 0` behavior for an empty or ANSI-only prompt line,
    // where `atRightEdge` alone would be false but a line break is still
    // needed before the bottom content.
    const addedTrailingNewline = atRightEdge || rawPromptLine.length === 0;
    if (addedTrailingNewline) {
      wrappedText += '\n';
    }

    let output = wrappedText + (wrappedBottomText ? `\n${wrappedBottomText}` : '');

    /**
     * Re-adjust the cursor at the correct position.
     */

    // We need to consider parts of the prompt under the cursor as part of the bottom
    // content in order to correctly cleanup and re-render.
    const promptLineUpDiff =
      wrapped.finalLineRows - 1 + Number(atRightEdge) - this.cursorPos.rows;
    const bottomContentHeight = promptLineUpDiff + bottomRows;

    // Return cursor to the input position (on top of the bottomContent)
    if (bottomContentHeight > 0) output += cursorUp(bottomContentHeight);

    // Return cursor to the initial left offset.
    output += cursorTo(this.cursorPos.cols);

    /**
     * Render and store state for future re-rendering
     */
    this.write(cursorDown(this.extraLinesUnderPrompt) + eraseLines(this.height) + output);

    this.extraLinesUnderPrompt = Math.max(bottomContentHeight, 0);
    this.lastRow = this.cursorPos.rows + bottomContentHeight;
    this.height = wrapped.totalRows + Number(addedTrailingNewline) + bottomRows;
  }

  /**
   * Where the cursor sits on screen. Readline measures the prompt plus the line
   * up to the cursor, and strips escape sequences from it. That holds while the
   * cursor is outside them; a prompt can write styled text into the line with
   * `rl.write()` (a styled default, a styled keyword), and a cursor inside such
   * a run cuts the sequence in half, leaving bytes that readline counts as
   * visible. Measure the visible text instead, wrapped at the width the frame is
   * painted with so the cursor and the painted rows agree.
   */
  private getCursorPos(): CursorPosition {
    const cursor = this.getCursor();
    const line = this.rl.line;
    if (cursor === undefined || stripVTControlCharacters(line) === line) {
      return this.rl.getCursorPos();
    }
    const { width } = this;
    if (width <= 0) return this.rl.getCursorPos();
    return displayPosition(this.prompt + visibleBeforeCursor(line, cursor), width);
  }

  checkCursorPos(): void {
    // A held frame is painted, and its cursor placed, by `release()`.
    if (this.held) return;

    const cursor = this.getCursor();
    const columns = this.getColumns();
    if (
      cursor !== undefined &&
      cursor === this.lastCursor &&
      this.rl.line === this.lastLine &&
      columns === this.lastColumns
    ) {
      return;
    }

    this.lastLine = this.rl.line;
    this.lastCursor = cursor;
    this.lastColumns = columns;

    const cursorPos = this.getCursorPos();
    // Keys ignored while validating can move readline's cursor past the painted
    // frame; stay inside it so the next paint erases the right lines.
    const linesUnderCursor = Math.max(this.lastRow - cursorPos.rows, 0);
    const rowsUp = linesUnderCursor - Math.max(this.extraLinesUnderPrompt, 0);
    if (rowsUp !== 0 || cursorPos.cols !== this.cursorPos.cols) {
      // A row move still re-emits the column, so `cursorTo` stays the only
      // place that places it.
      const moveRows = rowsUp > 0 ? cursorUp(rowsUp) : cursorDown(-rowsUp);
      this.write(moveRows + cursorTo(cursorPos.cols));
      this.extraLinesUnderPrompt = linesUnderCursor;
    }
    this.cursorPos = cursorPos;
  }

  done({ clearContent }: { clearContent: boolean }): void {
    this.rl.setPrompt('');
    this.prompt = '';
    this.lastPrompt = undefined;

    let output = cursorDown(this.extraLinesUnderPrompt);
    output += clearContent ? eraseLines(this.height) : '\n';
    // Reset cursor to column 0. On Windows terminals, \n moves the cursor
    // down without resetting the column when the rendered prompt+answer
    // wraps past the terminal width. Without this, all subsequent output
    // starts at the wrong horizontal offset.
    output += cursorLeft;
    output += cursorShow;
    this.write(output);
  }
}
