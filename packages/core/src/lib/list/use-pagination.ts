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
  const width = readlineWidth();
  const itemCount = items.length;
  const isEmpty = itemCount === 0;

  // Populated lazily only when `exceedsPageSize` or `usePointerPosition`
  // needs to measure an item before the viewport fill loops run.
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

  // Fill a contiguous slice [topStart, bottomEnd) of the page buffer.
  const pageBuffer: string[] = Array.from({ length: pageSize });
  let topStart: number;
  let bottomEnd: number;

  // Render the active item to decide its position: place it at `pointer` when
  // it fits, otherwise shift it up so it fits at the bottom of the page.
  const cachedActive = lineCache?.get(active);
  if (cachedActive !== undefined) {
    const activeCount = Math.min(cachedActive.length, pageSize);
    topStart = pointer + activeCount <= pageSize ? pointer : pageSize - activeCount;
    bottomEnd = writeLinesDown(pageBuffer, topStart, pageSize, cachedActive);
  } else {
    const activeText = renderItemText(active);
    if (activeText === undefined) {
      topStart = Math.min(pointer, pageSize);
      bottomEnd = topStart;
    } else if (!activeText.includes('\n')) {
      const activeCount = Math.min(1, pageSize);
      topStart = pointer + activeCount <= pageSize ? pointer : pageSize - activeCount;
      if (activeCount === 1) {
        pageBuffer[topStart] = activeText;
      }
      bottomEnd = topStart + activeCount;
    } else {
      const activeLines = activeText.split('\n');
      const activeCount = Math.min(activeLines.length, pageSize);
      topStart = pointer + activeCount <= pageSize ? pointer : pageSize - activeCount;
      bottomEnd = writeLinesDown(pageBuffer, topStart, pageSize, activeLines);
    }
  }

  const canLoop = loop && exceedsPageSize;
  const bound = (num: number) => ((num % itemCount) + itemCount) % itemCount;
  const maxRemaining = active >= 0 && active < itemCount ? itemCount - 1 : itemCount;

  // Fill the page under the active item
  let downCount = 0;
  let lastDown = -1;
  let itemPointer = bound(active + 1);
  while (
    bottomEnd < pageSize &&
    downCount < maxRemaining &&
    (canLoop ? itemPointer !== active : itemPointer > active)
  ) {
    const cached = lineCache?.get(itemPointer);
    if (cached !== undefined) {
      bottomEnd = writeLinesDown(pageBuffer, bottomEnd, pageSize, cached);
    } else {
      const text = renderItemText(itemPointer);
      if (text !== undefined) {
        if (text.includes('\n')) {
          bottomEnd = writeLinesDown(pageBuffer, bottomEnd, pageSize, text.split('\n'));
        } else {
          pageBuffer[bottomEnd++] = text;
        }
      }
    }

    lastDown = itemPointer;
    downCount++;
    itemPointer = itemPointer + 1 === itemCount ? 0 : itemPointer + 1;
  }

  // Fill the page over the active item. Walking backward from `bound(active - 1)`
  // cannot overlap the forward walk until it reaches `lastDown` (or exhausts
  // all remaining items).
  if (downCount < itemCount) {
    let upCount = 0;
    itemPointer = bound(active - 1);
    while (
      topStart > 0 &&
      upCount < maxRemaining &&
      itemPointer !== lastDown &&
      (canLoop ? itemPointer !== active : itemPointer < active)
    ) {
      const cached = lineCache?.get(itemPointer);
      if (cached !== undefined) {
        topStart = writeLinesUp(pageBuffer, topStart, cached);
      } else {
        const text = renderItemText(itemPointer);
        if (text !== undefined) {
          if (text.includes('\n')) {
            topStart = writeLinesUp(pageBuffer, topStart, text.split('\n'));
          } else {
            pageBuffer[--topStart] = text;
          }
        }
      }

      upCount++;
      itemPointer = itemPointer === 0 ? itemCount - 1 : itemPointer - 1;
    }
  }

  return topStart === 0 && bottomEnd === pageSize
    ? pageBuffer.join('\n')
    : pageBuffer.slice(topStart, bottomEnd).join('\n');
}
