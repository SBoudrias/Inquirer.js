import { ValidationError } from '../errors.ts';
import { readlineWidth, breakLines } from '../utils.ts';

function hasAtLeastNonNullItems(
  items: ReadonlyArray<unknown>,
  start: number,
  end: number,
  needed: number,
): boolean {
  if (needed <= 0) return true;
  if (end - start < needed) return false;
  let count = 0;
  for (let i = start; i < end; i++) {
    if (items[i] != null && ++count >= needed) return true;
  }
  return false;
}

function sumLinesUpTo(
  getItemLines: (index: number) => string[],
  start: number,
  end: number,
  limit: number,
): number {
  let total = 0;
  for (let i = start; i < end && total < limit; i++) {
    total += getItemLines(i).length;
  }
  return total;
}

/** `index` wrapped into `[0, count)`: a negative index counts from the end. */
function wrapIndex(index: number, count: number): number {
  return ((index % count) + count) % count;
}

/** Whether `index` addresses one of the `count` items. */
function isItemIndex(index: number, count: number): boolean {
  return index >= 0 && index < count;
}

function usePointerPosition({
  active,
  items,
  getItemLines,
  exceedsPageSize,
  pageSize,
}: {
  active: number;
  items: ReadonlyArray<unknown>;
  getItemLines: (index: number) => string[];
  exceedsPageSize: boolean;
  pageSize: number;
}) {
  const itemCount = items.length;

  if (itemCount === 0) {
    return 0;
  }

  const middle = Math.floor(pageSize / 2);

  let pointer: number;

  if (!exceedsPageSize) {
    pointer = sumLinesUpTo(getItemLines, 0, active, pageSize + 1);
  } else {
    const neededUnder = pageSize - middle;
    const spaceUnderActive = hasAtLeastNonNullItems(items, active, itemCount, neededUnder)
      ? neededUnder
      : sumLinesUpTo(getItemLines, active, itemCount, neededUnder);

    if (spaceUnderActive < neededUnder) {
      // If the active item is near the end of the list, progressively move the cursor towards the end.
      pointer = pageSize - spaceUnderActive;
    } else if (hasAtLeastNonNullItems(items, 0, active, middle)) {
      // Otherwise, progressively move the pointer to the middle of the list.
      pointer = middle;
    } else {
      pointer = Math.min(sumLinesUpTo(getItemLines, 0, active, middle), middle);
    }
  }

  return pointer;
}

function writeLinesDown(
  buffer: string[],
  pos: number,
  limit: number,
  lines: ReadonlyArray<string>,
): number {
  const count = Math.min(lines.length, limit - pos);
  for (let i = 0; i < count; i++) {
    buffer[pos + i] = lines[i]!;
  }
  return pos + count;
}

function writeLinesUp(
  buffer: string[],
  topStart: number,
  lines: ReadonlyArray<string>,
): number {
  const startOffset = Math.max(0, lines.length - topStart);
  const count = lines.length - startOffset;
  const writeAt = topStart - count;
  for (let i = 0; i < count; i++) {
    buffer[writeAt + i] = lines[startOffset + i]!;
  }
  return writeAt;
}

/** What a page-fill walk reads: the rows it writes and the list it walks. */
type PageWalk = {
  /** The page's rows; each row holds one wrapped line. */
  buffer: string[];
  pageSize: number;
  /** The active item's index, which may sit outside the list's bounds. */
  active: number;
  itemCount: number;
  /** The most items a walk may visit. */
  maxItems: number;
  /** Whether a walk keeps going past the end of the list, back to its other end. */
  looping: boolean;
  /** The wrapped lines of one item. */
  itemLines: (index: number) => ReadonlyArray<string>;
};

/**
 * Fills the page under the active item and reports where it stopped: the row
 * below the last one written, the last item visited and how many were.
 */
function fillBelow(
  page: PageWalk,
  from: number,
): { bottom: number; lastIndex: number; count: number } {
  let bottom = from;
  let count = 0;
  let lastIndex = -1;
  let index = wrapIndex(page.active + 1, page.itemCount);
  const continues = (index: number) =>
    page.looping ? index !== page.active : index > page.active;

  while (bottom < page.pageSize && count < page.maxItems && continues(index)) {
    bottom = writeLinesDown(page.buffer, bottom, page.pageSize, page.itemLines(index));
    lastIndex = index;
    count++;
    index = wrapIndex(index + 1, page.itemCount);
  }

  return { bottom, lastIndex, count };
}

