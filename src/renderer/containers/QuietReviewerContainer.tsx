import { useMemo } from 'react';
import { useWaitingOn } from '../data/useTriage';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { QuietReviewerPresenter } from '../presenters/QuietReviewerPresenter';
import { quietReviewerView } from '../view-models/quietReviewer';

/**
 * A Quiet reviewer item's facts in Inbox's panel (shared/waiting.ts): what
 * it waits on and since when, and who else knows its code, each one a
 * Reassign that runs the assignee change on the issue they'd take.
 */
export function QuietReviewerContainer({ issueKey }: { issueKey: string }) {
  const waiting = useWaitingOn(issueKey).data;
  const linkFor = useIssueLinks();
  const view = useMemo(
    () => (waiting ? quietReviewerView(waiting) : null),
    [waiting],
  );
  if (!waiting || !view) return null;
  return (
    <QuietReviewerPresenter
      view={view}
      linkFor={linkFor}
      onReassign={(personId) => {
        const person = waiting.others?.find(
          (one) => one.person.id === personId,
        );
        void runCommand('issue.assignMany', {
          keys: [waiting.issue.key],
          accountId: personId,
          ...(person
            ? {
                person: {
                  name: person.person.name,
                  ...(person.person.avatarUrl
                    ? { avatarUrl: person.person.avatarUrl }
                    : {}),
                },
              }
            : {}),
        });
      }}
    />
  );
}
