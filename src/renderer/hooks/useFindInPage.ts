import { useCallback, useEffect, useRef, useState } from 'react';
import {
  findAll,
  matchCountLabel,
  matchQuote,
  stepMatch,
  type FindRun,
} from '../../shared/find-text';
import {
  FIND_SOURCE_ATTR,
  findSources,
  onFindSourcesChange,
  type FindSource,
} from '../lib/findSources';
import { holdFocus } from '../primitives';
import { useCommandHandler } from './useCommands';

// Find in page (⌘F): the window searches the text it shows, in every region
// that's `findable` (the page, the side panel), and marks the matches with
// CSS highlights (`::highlight(find-match)` in base.css), so the DOM React
// owns never changes. While the bar is open, any change to the page (a
// navigation, a sync, a virtual list scrolling rows in) searches again.
//
// A virtual list with item text (a find source, `lib/findSources`) is
// searched from data instead, rows out of sight included: a match there is
// known by its row and its place in it, so rows coming and going never
// renumber it, and stepping to one scrolls its row in before it's painted.

const MATCH = 'find-match';
const CURRENT = 'find-current';
/** Text nobody reads as the page's: the find bar, code, form values. */
const SKIP_IN_ROW =
  '[data-find-skip], script, style, textarea, input, select, [inert]';
/** The page's text, less what its sources search themselves. */
const SKIP = `${SKIP_IN_ROW}, [${FIND_SOURCE_ATTR}]`;
/** Batches a burst of changes (a list re-rendering) into one search. */
const RESEARCH_MS = 80;
/** Times a list is asked to scroll a match's row in before giving up. */
const ARRIVALS = 5;

/** One region's text, joined, with where each text node starts in it. */
interface Joined {
  text: string;
  nodes: Text[];
  starts: number[];
}

function joinText(root: Element, skip: string): Joined {
  const shown = new Map<Element, boolean>();
  const isShown = (el: Element) => {
    let value = shown.get(el);
    if (value === undefined) {
      value =
        !el.closest(skip) && el.checkVisibility({ visibilityProperty: true });
      shown.set(el, value);
    }
    return value;
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.nodeValue && node.parentElement && isShown(node.parentElement)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  });
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text);
    starts.push(text.length);
    text += node.nodeValue;
  }
  return { text, nodes, starts };
}

/** The text node and offset at `at` in the joined text. */
function pointAt(joined: Joined, at: number, end: boolean): [Text, number] {
  let lo = 0;
  let hi = joined.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    // A match's end sits at the end of the node before, not the start of
    // the next, so it never spans an empty edge.
    const start = joined.starts[mid];
    if (end ? start < at : start <= at) lo = mid;
    else hi = mid - 1;
  }
  return [joined.nodes[lo], at - joined.starts[lo]];
}

function searchIn(root: Element, query: string, skip: string): Range[] {
  const ranges: Range[] = [];
  const joined = joinText(root, skip);
  for (const start of findAll(joined.text, query)) {
    const range = document.createRange();
    range.setStart(...pointAt(joined, start, false));
    range.setEnd(...pointAt(joined, start + query.length, true));
    ranges.push(range);
  }
  return ranges;
}

/**
 * One match: painted while it's in the DOM (`range`); in a source's item,
 * known by that item and its place in it (`n`), in the DOM or not.
 */
interface Match {
  range: Range | null;
  source?: FindSource;
  key?: string;
  n: number;
}

const ids = new WeakMap<FindSource, number>();
let nextId = 0;
/** A source match's identity, the same while its row comes and goes. */
function idOf(match: Match) {
  if (!match.source) return null;
  let id = ids.get(match.source);
  if (id === undefined) {
    id = nextId++;
    ids.set(match.source, id);
  }
  return `${id}\u0000${match.key}\u0000${match.n}`;
}

/**
 * A source's matches: an item in the DOM is searched there (what it draws
 * is the truth; a match its words have that its drawing hides marks the
 * whole row), one out of sight from its text.
 */
