import type { Topic } from '../../shared/data/topics';
import { queryClient } from '../data/client';
import { useCommandHandler } from './useCommands';

/**
 * `view.refresh` (⌘R): every topic a read on show in this window depends on
 * (the page's list, the epic, the open issue and its thread, the inbox,
 * worklogs) is read again from Jira now, however fresh. What isn't shown
 * waits for its own sync. Mount once per window.
 */
export function useViewRefresh() {
  useCommandHandler('view.refresh', () => {
    const topics = new Set(
      queryClient
        .getQueryCache()
        .findAll({ type: 'active' })
        .map((query) => query.queryKey[0])
        .filter((topic): topic is Topic => typeof topic === 'string'),
    );
    for (const topic of topics) {
      // Offline or refused: the topic's sync status says so.
      void window.relay.data.refresh(topic).catch(() => undefined);
    }
  });
}
