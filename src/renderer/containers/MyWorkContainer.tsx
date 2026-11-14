import { useEffect, useMemo } from 'react';
import { isoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { handoverNotice } from '../../shared/handover';
import { useHandover } from '../data/useHandover';
import { useIssueList } from '../data/useIssueList';
import { runCommand } from '../hooks/useCommands';
import { takeHandoverAsk, useHandoverAsked } from '../hooks/useHandoverDrafts';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { Button, Notice } from '../primitives';
import { handoverGroups, handoverTag } from '../view-models/handover';
import { IssuesViewContainer } from './IssuesPageContainer';
import { IssueTimesTimelineContainer } from './IssueTimesTimelineContainer';

const MY_WORK_EMPTY = {
  title: 'Nothing assigned to you',
  detail: 'Issues assigned to you in Jira show up here.',
};

/**
 * My work: the user's issues. On the last working day before a day off
 * (shared/handover.ts), a notice says who waits, Prepare handover
 * (`handover.prepare`) shows the Handover pane, and View › Grouping offers
 * Handover (Others wait on you, Only you), each waiting issue's reason as
 * its pill.
 */
export function MyWorkContainer() {
  const { shortcutFor } = usePlatform();
  const read = useIssueList('assigned');
  const date = isoDate(new Date(useNow()));
  const handover = useHandover(date).data;
  const absent = handover?.absence ? handover : null;

  // Asked for from elsewhere: the panel opens once My work shows.
  const asked = useHandoverAsked();
  useEffect(() => {
    if (takeHandoverAsk()) void runCommand('view.showInspector', undefined);
  }, [asked]);

  const ownGrouping = useMemo(
    () =>
      absent
        ? {
            value: 'handover' as const,
            // Only once picked (Prepare handover, View › Grouping).
            preferred: false,
            groups: (shown: Issue[]) => handoverGroups(absent, shown),
          }
        : undefined,
    [absent],
  );
  const tagOf = useMemo(() => {
    const waiting = new Map(
      (absent?.waiting ?? []).map((item) => [item.key, item]),
    );
    return (issue: Issue) => {
      const item = waiting.get(issue.key);
      return item && handoverTag(item);
    };
  }, [absent]);
  const notice = absent && handoverNotice(absent);

  return (
    <IssuesViewContainer
      viewId="my-work"
      title="My work"
      read={read}
      withDrafts
      storageKey="relay.issues"
      loading="Loading your issues"
      empty={MY_WORK_EMPTY}
      ownGrouping={ownGrouping}
      tagOf={absent ? tagOf : undefined}
      notice={
        notice && (
          <Notice
            testId="handover-notice"
            icon="calendar"
            tone="warning"
            actions={
              <Button
                testId="handover-prepare"
                variant="primary"
                size="sm"
                shortcut={shortcutFor('handover.prepare')}
                onClick={() => void runCommand('handover.prepare', undefined)}
              >
                Prepare handover
              </Button>
            }
          >
            {notice}
          </Notice>
        )
      }
      // How long each issue has been yours and in progress.
      timeline={(list, _shown, rows) => (
        <IssueTimesTimelineContainer list={list} rows={rows} />
      )}
    />
  );
}
