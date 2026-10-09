import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';

export interface VirtualItem {
  index: number;
  key: string;
  /** Offset from the top of the scroll content, in px. */
  start: number;
  size: number;
}

export interface VirtualWindowOptions {
  scrollRef: RefObject<HTMLElement | null>;
  /** Stable key per item, in order; sizes are cached by key. */
  keys: readonly string[];
  /** Exact size for fixed rows, or a first guess when `measure` is on. */
  estimateSize: (index: number) => number;
  /** Measure rendered rows (variable heights, e.g. wrapping cards). */
  measure?: boolean;
  gap?: number;
  paddingStart?: number;
  paddingEnd?: number;
  /** Extra px rendered above and below the viewport. */
  overscan?: number;
}

export interface VirtualWindow {
  items: VirtualItem[];
  totalSize: number;
  scrollTop: number;
  viewportSize: number;
  /** Ref callback for a rendered row, so its real size is measured. */
  measureRef: (element: HTMLElement | null) => void;
  offsetOf: (index: number) => number;
  sizeOf: (index: number) => number;
  /** Index of the row at a content offset. */
  indexAt: (offset: number) => number;
  /** Scrolls the least needed to show a row below an `inset` (sticky rows). */
  scrollIntoView: (index: number, inset?: number) => void;
}

/** First index whose row ends after `offset` (binary search over starts). */
function search(starts: number[], sizes: number[], offset: number) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (starts[mid] + sizes[mid] <= offset) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * Windowing for long lists: only the rows near the viewport are rendered.
 * Fixed-size rows use `estimateSize` as is; with `measure`, each rendered row
 * reports its real height and the layout adjusts, keeping the rows above the
 * viewport from shifting what the user is looking at.
 */
export function useVirtualWindow({
  scrollRef,
  keys,
  estimateSize,
  measure = false,
  gap = 0,
  paddingStart = 0,
  paddingEnd = 0,
  overscan = 240,
}: VirtualWindowOptions): VirtualWindow {
  const [viewport, setViewport] = useState({ top: 0, size: 0 });
  const measured = useRef(new Map<string, number>());
  const [, setVersion] = useState(0);

  // Layout of every row. Linear in the item count, cheap even for 10k rows.
  const starts: number[] = [];
  const sizes: number[] = [];
  let cursor = paddingStart;
  for (let index = 0; index < keys.length; index++) {
    const size =
      (measure && measured.current.get(keys[index])) || estimateSize(index);
    starts[index] = cursor;
    sizes[index] = size;
    cursor += size + (index < keys.length - 1 ? gap : 0);
  }
  const totalSize = cursor + paddingEnd;

  const layout = useRef({ starts, sizes, keys });
  layout.current = { starts, sizes, keys };

  // Track scroll position and viewport size.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const read = () =>
      setViewport((current) =>
        current.top === element.scrollTop &&
        current.size === element.clientHeight
          ? current
          : { top: element.scrollTop, size: element.clientHeight },
      );
    read();
    element.addEventListener('scroll', read, { passive: true });
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', read);
      observer.disconnect();
    };
  }, [scrollRef]);

  // One observer per list measures every rendered row. Created on first use:
  // row refs attach during commit, before any effect of this render runs.
  const observer = useRef<ResizeObserver | null>(null);
  const onResize = useRef<ResizeObserverCallback>(() => {});
  onResize.current = (entries) => {
    let changed = false;
    const element = scrollRef.current;
    for (const entry of entries) {
      const key = (entry.target as HTMLElement).dataset.virtualKey;
      if (key === undefined) continue;
      const size = Math.round(
        entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height,
      );
      const previous = measured.current.get(key);
      if (previous === size) continue;
      // A row above the viewport changed height: keep the view in place.
      const index = layout.current.keys.indexOf(key);
      if (element && index >= 0) {
        const oldSize = previous ?? layout.current.sizes[index];
        if (layout.current.starts[index] + oldSize <= element.scrollTop) {
          element.scrollTop += size - oldSize;
        }
      }
      measured.current.set(key, size);
      changed = true;
    }
    if (changed) setVersion((version) => version + 1);
  };
  useEffect(
    () => () => {
      observer.current?.disconnect();
      observer.current = null;
    },
    [],
  );

  const measureRef = useCallback(
    (element: HTMLElement | null) => {
      if (!element || !measure) return;
      observer.current ??= new ResizeObserver((entries, self) =>
        onResize.current(entries, self),
      );
      const current = observer.current;
      current.observe(element);
      return () => current.unobserve(element);
    },
    [measure],
  );

  const items: VirtualItem[] = [];
  if (keys.length > 0) {
    const from = Math.max(0, viewport.top - overscan);
    const to = viewport.top + viewport.size + overscan;
    for (
      let index = search(starts, sizes, from);
      index < keys.length && starts[index] < to;
      index++
    ) {
      items.push({
        index,
        key: keys[index],
        start: starts[index],
        size: sizes[index],
      });
    }
  }

  const offsetOf = useCallback(
    (index: number) => layout.current.starts[index] ?? 0,
    [],
  );
  const sizeOf = useCallback(
    (index: number) => layout.current.sizes[index] ?? 0,
    [],
  );
  const indexAt = useCallback((offset: number) => {
    const { starts: s, sizes: z } = layout.current;
    return s.length === 0 ? -1 : search(s, z, offset);
  }, []);

  const scrollIntoView = useCallback(
    (index: number, inset = 0) => {
      const element = scrollRef.current;
      const { starts: s, sizes: z } = layout.current;
      if (!element || index < 0 || index >= s.length) return;
      const top = s[index];
      const bottom = top + z[index];
      if (top - inset < element.scrollTop) {
        element.scrollTop = Math.max(
          0,
          top - inset - (index === 0 ? paddingStart : 0),
        );
      } else if (bottom > element.scrollTop + element.clientHeight) {
        element.scrollTop =
          bottom -
          element.clientHeight +
          (index === s.length - 1 ? paddingEnd : 0);
      }
    },
    [scrollRef, paddingStart, paddingEnd],
  );

  return {
    items,
    totalSize,
    scrollTop: viewport.top,
    viewportSize: viewport.size,
    measureRef,
    offsetOf,
    sizeOf,
    indexAt,
    scrollIntoView,
  };
}