function searchSource(source: FindSource, query: string): Match[] {
  const matches: Match[] = [];
  source.keys().forEach((key, index) => {
    const inData = findAll(source.textAt(index), query).length;
    const row = source.rowOf(key);
    if (row?.isConnected) {
      const ranges = searchIn(row, query, SKIP_IN_ROW);
      ranges.forEach((range, n) => matches.push({ range, source, key, n }));
      if (!ranges.length && inData) {
        const whole = document.createRange();
        whole.selectNodeContents(row);
        matches.push({ range: whole, source, key, n: 0 });
      }
    } else {
      for (let n = 0; n < inData; n++)
        matches.push({ range: null, source, key, n });
    }
  });
  return matches;
}

/** Every match on the page, in the order it's drawn. */
function searchPage(query: string): Match[] {
  const page: Match[] = [];
  for (const root of document.querySelectorAll('[data-find-region]'))
    for (const range of searchIn(root, query, SKIP)) page.push({ range, n: 0 });
  // Each source's matches go before the first page match drawn after it.
  const all: Match[] = [];
  const sources = findSources();
  let next = 0;
  for (const match of page) {
    const node = match.range!.startContainer;
    while (
      next < sources.length &&
      sources[next].element()!.compareDocumentPosition(node) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ) {
      all.push(...searchSource(sources[next++], query));
    }
    all.push(match);
  }
  while (next < sources.length)
    all.push(...searchSource(sources[next++], query));
  return all;
}

/**
 * Still on the page: a range whose text left the DOM (its row scrolled out)
 * collapses where it was, and would scroll find to an empty spot.
 */
function isDrawn(range: Range) {
  return !range.collapsed && range.startContainer.isConnected;
}

/** The first match in sight, so typing doesn't jump the page. */
function firstInView(matches: Match[]) {
  const index = matches.findIndex(({ range }) => {
    if (!range) return false;
    const rect = range.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight;
  });
  return Math.max(0, index);
}

/** The same match after a search again: its row's, or its text's place. */
function sameMatch(a: Match, b: Match) {
  if (a.source || b.source) return a.source === b.source && idOf(a) === idOf(b);
  return (
    !!a.range &&
    !!b.range &&
    a.range.startContainer === b.range.startContainer &&
    a.range.startOffset === b.range.startOffset
  );
}

/** Space kept between a slid match and its box's edge, in px. */
const SLIDE_MARGIN = 24;

/** A box sideways or down to show its match, and how to put it back. */
interface Slid {
  box: HTMLElement;
  left: number;
  top: number;
}

/**
 * The boxes between the match and its region that cut their text off (an
 * `…` line, a clamped summary): `overflow` hidden or clip, holding more
 * than they show. Innermost first.
 */
function clippingBoxes(range: Range): HTMLElement[] {
  const boxes: HTMLElement[] = [];
  let el = range.startContainer.parentElement;
  while (el && !el.hasAttribute('data-find-region')) {
    const style = getComputedStyle(el);
    const cuts = (overflow: string) =>
      overflow === 'hidden' || overflow === 'clip';
    if (
      (cuts(style.overflowX) && el.scrollWidth > el.clientWidth + 1) ||
      (cuts(style.overflowY) && el.scrollHeight > el.clientHeight + 1)
    ) {
      boxes.push(el);
    }
    el = el.parentElement;
  }
  return boxes;
}

/**
 * Slides each box that cuts the match off until it shows (`overflow: clip`
 * can't be scrolled: the bar's quote shows it instead). While slid, its `…`
 * is a plain cut (`data-find-slid` in base.css).
 */
function slideToMatch(range: Range): Slid[] {
  const slid: Slid[] = [];
  for (const box of clippingBoxes(range)) {
    if (getComputedStyle(box).overflow.includes('clip')) continue;
    const was = { box, left: box.scrollLeft, top: box.scrollTop };
    box.setAttribute('data-find-slid', '');
    const at = range.getBoundingClientRect();
    const edge = box.getBoundingClientRect();
    if (at.right > edge.right) {
      box.scrollLeft += at.right - edge.right + SLIDE_MARGIN;
    } else if (at.left < edge.left) {
      box.scrollLeft -= edge.left - at.left + SLIDE_MARGIN;
    }
    if (at.bottom > edge.bottom) box.scrollTop += at.bottom - edge.bottom;
    else if (at.top < edge.top) box.scrollTop -= edge.top - at.top;
    if (box.scrollLeft === was.left && box.scrollTop === was.top) {
      box.removeAttribute('data-find-slid');
    } else slid.push(was);
  }
  return slid;
}

