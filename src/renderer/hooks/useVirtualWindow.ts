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
  /**
   * `scrollRef` doesn't scroll: the list sits in the nearest scrolling
   * ancestor, below other content (a page's header). Its window is that
   * scroller's viewport from where the list starts, less the top a sticky bar
   * covers (`--virtual-sticky-top`, read from the list's own style).
   */
  outerScroll?: boolean;
  /**
   * Stays at the end (a chat): while the view is at the bottom, or within
   * a row of it, rows that come or grow keep it there; scrolled up to read,
   * it stays put. It starts at the end.
   */
  followEnd?: boolean;
}

export interface VirtualWindow {
  items: VirtualItem[];
  totalSize: number;
  scrollTop: number;
  viewportSize: number;
  /**
   * The scroll position read from the scroller now, in the list's content
   * (`scrollTop` is the last render's, stale right after a programmatic
   * scroll).
   */
  liveScrollTop: () => number;
  /** Ref callback for a rendered row, so its real size is measured. */
  measureRef: (element: HTMLElement | null) => void;
  offsetOf: (index: number) => number;
  sizeOf: (index: number) => number;
  /** Index of the row at a content offset. */
  indexAt: (offset: number) => number;
  /**
   * Scrolls the least needed to show a row below an `inset` (sticky rows).
   * `start`: a row out of view goes to the top instead (an entry to read).
   */
  scrollIntoView: (
    index: number,
    inset?: number,
    align?: 'nearest' | 'start',
  ) => void;
  /** Scrolls to the end; with `followEnd`, it follows the end again. */
  scrollToEnd: () => void;
}

/** The nearest ancestor that scrolls vertically. */
function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * Where the list's rows scroll: its own box, or (with `outerScroll`) the
 * scroller around it. `origin` is where the list's content starts in the
 * scroller's content, less the covered top; `covered` that top's height.
 */
function frameOf(element: HTMLElement, outer: boolean) {
  if (!outer) return { scroller: element, origin: 0, covered: 0 };
  const scroller = scrollerOf(element);
  if (!scroller) return { scroller: element, origin: 0, covered: 0 };
  const covered =
    parseFloat(
      getComputedStyle(element).getPropertyValue('--virtual-sticky-top'),
    ) || 0;
  const offset =
    element.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop;
  return { scroller, origin: offset - covered, covered };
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
  outerScroll = false,
  followEnd = false,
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

  // `followEnd`: whether the view is at the end, as the user last left it.
  // Any move up lets go; reaching the bottom again follows.
  const following = useRef(true);
  const follow = useRef(followEnd);
  follow.current = followEnd;
  const toEnd = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const { scroller } = frameOf(element, outerScroll);
    const end = scroller.scrollHeight - scroller.clientHeight;
    if (scroller.scrollTop < end) scroller.scrollTop = end;
  }, [scrollRef, outerScroll]);

  // Track scroll position and viewport size: the list's own, or its part of
  // the outer scroller's (which moves when the content above it resizes).
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const { scroller } = frameOf(element, outerScroll);
    const read = () => {
      const { origin, covered } = frameOf(element, outerScroll);
      const top = scroller.scrollTop - origin;
      const size = scroller.clientHeight - covered;
      setViewport((current) =>
        current.top === top && current.size === size ? current : { top, size },
      );
    };
    read();
    // Scrolling says whether it follows the end: at the bottom it does; a
    // move up (not the content shrinking under it) lets go.
    let last = scroller.scrollTop;
    const onScroll = () => {
      read();
      const top = scroller.scrollTop;
      const up = top < last;
      last = top;
      if (!follow.current) return;
      if (scroller.scrollHeight - top - scroller.clientHeight <= 1)
        following.current = true;
      else if (up) following.current = false;
    };
    // The wheel lets go at once, before its scroll event: a render in
    // between (an answer streaming) would otherwise pull it back down.
    const onWheel = (event: WheelEvent) => {
      if (follow.current && event.deltaY < 0) following.current = false;
    };
    // A resize (the window, the box under it growing) keeps it at the end.
    const onResize = () => {
      read();
      if (follow.current && following.current) toEnd();
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });
    const observer = new ResizeObserver(onResize);
    observer.observe(scroller);
    if (scroller !== element) {
      for (const child of scroller.children) observer.observe(child);
    }
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('wheel', onWheel);
      observer.disconnect();
    };
  }, [scrollRef, outerScroll, toEnd]);

  // Following the end: rows that came or were measured taller keep it there.
  useLayoutEffect(() => {
    if (followEnd && following.current) toEnd();
  });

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
        const { scroller, origin } = frameOf(element, outerScroll);
        const oldSize = previous ?? layout.current.sizes[index];
        if (
          origin + layout.current.starts[index] + oldSize <=
          scroller.scrollTop
        ) {
          scroller.scrollTop += size - oldSize;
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

  const liveScrollTop = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return 0;
    const { scroller, origin } = frameOf(element, outerScroll);
    return scroller.scrollTop - origin;
  }, [scrollRef, outerScroll]);

  const scrollIntoView = useCallback(
    (index: number, inset = 0, align: 'nearest' | 'start' = 'nearest') => {
      const element = scrollRef.current;
      const { starts: s, sizes: z } = layout.current;
      if (!element || index < 0 || index >= s.length) return;
      // In the scroller's content, and its height below the covered top.
      const { scroller, origin, covered } = frameOf(element, outerScroll);
      const top = origin + s[index];
      const bottom = top + z[index];
      const size = scroller.clientHeight - covered;
      if (align === 'start') {
        // In view already when its top shows, with half of it above the end.
        const shown =
          top - inset >= scroller.scrollTop &&
          top < scroller.scrollTop + size - z[index] / 2;
        if (!shown) scroller.scrollTop = Math.max(0, top - inset);
        return;
      }
      if (top - inset < scroller.scrollTop) {
        scroller.scrollTop = Math.max(
          0,
          top - inset - (index === 0 ? paddingStart : 0),
        );
      } else if (bottom > scroller.scrollTop + size) {
        scroller.scrollTop =
          bottom - size + (index === s.length - 1 ? paddingEnd : 0);
      }
    },
    [scrollRef, paddingStart, paddingEnd, outerScroll],
  );

  const scrollToEnd = useCallback(() => {
    following.current = true;
    toEnd();
  }, [toEnd]);

  return {
    items,
    totalSize,
    scrollTop: viewport.top,
    viewportSize: viewport.size,
    liveScrollTop,
    measureRef,
    offsetOf,
    sizeOf,
    indexAt,
    scrollIntoView,
    scrollToEnd,
  };
}
