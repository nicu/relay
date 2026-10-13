import { useEffect } from 'react';
import { useMutation } from '../data/useMutation';

// Seen marks sent this session, by issue: a reopened issue counts from here
// even before its cached details catch up.
const seenLocally = new Map<string, number>();
// A mark waits a tick so a remount of the same issue (StrictMode) cancels it.
const pendingSeen = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * When the user last saw an issue, before this look (`stored` is its
 * details' `seenAt`): comments and changes after it are new; null, nothing
 * is. Leaving the issue (another one, or the view closing) marks it seen,
 * so its New markers hold while it's open.
 */
export function useIssueSeen(issueKey: string, stored: number | null) {
  const markSeen = useMutation('issueMarkSeen', { undoable: false });
  const runMarkSeen = markSeen.run;
  useEffect(() => {
    const pending = pendingSeen.get(issueKey);
    if (pending !== undefined) {
      clearTimeout(pending);
      pendingSeen.delete(issueKey);
    }
    return () => {
      pendingSeen.set(
        issueKey,
        setTimeout(() => {
          pendingSeen.delete(issueKey);
          seenLocally.set(issueKey, Date.now());
          void runMarkSeen({ key: issueKey });
        }, 0),
      );
    };
  }, [issueKey, runMarkSeen]);

  const local = seenLocally.get(issueKey);
  return local !== undefined ? Math.max(local, stored ?? 0) : stored;
}
