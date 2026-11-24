import { runCommand } from './useCommands';
import { useStore } from './useStore';

/**
 * A page's filter switch (Inbox's `All | Unread`, the Rules page's), kept by
 * main per view (store `views`, docs/ui-structure.md › View state) and
 * changed by `views.set`, so it runs headless and every window agrees.
 * Unset: `fallback` (the switch's first choice).
 */
export function useListFilter<F extends string = string>(
  view: string,
  fallback = 'all' as F,
): [F, (filter: F) => void] {
  const kept = useStore('views')[view]?.filter as F | undefined;
  const set = (filter: F) =>
    void runCommand('views.set', {
      view,
      change: { filter: filter === fallback ? undefined : filter },
    });
  return [kept ?? fallback, set];
}

const NONE: readonly string[] = [];

/**
 * The view id a page's storage key names (`relay.project:PAY` →
 * `project:PAY`): its key in store `views`.
 */
export const viewIdOf = (storageKey: string) =>
  storageKey.replace(/^relay\./, '');

/**
 * A view's folded groups (store `views`), folded and unfolded by
 * `views.toggleFold`; `setFolded` puts them all at once.
 */
export function useViewFolds(view: string) {
  const folded = useStore('views')[view]?.folded ?? NONE;
  return {
    folded,
    toggle: (group: string) =>
      void runCommand('views.toggleFold', { view, group }),
    setFolded: (next: readonly string[]) =>
      void runCommand('views.set', { view, change: { folded: [...next] } }),
  };
}
