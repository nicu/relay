import { useMemo } from 'react';
import { isoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { dayOffNotice } from '../../shared/handover';
import { useHandover } from '../data/useHandover';
import { useIssueList } from '../data/useIssueList';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useMyWorkViews } from '../hooks/useMyWorkViews';
import { useNow } from '../hooks/useNow';
import { Notice } from '../primitives';
import { handoverTag } from '../view-models/handover';
import { IssuesViewContainer } from './IssuesPageContainer';
import { IssueTimesTimelineContainer } from './IssueTimesTimelineContainer';

const MY_WORK_EMPTY = {
  title: 'Nothing assigned to you',
  detail: 'Issues assigned to you in Jira show up here.',
};

/**
 * My work: the user's issues, each one someone waits on with who as its
 * pill (shared/handover.ts: a review asked, a mention, a release due; what
 * it blocks is the row's own red pill, and the red banner over it when
 * picked, `HandoverReasonContainer`). On the last working day before a day
 * off a notice says so.
 */
export function MyWorkContainer() {
  const read = useIssueList('assigned');
  const date = isoDate(new Date(useNow()));
  // From the calendar alone: My work reads no issue for it.
  const notice = dayOffNotice(date, useCalendarPrefs());
  const handover = useHandover(date).data;
  const tagOf = useMemo(() => {
    const waiting = new Map(
      (handover?.waiting ?? []).map((item) => [item.key, item]),
    );
    return (issue: Issue) => {
      const item = waiting.get(issue.key);
      return item && handoverTag(item);
    };
  }, [handover]);

  return (
    <IssuesViewContainer
      viewId="my-work"
      title="My work"
      read={read}
      withDrafts
      storageKey="relay.issues"
      loading="Loading your issues…"
      empty={MY_WORK_EMPTY}
      tagOf={tagOf}
      views={useMyWorkViews('my-work')}
      notice={
        notice && (
          <Notice testId="handover-notice" icon="calendar" tone="warning">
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
