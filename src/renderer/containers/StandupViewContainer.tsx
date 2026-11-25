import { useEffect, useMemo } from 'react';
import { addDays, isoDate, parseIsoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { formatDay } from '../../shared/format';
import { standupPlaces } from '../../shared/standup';
import { useStandup, useStandupIssues } from '../data/useStandup';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useActivityViews } from '../hooks/useActivityViews';
import { useNow } from '../hooks/useNow';
import { standupGroups, standupTag } from '../view-models/standup';
import { IssuesViewContainer } from './IssuesPageContainer';
import { IssueTimesTimelineContainer } from './IssueTimesTimelineContainer';

/**
 * Activity's Standup view (page `standup`, docs/plans/standup.md): the day's
 * standup issues as My work draws them (list, board, calendar or timeline: how
 * long each has been the user's and in progress; the filter
 * bar; View's groupings, Standup's Yesterday, Today and Blockers first),
 * each issue once with its activity as a pill. Picking one shows it in the
 * side panel, with what it rests on.
 */
export function StandupViewContainer() {
  // The day: the Activity page's (`standup.show` sets it), stepped here.
  const [cursor, setCursor] = useActivityCursor();
  const date = cursor.day;
  const today = isoDate(new Date(useNow()));
  const views = useActivityViews('standup');

  // A visit refreshes the activity it's made from, as Activity's does.
  useEffect(() => {
    void runCommand('activity.refresh', { ifStale: true });
  }, []);
  // Days to come have nothing to say.
  const show = (day: string) =>
    setCursor({ day: day > today ? today : day, picked: null });
  useCommandHandler('timesheet.previous', () => show(addDays(date, -1)));
  useCommandHandler('timesheet.next', () => show(addDays(date, 1)));
  useCommandHandler('timesheet.today', () => show(today));
  // The same header as My work's: title and count, then this day.
  const day = {
    label: formatDay(parseIsoDate(date)),
    stepper: {
      previousLabel: 'Previous day',
      nextLabel: 'Next day',
      onPrevious: () => void runCommand('timesheet.previous', undefined),
      onToday: () => void runCommand('timesheet.today', undefined),
      onNext: () => void runCommand('timesheet.next', undefined),
    },
  };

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
      day={day}
      views={views}
      ownGrouping={ownGrouping || undefined}
      tagOf={tagOf}
      timeline={(list, _shown, rows) => (
        <IssueTimesTimelineContainer list={list} rows={rows} />
      )}
      storageKey="relay.standup"
      loading="Reading your activity"
      empty={{
        title: 'Nothing to report',
        detail: standup?.empty ?? 'No activity for this day',
      }}
    />
  );
}
