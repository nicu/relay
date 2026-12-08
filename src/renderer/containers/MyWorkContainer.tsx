import { useMemo } from 'react';
import { isoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { blockingNotice, dayOffNotice } from '../../shared/handover';
import { nextSections } from '../../shared/next-up';
import { useHandover } from '../data/useHandover';
import { useIssueList } from '../data/useIssueList';
import { useUpcomingReleases } from '../data/useUpcomingReleases';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useMyWorkViews } from '../hooks/useMyWorkViews';
import { useNow } from '../hooks/useNow';
import { Notice } from '../primitives';
import { handoverTag, nextGroups } from '../view-models/handover';
import { IssuesViewContainer } from './IssuesPageContainer';
import { IssueTimesTimelineContainer } from './IssueTimesTimelineContainer';

const MY_WORK_EMPTY = {
  title: 'Nothing assigned to you',
  detail:
    'Issues assigned to you show up here; New issue in the header adds one.',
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
  // An open issue of yours that blocks someone: said here, not as a badge.
  const blocks = useMemo(
    () =>
      blockingNotice(
        (read.data ?? []).filter((issue) => issue.status.category !== 'done'),
      ),
    [read.data],
  );
  const handover = useHandover(date).data;
  const releases = useUpcomingReleases().data;
  const views = useMyWorkViews('my-work');
  // Next (View › Grouping, offered only here, and shown until another is
  // picked): from the handover, statuses and releases already read, no Jira
  // request.
  const ownGrouping = useMemo(
    () => ({
      value: 'next' as const,
      groups: (shown: Issue[]) =>
        nextGroups(
          shown,
          nextSections(shown, {
            waiting: handover?.waiting ?? [],
            releases: releases ?? [],
          }),
        ),
    }),
    [handover, releases],
  );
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
      views={views}
      tagOf={tagOf}
      ownGrouping={ownGrouping}
      notice={
        (notice || blocks) && (
          <>
            {blocks && (
              <Notice testId="blocking-notice" icon="warning" tone="warning">
                {blocks}
              </Notice>
            )}
            {notice && (
              <Notice testId="handover-notice" icon="calendar" tone="warning">
                {notice}
              </Notice>
            )}
          </>
        )
      }
      // How long each issue has been yours and in progress.
      timeline={(list, _shown, rows) => (
        <IssueTimesTimelineContainer list={list} rows={rows} />
      )}
    />
  );
}
