import { useCallback, useState } from 'react';
import type { NavListItem } from '../presenters/NavListPresenter';

// The fixed destinations. Other pages (an epic: `epic:ONE-12`) are reached by
// id; containers add counts.
const NAV_ITEMS: NavListItem[] = [
  { id: 'needs-me', label: 'Inbox', icon: 'inbox' },
  { id: 'my-work', label: 'My work', icon: 'my-work' },
  { id: 'week', label: 'Timesheet', icon: 'calendar' },
  { id: 'activity', label: 'Activity', icon: 'history' },
  { id: 'mail', label: 'Mail', icon: 'mail' },
  { id: 'rules', label: 'Rules', icon: 'flow' },
  { id: 'recipes', label: 'Recipes', icon: 'recipe' },
  { id: 'assistant', label: 'Assistant', icon: 'sparkle' },
  // Development builds only (store `dev.logs`).
  { id: 'logs', label: 'Logs', icon: 'list' },
  { id: 'analyzer', label: 'Analyzer', icon: 'search' },
];

interface History {
  stack: string[];
  index: number;
}

/**
 * In-window navigation with back/forward history, starting on `initialId`
 * (the "Open to" setting) or Inbox, or on a history kept from before (a
 * reload or restart, "Where you left off") when it ends on that page.
 */
export function useNavigation(
  initialId: string = NAV_ITEMS[0].id,
  restored?: History | null,
) {
  const [history, setHistory] = useState<History>(() =>
    restored && restored.stack[restored.index] === initialId
      ? restored
      : { stack: [initialId], index: 0 },
  );
  const activeId = history.stack[history.index];

  const go = useCallback((id: string) => {
    setHistory(({ stack, index }) =>
      stack[index] === id
        ? { stack, index }
        : { stack: [...stack.slice(0, index + 1), id], index: index + 1 },
    );
  }, []);

  const back = useCallback(() => {
    setHistory((current) => ({
      ...current,
      index: Math.max(0, current.index - 1),
    }));
  }, []);

  /**
   * Drops pages from the history (closed tabs). Showing one of them goes back
   * to the nearest earlier page left; with none, to `fallback`.
   */
  const remove = useCallback((ids: string[], fallback?: string) => {
    const gone = new Set(ids);
    setHistory(({ stack, index }) => {
      const kept = stack.filter((id) => !gone.has(id));
      // No two equal pages in a row once the ones between are gone.
      const compact = kept.filter((id, i) => i === 0 || kept[i - 1] !== id);
      const before = stack
        .slice(0, index + 1)
        .filter((id) => !gone.has(id))
        .filter((id, i, all) => i === 0 || all[i - 1] !== id).length;
      let next = {
        stack: compact.length > 0 ? compact : [NAV_ITEMS[0].id],
        index: Math.max(0, before - 1),
      };
      if (gone.has(stack[index]) && before === 0 && fallback) {
        next = { stack: [fallback, ...compact], index: 0 };
      }
      return next;
    });
  }, []);

  /** A page's id changed (a new issue got its Jira key): the history follows. */
  const rename = useCallback((from: string, to: string) => {
    setHistory(({ stack, index }) => ({
      stack: stack.map((id) => (id === from ? to : id)),
      index,
    }));
  }, []);

  const forward = useCallback(() => {
    setHistory((current) => ({
      ...current,
      index: Math.min(current.stack.length - 1, current.index + 1),
    }));
  }, []);

  return {
    items: NAV_ITEMS,
    activeId,
    /** The fixed destination being shown, if it is one. */
    active: NAV_ITEMS.find((item) => item.id === activeId),
    go,
    back,
    forward,
    remove,
    rename,
    canGoBack: history.index > 0,
    canGoForward: history.index < history.stack.length - 1,
    /** Back and forward as they stand, for keeping across restarts. */
    history,
  };
}