function slideBack(slid: Slid[]) {
  for (const { box, left, top } of slid) {
    box.removeAttribute('data-find-slid');
    box.scrollLeft = left;
    box.scrollTop = top;
  }
}

/** The match's line, quoted, when a box cuts it off; else none. */
function quoteOf(range: Range | undefined): FindRun[] | null {
  if (!range) return null;
  // The innermost: the line itself, not the row or card around it.
  const [line] = clippingBoxes(range);
  if (!line) return null;
  const around = (
    from: Node,
    fromOffset: number,
    to: Node,
    toOffset: number,
  ) => {
    const part = document.createRange();
    part.setStart(from, fromOffset);
    part.setEnd(to, toOffset);
    return part.toString();
  };
  return matchQuote(
    around(line, 0, range.startContainer, range.startOffset),
    range.toString(),
    around(range.endContainer, range.endOffset, line, line.childNodes.length),
  );
}

/**
 * Scrolls the page's scroll areas (`overflow: auto` or `scroll`) until the
 * match is in each, as little as it takes. Not `scrollIntoView`: it would
 * also scroll the boxes that cut text off, undoing their slide.
 */
function scrollToMatch(range: Range) {
  const scrolls = (overflow: string) =>
    overflow === 'auto' || overflow === 'scroll';
  for (let el = range.startContainer.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    const at = range.getBoundingClientRect();
    const edge = el.getBoundingClientRect();
    if (scrolls(style.overflowY)) {
      if (at.bottom > edge.bottom) {
        el.scrollTop += at.bottom - edge.bottom + SLIDE_MARGIN;
      } else if (at.top < edge.top) {
        el.scrollTop -= edge.top - at.top + SLIDE_MARGIN;
      }
    }
    if (scrolls(style.overflowX)) {
      if (at.right > edge.right) el.scrollLeft += at.right - edge.right;
      else if (at.left < edge.left) el.scrollLeft -= edge.left - at.left;
    }
  }
}

/** Brings the match into sight: its boxes slid, then the page scrolled. */
function reveal(range: Range | undefined): Slid[] {
  if (!range) return [];
  const slid = slideToMatch(range);
  scrollToMatch(range);
  return slid;
}

function paint(matches: Match[], current: number) {
  CSS.highlights.set(
    MATCH,
    new Highlight(
      ...matches.flatMap(({ range }, i) =>
        range && i !== current && isDrawn(range) ? [range] : [],
      ),
    ),
  );
  const range = matches[current]?.range;
  if (range && isDrawn(range))
    CSS.highlights.set(CURRENT, new Highlight(range));
  else CSS.highlights.delete(CURRENT);
}

function clearPaint() {
  CSS.highlights.delete(MATCH);
  CSS.highlights.delete(CURRENT);
}

/** A modal (Settings, a dialog) is up: ⌘F is its own, the page waits. */
function modalOpen() {
  return !!document.querySelector('[role="dialog"][aria-modal="true"]');
}

/**
 * The window's find in page: its bar's state and the `page.find`,
 * `page.findNext`, `page.findPrevious` and `page.closeFind` handlers.
 */
