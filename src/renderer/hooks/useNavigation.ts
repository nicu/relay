import { useCallback, useState } from 'react';
import type { NavListItem } from '../presenters/NavListPresenter';

// Placeholder counts until the Jira sync feeds real numbers in.
const NAV_ITEMS: NavListItem[] = [
  { id: 'needs-me', label: 'Needs me', icon: 'inbox', badge: 8 },
  { id: 'board', label: 'Board', icon: 'board' },
  { id: 'outline', label: 'Outline', icon: 'outline' },
  { id: 'week', label: 'Week', icon: 'calendar' },
  { id: 'releases', label: 'Releases', icon: 'release' },
  { id: 'capture', label: 'Capture', icon: 'capture' },
];

interface History {
  stack: string[];
  index: number;
}

/** In-window navigation with back/forward history. */
export function useNavigation() {
  const [history, setHistory] = useState<History>({
    stack: [NAV_ITEMS[0].id],
    index: 0,
  });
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
    active: NAV_ITEMS.find((item) => item.id === activeId) ?? NAV_ITEMS[0],
    go,
    back,
    forward,
    canGoBack: history.index > 0,
    canGoForward: history.index < history.stack.length - 1,
  };
}