/**
 * Fills the page over the active item, stopping at the top row or at the item
 * the downward walk got to: walking backward from `wrapIndex(active - 1)`
 * cannot overlap that walk before it reaches it.
 */
function fillAbove(page: PageWalk, from: number, lastIndexBelow: number): number {
  let top = from;
  let count = 0;
  let index = wrapIndex(page.active - 1, page.itemCount);
  const continues = (index: number) =>
    index !== lastIndexBelow &&
    (page.looping ? index !== page.active : index < page.active);

  while (top > 0 && count < page.maxItems && continues(index)) {
    top = writeLinesUp(page.buffer, top, page.itemLines(index));
    count++;
    index = wrapIndex(index - 1, page.itemCount);
  }

  return top;
}

export function usePagination<T>({
  items,
  active,
  renderItem,
  pageSize,
  loop = true,
}: {
  items: ReadonlyArray<T>;
  /** The index of the active item. */
  active: number;
  /** Renders an item as part of a page. */
  renderItem: (layout: { item: T; index: number; isActive: boolean }) => string;
  /** The size of the page. */
  pageSize: number;
  /** Allows creating an infinitely looping list. `true` if unspecified. */
  loop?: boolean;
}): string {
  // `pageSize` is the number of lines in the page buffer: 0, a negative or NaN
  // renders an empty page, and Infinity cannot be allocated. A JavaScript caller
  // can pass a string: it is quoted so `"7"` does not read as the number 7.
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    const value: unknown = pageSize;
    const shown = typeof value === 'string' ? `"${value}"` : String(value);
    throw new ValidationError(
      `[@inquirer/core] The pageSize ${shown} is not a positive integer: use 1 or more lines, like 7.`,
    );
  }

  const width = readlineWidth();
  const itemCount = items.length;
  const isEmpty = itemCount === 0;

  // Holds each item's wrapped lines for this render, so `exceedsPageSize`,
  // `usePointerPosition` and the page-fill walks never render an item twice.
  let lineCache: Map<number, string[]> | undefined;
  const renderItemText = (index: number): string | undefined => {
    const item = items[index];
    if (item == null) return undefined;
    return breakLines(renderItem({ item, index, isActive: index === active }), width);
  };
  const getCachedItemLines = (index: number): string[] => {
    const cached = lineCache?.get(index);
    if (cached !== undefined) return cached;
    const text = renderItemText(index);
    const lines = text === undefined ? [] : text.split('\n');
    lineCache ??= new Map();
    lineCache.set(index, lines);
    return lines;
  };

  // Every non-null item yields at least one line, so more than `pageSize`
  // non-null items always exceed the viewport without rendering off-screen items.
  const exceedsPageSize =
    !isEmpty &&
    (hasAtLeastNonNullItems(items, 0, itemCount, pageSize + 1) ||
      sumLinesUpTo(getCachedItemLines, 0, itemCount, pageSize + 1) > pageSize);

  const pointer = usePointerPosition({
    active: Math.max(active, 0),
    items,
    getItemLines: getCachedItemLines,
    exceedsPageSize,
    pageSize,
  });

  if (isEmpty) {
    return '';
  }

  // The page's rows, filled around the rows of the active item.
  const buffer: string[] = Array.from({ length: pageSize });
  const page: PageWalk = {
    buffer,
    pageSize,
    active,
    itemCount,
    maxItems: isItemIndex(active, itemCount) ? itemCount - 1 : itemCount,
    looping: loop && exceedsPageSize,
    itemLines: getCachedItemLines,
  };

  // Render the active item to decide its position: place it at `pointer` when
  // it fits, otherwise shift it up so it fits at the bottom of the page.
  const activeLines = getCachedItemLines(active);
  const activeCount = Math.min(activeLines.length, pageSize);
  const activeTop = Math.min(pointer, pageSize - activeCount);

  // Write the active item, then fill the page under it, then over it.
  const below = fillBelow(page, writeLinesDown(buffer, activeTop, pageSize, activeLines));
  const top =
    below.count < itemCount ? fillAbove(page, activeTop, below.lastIndex) : activeTop;

  return top === 0 && below.bottom === pageSize
    ? buffer.join('\n')
    : buffer.slice(top, below.bottom).join('\n');
}
