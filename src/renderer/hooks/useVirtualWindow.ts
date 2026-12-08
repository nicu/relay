import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import {
  rowEndingAfter,
  rowLayout,
  rowsBetween,
  scrollTopToReveal,
  type VirtualItem,
} from '../lib/virtualList';

export type { VirtualItem };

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
  const [version, setVersion] = useState(0);

  const { starts, sizes, totalSize } = rowLayout(
    keys.length,
    (index) =>
      (measure && measured.current.get(keys[index])) || estimateSize(index),
    { gap, paddingStart, paddingEnd },
  );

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
    // A scroll draws the rows it brings into view before the frame is
    // painted: rendered later, a fast scroll shows blank space until the
    // list catches up.
    const readNow = () => flushSync(read);
    read();
    // Scrolling says whether it follows the end: at the bottom it does; a
    // move up (not the content shrinking under it) lets go.
    let last = scroller.scrollTop;
    const onScroll = () => {
      readNow();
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

  // A row's real height: kept by key, and a row above the viewport that
  // changed height keeps the view in place. Whether it changed.
  const record = useRef<(key: string, size: number) => boolean>(() => false);
  record.current = (key, size) => {
    const previous = measured.current.get(key);
    if (previous === size) return false;
    const element = scrollRef.current;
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
    return true;
  };

  // One observer per list measures every rendered row as it changes later
  // (a card's text wrapping on a resize). Created on first use: row refs
  // attach during commit, before any effect of this render runs.
  const observer = useRef<ResizeObserver | null>(null);
  const onResize = useRef<ResizeObserverCallback>(() => {});
  onResize.current = (entries) => {
    let changed = false;
    for (const entry of entries) {
      const key = (entry.target as HTMLElement).dataset.virtualKey;
      if (key === undefined) continue;
      const size = Math.round(
        entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height,
      );
      if (record.current(key, size)) changed = true;
    }
    if (changed) setVersion((version) => version + 1);
  };

  // Rows drawn for the first time are measured before the frame is painted:
  // laid out at the guess, the observer's size arrives a frame late, and
  // taller rows (wrapping cards) overlap until then. Re-rendering from a
  // layout effect lays them out again before anything shows.
  const rendered = useRef(new Set<HTMLElement>());
  useLayoutEffect(() => {
    if (!measure) return;
    let changed = false;
    for (const row of rendered.current) {
      const key = row.dataset.virtualKey;
      if (key === undefined || measured.current.has(key)) continue;
      const size = Math.round(row.getBoundingClientRect().height);
      if (size > 0 && record.current(key, size)) changed = true;
    }
    if (changed) setVersion((version) => version + 1);
  }, [measure, keys, viewport, version]);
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
      rendered.current.add(element);
      return () => {
        current.unobserve(element);
        rendered.current.delete(element);
      };
    },
    [measure],
  );

  const items = rowsBetween(
    { starts, sizes },
    keys,
    Math.max(0, viewport.top - overscan),
    viewport.top + viewport.size + overscan,
  );

  const offsetOf = useCallback(
    (index: number) => layout.current.starts[index] ?? 0,
    [],
  );
  const sizeOf = useCallback(
    (index: number) => layout.current.sizes[index] ?? 0,
    [],
  );
  const indexAt = useCallback((offset: number) => {
    return layout.current.starts.length === 0
      ? -1
      : rowEndingAfter(layout.current, offset);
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
      const next = scrollTopToReveal({
        top: origin + s[index],
        size: z[index],
        inset,
        scrollTop: scroller.scrollTop,
        viewport: scroller.clientHeight - covered,
        leadPadding: index === 0 ? paddingStart : 0,
        trailPadding: index === s.length - 1 ? paddingEnd : 0,
        align,
      });
      if (next !== null) scroller.scrollTop = next;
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
