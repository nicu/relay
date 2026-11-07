import { useMemo, type ReactNode } from 'react';
import type { Issue } from '../../shared/data/models';
import { standupPlaces } from '../../shared/standup';
import { useStandup, useStandupIssues } from '../data/useStandup';
import { standupGroups, standupTag } from '../view-models/standup';
import { IssuesViewContainer } from './IssuesPageContainer';
import { IssueTimesTimelineContainer } from './IssueTimesTimelineContainer';

/**
 * The Activity page's Standup view (docs/plans/standup.md): the day's
 * standup issues as My work draws them (list, board, calendar or timeline: how
 * long each has been the user's and in progress; the filter
 * bar; View's groupings, Standup's Yesterday, Today and Blockers first),
 * each issue once with its activity as a pill. Picking one shows it in the
 * side panel, with what it rests on.
 */
export function StandupViewContainer({
  date,
  header,
}: {
  date: string;
  /** The Activity page's header: its day stepper and views. */
  header: ReactNode;
}) {
  const standup = useStandup(date).data;
  const issues = useStandupIssues(date);
  const places = useMemo(
    () => (standup ? standupPlaces(standup) : new Map()),
    [standup],
  );
  const ownGrouping = useMemo(
    () =>
      standup && {
        value: 'standup' as const,
        groups: (shown: Issue[]) => standupGroups(standup, shown),
      },
    [standup],
  );
  const tagOf = useMemo(
    () => (issue: Issue) => {
      const place = places.get(issue.key);
      return place && standupTag(place.line);
    },
    [places],
  );

  return (
    <IssuesViewContainer
      viewId="activity"
      title="Standup"
      read={issues}
      header={header}
      ownGrouping={ownGrouping || undefined}
      tagOf={tagOf}
      timeline={(list, _shown, rows) => (
        <IssueTimesTimelineContainer list={list} rows={rows} />
      )}
      storageKey="relay.standup"
      loading="Reading your activity"
      empty={{
        title: 'Nothing to report',
        detail: standup?.empty ?? 'No activity for this day.',
      }}
    />
  );
}
