import { useRef } from '../use-ref.ts';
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
  loop,
}: {
  active: number;
  items: ReadonlyArray<unknown>;
  getItemLines: (index: number) => string[];
  exceedsPageSize: boolean;
  pageSize: number;
  loop: boolean;
}) {
  const itemCount = items.length;
  const state = useRef<{
    lastPointer: number | undefined;
    lastActive: number | undefined;
  }>({
    lastPointer: undefined,
    lastActive: undefined,
  });

  if (itemCount === 0) {
    state.current.lastPointer = undefined;
    state.current.lastActive = undefined;
    return 0;
  }

  const { lastActive } = state.current;
  const lastPointer = state.current.lastPointer ?? active;
  const middle = Math.floor(pageSize / 2);

  let pointer: number;

  if (!exceedsPageSize) {
    pointer = sumLinesUpTo(getItemLines, 0, active, pageSize + 1);
  } else if (loop) {
    /**
     * Creates the next position for the pointer considering an infinitely
     * looping list of items to be rendered on the page.
     *
     * The goal is to progressively move the cursor to the middle position as the user move down, and then keep
     * the cursor there. When the user move up, maintain the cursor position.
     */

    // By default, keep the cursor position as-is.
    pointer = lastPointer;

    if (
      // First render, skip this logic.
      lastActive != null &&
      // Only move the pointer down when the user moves down.
      lastActive < active &&
      // Check user didn't move up across page boundary.
      active - lastActive < pageSize
    ) {
      if (lastPointer >= middle) {
        // Already at or past the middle; clamping to `middle` doesn't need item heights.
        pointer = middle;
      } else if (Math.abs(active - lastActive) === 1) {
        // Every non-null item renders at least one line, so `middle` non-null
        // items before `active` guarantee the natural offset is at least `middle`.
        const linesBeforeActive = hasAtLeastNonNullItems(items, 0, active, middle)
          ? middle
          : sumLinesUpTo(getItemLines, 0, active, middle);
        pointer = Math.min(
          // Furthest allowed position for the pointer is the middle of the list
          middle,
          // Move the pointer at most the height of the last active item.
          lastPointer + getItemLines(lastActive).length,
          // If the user moved by one item, move the pointer to the natural position of the active item as
          // long as it doesn't move the cursor up.
          Math.max(linesBeforeActive, lastPointer),
        );
      } else {
        // Otherwise, move the pointer down by the difference between the active and last active item.
        pointer = Math.min(middle, lastPointer + active - lastActive);
      }
    }
  } else {
    /**
     * Creates the next position for the pointer considering a finite list of
     * items to be rendered on a page.
     *
     * The goal is to keep the pointer in the middle of the page whenever possible, until
     * we reach the bounds of the list (top or bottom). In which case, the cursor moves progressively
     * to the bottom or top of the list.
     */
    const neededUnder = pageSize - middle;
    const spaceUnderActive = hasAtLeastNonNullItems(items, active, itemCount, neededUnder)
      ? neededUnder
      : sumLinesUpTo(getItemLines, active, itemCount, neededUnder);

    pointer =
      spaceUnderActive < neededUnder
        ? // If the active item is near the end of the list, progressively move the cursor towards the end.
          pageSize - spaceUnderActive
        : // Otherwise, progressively move the pointer to the middle of the list.
          hasAtLeastNonNullItems(items, 0, active, middle)
          ? middle
          : Math.min(sumLinesUpTo(getItemLines, 0, active, middle), middle);
  }

  // Save state for the next render
  state.current.lastPointer = pointer;
  state.current.lastActive = active;

  return pointer;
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
  const isEmpty = items.length === 0;
  const bound = (num: number) => ((num % items.length) + items.length) % items.length;

  // Render items lazily on demand so per-frame cost scales with `pageSize`
  // rather than the total item count.
  const lineCache = new Map<number, string[]>();
  const renderItemAtIndex = (index: number): string[] => {
    const cached = lineCache.get(index);
    if (cached !== undefined) return cached;
    const item = items[index];
    const lines =
      item == null
        ? []
        : breakLines(
            renderItem({ item, index, isActive: index === active }),
            width,
          ).split('\n');
    lineCache.set(index, lines);
    return lines;
  };

  // Every non-null item yields at least one line, so more than `pageSize`
  // non-null items always exceed the viewport without rendering off-screen items.
  const exceedsPageSize =
    !isEmpty &&
    (hasAtLeastNonNullItems(items, 0, items.length, pageSize + 1) ||
      sumLinesUpTo(renderItemAtIndex, 0, items.length, pageSize + 1) > pageSize);

  const pointer = usePointerPosition({
    active: active < 0 ? 0 : active,
    items,
    getItemLines: renderItemAtIndex,
    exceedsPageSize,
    pageSize,
    loop,
  });

  if (isEmpty) {
    return '';
  }

  // Render the active item to decide the position.
  // If the active item fits under the pointer, we render it there.
  // Otherwise, we need to render it to fit at the bottom of the page; moving the pointer up.
  const activeLines = renderItemAtIndex(active);
  const activeCount = Math.min(activeLines.length, pageSize);
  const activeItemPosition =
    pointer + activeCount <= pageSize ? pointer : pageSize - activeCount;

  // Fill a contiguous slice [topStart, bottomEnd) of the page buffer
  const pageBuffer: string[] = Array.from({ length: pageSize });
  for (let i = 0; i < activeCount; i++) {
    pageBuffer[activeItemPosition + i] = activeLines[i]!;
  }
  let topStart = activeItemPosition;
  let bottomEnd = activeItemPosition + activeCount;

  // Store to prevent rendering the same item twice
  const itemVisited = new Set<number>([active]);

  // Fill the page under the active item
  let itemPointer = bound(active + 1);
  while (
    bottomEnd < pageSize &&
    !itemVisited.has(itemPointer) &&
    (loop && exceedsPageSize ? itemPointer !== active : itemPointer > active)
  ) {
    const lines = renderItemAtIndex(itemPointer);
    const count = Math.min(lines.length, pageSize - bottomEnd);
    for (let i = 0; i < count; i++) {
      pageBuffer[bottomEnd + i] = lines[i]!;
    }

    itemVisited.add(itemPointer);
    bottomEnd += count;
    itemPointer = bound(itemPointer + 1);
  }

  // Fill the page over the active item
  itemPointer = bound(active - 1);
  while (
    topStart > 0 &&
    !itemVisited.has(itemPointer) &&
    (loop && exceedsPageSize ? itemPointer !== active : itemPointer < active)
  ) {
    const lines = renderItemAtIndex(itemPointer);
    const startOffset = Math.max(0, lines.length - topStart);
    const count = lines.length - startOffset;
    const writeAt = topStart - count;
    for (let i = 0; i < count; i++) {
      pageBuffer[writeAt + i] = lines[startOffset + i]!;
    }

    itemVisited.add(itemPointer);
    topStart = writeAt;
    itemPointer = bound(itemPointer - 1);
  }

  return topStart === 0 && bottomEnd === pageSize
    ? pageBuffer.join('\n')
    : pageBuffer.slice(topStart, bottomEnd).join('\n');
}
