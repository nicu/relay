import { useEffect, useRef, useState } from 'react';
import type { MenuEntry, MenuPages } from './useContextMenu';

/** A menu's pages wait for typing to pause this long (`useMenuSearch`'s). */
const TYPE_DELAY = 150;

interface Read {
  needle: string;
  limit: number;
}

/**
 * A menu level's rows read in pages (`MenuOptions.pages`): the first
 * `limit` for what's typed, `limit` growing by a page as the list nears its
 * end (`loadMore`). Typing starts again from one page, once it pauses;
 * meanwhile the rows shown stay and `busy` says a search is on its way.
 */
export function useMenuPages(pages: MenuPages | undefined, needle: string) {
  const size = pages?.size ?? 0;
  const [want, setWant] = useState<Read>({ needle, limit: size });
  // What's typed now asks for one page of it.
  if (pages && want.needle !== needle) setWant({ needle, limit: size });
  const [got, setGot] = useState<
    Read & { entries: MenuEntry[]; more: boolean }
  >();
  const lastNeedle = useRef<string | null>(null);

  useEffect(() => {
    if (!pages) return;
    let current = true;
    // New words wait for typing to pause; another page reads at once.
    const typed =
      lastNeedle.current !== null && lastNeedle.current !== want.needle;
    lastNeedle.current = want.needle;
    const timer = setTimeout(
      () =>
        void pages
          .read(want.needle, want.limit)
          .catch(() => ({ entries: [], more: false }))
          .then((read) => current && setGot({ ...want, ...read })),
      typed ? TYPE_DELAY : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [pages, want]);

  const settled = !!got && got.needle === want.needle;
  return {
    /** The rows read so far (the last search's while a new one comes). */
    entries: got?.entries ?? [],
    /** More follow what's read. */
    more: settled && got.more,
    /** Words typed whose rows haven't come yet. */
    busy: !!pages && !settled,
    /** The next page is on its way. */
    loading: settled && got.limit !== want.limit,
    /** Reads a page more, unless one is on its way or none follow. */
    loadMore: () => {
      if (!settled || !got.more || got.limit !== want.limit) return;
      setWant((now) => ({ ...now, limit: now.limit + size }));
    },
  };
}
