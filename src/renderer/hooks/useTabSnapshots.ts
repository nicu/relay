import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  readInboxCursor,
  setInboxCursor,
  subscribeInboxCursor,
} from './useInboxCursor';
import { readPeek, setPeek, subscribePeek } from './usePeek';
import {
  readIssueCursor,
  setIssueCursor,
  subscribeIssueCursor,
  type IssueCursor,
} from './useIssueCursor';

/**
 * What a tab's page was showing, put back when it shows again after
 * unmounting (docs/ui-structure.md › Tabs): the open issue and Inbox item
 * (the page's cursors, which also bring their rows into view), whether a
 * peek was open, and how far each of its lists was scrolled.
 */
interface Snapshot {
  issue: IssueCursor;
  inbox: string | null;
  /** Inbox opened that item by itself: shown again, it stays unread. */
  inboxBySelf: string | null;
  /** The page a peek was open on. */
  peek: string | null;
  /** Each scrolled list's offset, in document order. */
  scroll: number[];
}

/** One window's snapshots, by tab id; a closed tab's go. */
const snapshots = new Map<string, Snapshot>();

/**
 * A draft got its Jira key: the tabs not shown now find it under the new
 * one when they show again (the shown one's cursor follows in useWindowPage).
 */
export function renameInSnapshots(from: string, to: string) {
  for (const [tab, saved] of snapshots) {
    if (saved.issue.key === from)
      snapshots.set(tab, { ...saved, issue: { ...saved.issue, key: to } });
  }
}

/** The lists a page scrolls (`VirtualListLayout`'s viewports, `data-page-keys`). */
const scrollersIn = (root: Element | null) =>
  root ? [...root.querySelectorAll<HTMLElement>('[data-page-keys]')] : [];

/**
 * Keeps the shown tab's snapshot as it changes, and puts a tab's back when
 * it shows again. `root` is the page area; `open` the tabs still open.
 */
export function useTabSnapshots(
  shown: string | null,
  open: readonly string[],
  root: () => Element | null,
) {
  // The shown tab's snapshot, kept as it changes: the cursors when they
  // move, the scroll when a list scrolls. Read later, the old page is gone.
  const current = useRef(shown);
  current.current = shown;
  // Until a tab just shown has its snapshot back, what its page does on
  // mounting isn't recorded over it.
  const restored = useRef<string | null>(null);
  const restoring = useRef(false);
  restoring.current = shown !== restored.current;
  useEffect(() => {
    const record = () => {
      const tab = current.current;
      if (!tab || restoring.current) return;
      const was = snapshots.get(tab);
      snapshots.set(tab, {
        issue: readIssueCursor(),
        inbox: readInboxCursor().current,
        inboxBySelf: readInboxCursor().openedBySelf,
        peek: readPeek(),
        scroll: was?.scroll ?? [],
      });
    };
    const onScroll = (event: Event) => {
      const tab = current.current;
      const page = root();
      if (!tab || restoring.current || !page) return;
      if (!(event.target instanceof Element)) return;
      if (!page.contains(event.target)) return;
      const was = snapshots.get(tab);
      snapshots.set(tab, {
        issue: was?.issue ?? readIssueCursor(),
        inbox: was?.inbox ?? readInboxCursor().current,
        inboxBySelf: was ? was.inboxBySelf : readInboxCursor().openedBySelf,
        peek: was?.peek ?? readPeek(),
        scroll: scrollersIn(page).map((el) => el.scrollTop),
      });
    };
    const off = [
      subscribeIssueCursor(record),
      subscribeInboxCursor(record),
      subscribePeek(record),
    ];
    document.addEventListener('scroll', onScroll, true);
    return () => {
      for (const unsubscribe of off) unsubscribe();
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [root]);

  // Shown again: its cursors back before the page's effects settle, its
  // lists' scroll once they've laid out.
  useLayoutEffect(() => {
    if (!shown || restored.current === shown) return;
    // The window's first tab keeps what it opened on (Where you left off).
    const first = restored.current === null;
    restored.current = shown;
    restoring.current = false;
    const saved = snapshots.get(shown);
    if (!saved) {
      // A new tab: nothing of the tab before it selected.
      if (!first) {
        setIssueCursor({ view: null, key: null });
        setInboxCursor({ current: null });
        setPeek(null);
      }
      return;
    }
    setIssueCursor(saved.issue);
    setInboxCursor({
      current: saved.inbox,
      openedBySelf: saved.inboxBySelf,
    });
    setPeek(saved.peek);
    const frame = requestAnimationFrame(() => {
      scrollersIn(root()).forEach((el, i) => {
        if (saved.scroll[i] !== undefined) el.scrollTop = saved.scroll[i];
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, root]);

  // A closed tab's snapshot goes.
  useEffect(() => {
    const left = new Set(open);
    for (const id of snapshots.keys()) if (!left.has(id)) snapshots.delete(id);
  }, [open]);
}
