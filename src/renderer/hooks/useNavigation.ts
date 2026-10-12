import { useCallback, useState } from 'react';
import type { NavListItem } from '../presenters/NavListPresenter';

// The fixed destinations. Other pages (an epic: `epic:ONE-12`) are reached by
// id; containers add counts.
const NAV_ITEMS: NavListItem[] = [
  { id: 'needs-me', label: 'Needs me', icon: 'inbox' },
  { id: 'my-work', label: 'My work', icon: 'my-work' },
  { id: 'searched', label: 'Searched for', icon: 'search' },
  { id: 'week', label: 'Week', icon: 'calendar' },
  { id: 'releases', label: 'Releases', icon: 'release' },
  { id: 'flow', label: 'Flow', icon: 'flow' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'assistant', label: 'Assistant', icon: 'sparkle' },
];

interface History {
  stack: string[];
  index: number;
}

/**
 * In-window navigation with back/forward history, starting on `initialId`
 * (the "Open to" setting) or Needs me.
 */
export function useNavigation(initialId: string = NAV_ITEMS[0].id) {
  const [history, setHistory] = useState<History>(() => ({
    stack: [initialId],
    index: 0,
  }));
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
    canGoBack: history.index > 0,
    canGoForward: history.index < history.stack.length - 1,
  };
}
