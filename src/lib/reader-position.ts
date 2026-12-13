export type ReadingPosition = { block: string; offset: number };

export function textPoint(element: Element, offset: number, allowEnd = false): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, offset);
  let last: Text | null = null;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    last = node;
    if (remaining < node.length || (allowEnd && remaining === node.length)) return { node, offset: remaining };
    remaining -= node.length;
  }
  return last ? { node: last, offset: allowEnd ? last.length : Math.max(0, last.length - 1) } : null;
}

export function positionRange(root: HTMLElement, position: ReadingPosition): Range | null {
  const block = Array.from(root.querySelectorAll<HTMLElement>('[data-reader-block]')).find((item) => item.id === position.block);
  if (!block) return null;
  const point = textPoint(block, position.offset);
  if (!point) return null;
  const range = document.createRange();
  range.setStart(point.node, point.offset);
  range.setEnd(point.node, Math.min(point.node.length, point.offset + 1));
  return range;
}

/** Store a text location, independent of the current screen size and pagination. */
export function capturePosition(root: HTMLElement, viewport: HTMLElement, book: boolean): ReadingPosition {
  const bounds = viewport.getBoundingClientRect();
  for (const block of root.querySelectorAll<HTMLElement>('[data-reader-block]')) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let preceding = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const range = document.createRange();
      range.selectNodeContents(node);
      const visible = Array.from(range.getClientRects()).some((rect) => book
        ? rect.right > bounds.left + 1 && rect.left < bounds.right - 1
        : rect.bottom > 90);
      if (visible && node.length) {
        let low = 0;
        let high = node.length - 1;
        while (low < high) {
          const middle = Math.floor((low + high) / 2);
          range.setStart(node, middle);
          range.setEnd(node, middle + 1);
          const rect = range.getBoundingClientRect();
          if (book ? rect.right <= bounds.left + 1 : rect.bottom <= 90) low = middle + 1;
          else high = middle;
        }
        return { block: block.id, offset: preceding + low };
      }
      preceding += node.length;
    }
  }
  const blocks = root.querySelectorAll<HTMLElement>('[data-reader-block]');
  const last = blocks[blocks.length - 1];
  return last ? { block: last.id, offset: Math.max(0, (last.textContent?.length ?? 1) - 1) } : { block: 'reading-start', offset: 0 };
}