export function useFindInPage() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(0);
  const [current, setCurrent] = useState(-1);
  const [quote, setQuote] = useState<FindRun[] | null>(null);
  // Asks the bar's field to take focus and select its text.
  const [focusTick, setFocusTick] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const matches = useRef<Match[]>([]);
  const currentRef = useRef(-1);
  const giveFocusBack = useRef<(() => void) | null>(null);
  const slid = useRef<Slid[]>([]);
  // The current match's row is being scrolled in: bring it into sight once
  // it's in the DOM. A list scrolls by its rows' estimated sizes, so it may
  // take a few tries (`arrivals`) to land on the row.
  const arriving = useRef(false);
  const arrivals = useRef(0);
  // Searches again soon (set while the bar is open with a query).
  const searchSoon = useRef<(() => void) | null>(null);

  const show = useCallback((next: Match[], index: number, scroll: boolean) => {
    matches.current = next;
    currentRef.current = index;
    setCount(next.length);
    setCurrent(index);
    paint(next, index);
    const match = next[index];
    const range =
      match?.range && isDrawn(match.range) ? match.range : undefined;
    // Stepping puts what was slid back first; a search again keeps it.
    if (scroll) arrivals.current = 0;
    if (scroll || arriving.current) {
      if (scroll) {
        slideBack(slid.current);
        slid.current = [];
      }
      if (range) {
        slideBack(slid.current);
        slid.current = reveal(range);
        arriving.current = false;
      } else if (match?.source && match.key && arrivals.current < ARRIVALS) {
        arrivals.current += 1;
        arriving.current = true;
        match.source.reveal(match.key);
        // Its row may come without anything else changing on the page.
        searchSoon.current?.();
      } else arriving.current = false;
    }
    setQuote(quoteOf(range));
  }, []);

  // A new query: search, starting from the first match in sight.
  useEffect(() => {
    if (!open) return;
    const found = searchPage(query);
    show(found, found.length ? firstInView(found) : -1, true);
  }, [open, query, show]);

  // The page changes under the bar: search again, keeping the current match
  // where it still is, without scrolling.
  useEffect(() => {
    if (!open || !query.trim()) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const was = matches.current[currentRef.current];
        const found = searchPage(query);
        const kept = was ? found.findIndex((m) => sameMatch(m, was)) : -1;
        const index =
          kept >= 0
            ? kept
            : Math.min(Math.max(currentRef.current, 0), found.length - 1);
        show(found, index, false);
      }, RESEARCH_MS);
    };
    searchSoon.current = again;
    const stopSources = onFindSourcesChange(again);
    const observer = new MutationObserver((mutations) => {
      const own = mutations.every((m) => {
        const el =
          m.target instanceof Element ? m.target : m.target.parentElement;
        return !!el?.closest('[data-find-skip]');
      });
      if (!own) again();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      // Not class or style: hovering rows would search on every move.
      attributeFilter: ['hidden', 'inert', 'open'],
    });
    return () => {
      clearTimeout(timer);
      searchSoon.current = null;
      stopSources();
      observer.disconnect();
    };
  }, [open, query, show]);

  // Focus the field whenever ⌘F asks, its text selected to type over.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [open, focusTick]);

  useEffect(
    () => () => {
      clearPaint();
      slideBack(slid.current);
    },
    [],
  );

  const find = useCallback(() => {
    if (modalOpen()) return;
    if (!open) giveFocusBack.current = holdFocus();
    setOpen(true);
    setFocusTick((tick) => tick + 1);
  }, [open]);

  const step = useCallback(
    (by: 1 | -1) => {
      if (!open) {
        // ⌘G with the bar closed: open it on the last query.
        find();
        return;
      }
      // From the page as it is now: a row may have left the DOM since the
      // last search (rows scroll in and out between keystrokes).
      const was = matches.current[currentRef.current];
      const found = searchPage(query);
      const kept = was ? found.findIndex((m) => sameMatch(m, was)) : -1;
      const from = kept >= 0 ? kept : currentRef.current;
      show(found, stepMatch(from, found.length, by), true);
    },
    [open, find, show, query],
  );

  const close = useCallback(() => {
    setOpen(false);
    clearPaint();
    slideBack(slid.current);
    slid.current = [];
    setQuote(null);
    arriving.current = false;
    matches.current = [];
    currentRef.current = -1;
    setCount(0);
    setCurrent(-1);
    giveFocusBack.current?.();
    giveFocusBack.current = null;
  }, []);

  const hasQuery = !!query.trim();
  useCommandHandler('page.find', find);
  useCommandHandler('page.findNext', () => step(1), hasQuery);
  useCommandHandler('page.findPrevious', () => step(-1), hasQuery);
  useCommandHandler('page.closeFind', close, open);

  return {
    open,
    query,
    setQuery,
    inputRef,
    count,
    countLabel: matchCountLabel(current, count, query),
    /** The current match's line when the page cuts it off. */
    quote,
  };
}
