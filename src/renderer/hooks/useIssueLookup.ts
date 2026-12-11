import { useEffect, useState } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { topics } from '../../shared/data/topics';
import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import type { ReadResult } from '../data/useDataQuery';
import { useSyncStatus } from '../data/useSyncStatus';
import { usePlatform } from './usePlatform';
import { runCommand } from './useCommands';
import { errorMessage } from '../../shared/errors';

/**
 * An issue that isn't stored and that nothing is fetching, looked up in
 * Jira (`issues.refresh`, which the cache answers inside Sync every: not
 * found or failed too, docs/data-layer.md), wherever it's shown: its page
 * and every side panel. Returns why it isn't here once that's known
 * (Jira's reason, a discarded draft), else the read's own error; nothing
 * while it may still come. A failed read (offline, a network error, not
 * Jira saying no) is asked again after Inbox's next sync reaches Jira.
 */
export function useIssueLookup(
  issueKey: string,
  details: ReadResult<IssueDetails | null>,
): string | undefined {
  const missing =
    details.status === 'ready' && !details.data && !details.refreshing;
  // Kept with the key it was for: the same panel shows another issue
  // (Triage's inspector, Search's), and a lookup for another key is none.
  const [stored, setLookup] = useState<
    | { key: string; state: 'running' }
    | { key: string; state: 'failed'; error: string; retry: boolean }
    | null
  >(null);
  const lookup = stored?.key === issueKey ? stored : null;
  const { lastSyncedAt } = useSyncStatus(topics.inbox());
  const undoKey = usePlatform().shortcutFor('app.undo');
  useEffect(() => {
    setLookup((last) => (last?.state === 'failed' && last.retry ? null : last));
  }, [lastSyncedAt]);
  useEffect(() => {
    if (!missing || lookup) return;
    // Made here and gone (a draft discarded, a new issue dropped): Jira
    // never had it, so there's nothing to ask.
    if (isLocalIssueKey(issueKey)) {
      setLookup({
        key: issueKey,
        state: 'failed',
        error: isDraftIssueKey(issueKey)
          ? `This draft was discarded. Undo (${undoKey}) brings it back.`
          : 'This new issue was discarded before Jira had it.',
        retry: false,
      });
      return;
    }
    setLookup({ key: issueKey, state: 'running' });
    // An answer for a key no longer shown is dropped.
    const answer = (next: NonNullable<typeof stored>) =>
      setLookup((last) => (last?.key === issueKey ? next : last));
    runCommand('issues.refresh', { key: issueKey, ifStale: true }).then(
      (found) =>
        // Found: the stored issue shows as soon as the read catches up.
        answer(
          found
            ? { key: issueKey, state: 'running' }
            : {
                key: issueKey,
                state: 'failed',
                error:
                  'Jira didn’t return it: it may have moved, or you can’t see it.',
                retry: false,
              },
        ),
      (error: unknown) =>
        answer({
          key: issueKey,
          state: 'failed',
          error: errorMessage(error),
          retry: true,
        }),
    );
  }, [missing, lookup, issueKey, undoKey]);
  return lookup?.state === 'failed' ? lookup.error : details.error;
}
