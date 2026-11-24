import { useMemo, useState } from 'react';
import { dayStart } from '../../shared/calendar';
import { formatDayMonth } from '../../shared/format';
import { issueTimesTimeline } from '../../shared/issue-times';
import { useIssueTimes } from '../data/useIssueTimes';

/** None until the read arrives. */
const NO_TIMES = {};
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useTimelineViewport } from '../hooks/useTimelineViewport';
import { EpicTimelineLayout } from '../layouts/EpicTimelineLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import {
  TimelineHeadPresenter,
  TimelineRowPresenter,
} from '../presenters/TimelineRowPresenter';
import { IssueListContainer } from './IssueListContainer';
import type {
  TimelineListProps,
  TimelineRows,
} from '../view-models/issuesView';

/**
 * My work's and Standup's Timeline (docs/epic-page.md › My work's
 * Timeline): the list's rows on the epic Timeline's weeks, each a bar from
 * when the issue became the user's to now (or done, or handed on), a mark
 * where it went into progress, and how long it has been theirs at the
 * label's end. Hovering says it in words.
 */
export function IssueTimesTimelineContainer({
  list,
  rows: { groups, issues },
}: {
  /** The view's list props, but for its rows. */
  list: TimelineListProps;
  /** The list's rows, as filtered and grouped. */
  rows: TimelineRows;
}) {
  const now = useNow();
  const linkFor = useIssueLinks();
  const { weekStartsOn } = useCalendarPrefs();
  const keys = useMemo(() => issues.map((issue) => issue.key), [issues]);
  const times = useIssueTimes(keys).data ?? NO_TIMES;
  const timeline = useMemo(
    () => issueTimesTimeline(issues, times, { now, weekStartsOn }),
    [issues, times, now, weekStartsOn],
  );
  // Zoom and sideways scroll, as an epic's Timeline.
  const [gantt, setGantt] = useState<HTMLDivElement | null>(null);
  useTimelineViewport(gantt, timeline.weeks.length, timeline.today);

  if (issues.length === 0) {
    return (
      <MessagePresenter
        testId="issue-times-empty"
        title="No issues match these filters"
        detail="Change a filter, or clear them."
        tone="quiet"
      />
    );
  }
  return (
    <EpicTimelineLayout
      fill={!list.outerScroll}
      ganttRef={setGantt}
      head={
        <TimelineHeadPresenter
          weeks={timeline.weeks.map((week) =>
            formatDayMonth(dayStart(week.day)),
          )}
        />
      }
      rows={
        <IssueListContainer
          {...list}
          groups={groups}
          renderIssue={(item, state) => {
            const row = timeline.rows[item.issueKey];
            return (
              <TimelineRowPresenter
                issueKey={item.issueKey}
                type={item.type}
                title={item.title}
                keyLink={linkFor(item.issueKey)}
                weeks={timeline.weeks.length}
                today={timeline.today}
                bar={row?.bar && { ...row.bar, title: row.text }}
                mark={
                  row?.started !== undefined
                    ? { at: row.started, title: row.text }
                    : undefined
                }
                note={row?.age ? { text: row.age, title: row.text } : undefined}
                selected={state.selected}
                focused={state.focused}
              />
            );
          }}
        />
      }
    />
  );
}
