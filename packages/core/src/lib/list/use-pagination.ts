import { useRef } from '../use-ref.ts';
import { readlineWidth, breakLines } from '../utils.ts';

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
  itemCount,
  getItemLines,
  exceedsPageSize,
  pageSize,
  loop,
}: {
  active: number;
  itemCount: number;
  getItemLines: (index: number) => string[];
  exceedsPageSize: boolean;
  pageSize: number;
  loop: boolean;
}) {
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
      pointer = Math.min(
        // Furthest allowed position for the pointer is the middle of the list
        middle,
        Math.abs(active - lastActive) === 1
          ? Math.min(
              // Move the pointer at most the height of the last active item.
              lastPointer + getItemLines(lastActive).length,
              // If the user moved by one item, move the pointer to the natural position of the active item as
              // long as it doesn't move the cursor up.
              Math.max(sumLinesUpTo(getItemLines, 0, active, middle), lastPointer),
            )
          : // Otherwise, move the pointer down by the difference between the active and last active item.
            lastPointer + active - lastActive,
      );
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
    const spaceUnderActive = sumLinesUpTo(
      getItemLines,
      active,
      itemCount,
      pageSize - middle,
    );

    pointer =
      spaceUnderActive < pageSize - middle
        ? // If the active item is near the end of the list, progressively move the cursor towards the end.
          pageSize - spaceUnderActive
        : // Otherwise, progressively move the pointer to the middle of the list.
          Math.min(sumLinesUpTo(getItemLines, 0, active, middle), middle);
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

  const exceedsPageSize =
    !isEmpty && sumLinesUpTo(renderItemAtIndex, 0, items.length, pageSize + 1) > pageSize;

  const pointer = usePointerPosition({
    active: active < 0 ? 0 : active,
    itemCount: items.length,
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
  const activeItem = renderItemAtIndex(active).slice(0, pageSize);
  const activeItemPosition =
    pointer + activeItem.length <= pageSize ? pointer : pageSize - activeItem.length;

  // Create an array of lines for the page, and add the lines of the active item into the page
  const pageBuffer: string[] = Array.from({ length: pageSize });
  pageBuffer.splice(activeItemPosition, activeItem.length, ...activeItem);

  // Store to prevent rendering the same item twice
  const itemVisited = new Set<number>([active]);

  // Fill the page under the active item
  let bufferPointer = activeItemPosition + activeItem.length;
  let itemPointer = bound(active + 1);
  while (
    bufferPointer < pageSize &&
    !itemVisited.has(itemPointer) &&
    (loop && exceedsPageSize ? itemPointer !== active : itemPointer > active)
  ) {
    const lines = renderItemAtIndex(itemPointer);
    const linesToAdd = lines.slice(0, pageSize - bufferPointer);
    pageBuffer.splice(bufferPointer, linesToAdd.length, ...linesToAdd);

    // Move pointers for next iteration
    itemVisited.add(itemPointer);
    bufferPointer += linesToAdd.length;
    itemPointer = bound(itemPointer + 1);
  }

  // Fill the page over the active item
  bufferPointer = activeItemPosition - 1;
  itemPointer = bound(active - 1);
  while (
    bufferPointer >= 0 &&
    !itemVisited.has(itemPointer) &&
    (loop && exceedsPageSize ? itemPointer !== active : itemPointer < active)
  ) {
    const lines = renderItemAtIndex(itemPointer);
    const linesToAdd = lines.slice(Math.max(0, lines.length - bufferPointer - 1));
    pageBuffer.splice(
      bufferPointer - linesToAdd.length + 1,
      linesToAdd.length,
      ...linesToAdd,
    );

    // Move pointers for next iteration
    itemVisited.add(itemPointer);
    bufferPointer -= linesToAdd.length;
    itemPointer = bound(itemPointer - 1);
  }

  return pageBuffer.filter((line) => typeof line === 'string').join('\n');
}
