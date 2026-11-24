import { useMemo, useState } from 'react';
import { dayStart } from '../../shared/calendar';
import { formatDayMonth } from '../../shared/format';
import type { ReleaseLane } from '../../shared/release-lanes';
import { releaseTimeline } from '../../shared/release-timeline';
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
import { TimelineBar, TimelineMark, TimelineTrack } from '../primitives';
import { IssueListContainer } from './IssueListContainer';
import type {
  TimelineListProps,
  TimelineRows,
} from '../view-models/issuesView';

/**
 * The Releases page's Timeline (docs/plans/releases-page.md › Timeline): a
 * Gantt of the list's rows. Grouped by release, each release's header is a
 * bar from the one before it in its line to its day, filled by its share
 * done, in its role's colour, its day marked; under it each issue's bar
 * from its start to its due date (else its release's day while open), in
 * its status's colour. Zooms and scrolls sideways as an epic's Timeline.
 */
export function ReleasesTimelineContainer({
  list,
  rows: { groups, issues },
  lanes,
}: {
  /** The view's list props, but for its rows. */
  list: TimelineListProps;
  /** The list's rows, as filtered and grouped. */
  rows: TimelineRows;
  lanes: readonly ReleaseLane[];
}) {
  const now = useNow();
  const linkFor = useIssueLinks();
  const { weekStartsOn } = useCalendarPrefs();
  const timeline = useMemo(
    () => releaseTimeline(lanes, issues, { now, weekStartsOn }),
    [lanes, issues, now, weekStartsOn],
  );
  const byGroup = useMemo(
    () => new Map(lanes.map((lane) => [`release:${lane.key}`, lane])),
    [lanes],
  );
  const [gantt, setGantt] = useState<HTMLDivElement | null>(null);
  useTimelineViewport(gantt, timeline.weeks.length, timeline.today);

  if (lanes.length === 0) {
    return (
      <MessagePresenter
        testId="releases-timeline-empty"
        title="No releases to show"
        detail="The Timeline shows what shipped last, what’s current and what’s next, once Jira’s versions are read."
        tone="quiet"
      />
    );
  }
  const weeks = timeline.weeks.length;
  return (
    <EpicTimelineLayout
      fill={!list.outerScroll}
      ganttRef={setGantt}
      head={
        <TimelineHeadPresenter
          label="Release"
          weeks={timeline.weeks.map((week) =>
            formatDayMonth(dayStart(week.day)),
          )}
        />
      }
      rows={
        <IssueListContainer
          {...list}
          groups={groups}
          groupTrack={(group) => {
            const lane = byGroup.get(group.id);
            const bar = lane && timeline.releases[lane.key];
            if (!lane || !bar) return undefined;
            return (
              <TimelineTrack
                testId="release-timeline-track"
                weeks={weeks}
                today={timeline.today}
              >
                <TimelineBar
                  testId="release-timeline-bar"
                  from={bar.from}
                  to={bar.to}
                  tone={bar.tone}
                  done={bar.done}
                  outline={bar.outline}
                  label={lane.name}
                  title={group.detail}
                />
                {bar.day !== undefined && (
                  <TimelineMark
                    testId="release-timeline-day"
                    at={bar.day}
                    title={`${lane.name} · ${group.detail ?? ''}`}
                  />
                )}
              </TimelineTrack>
            );
          }}
          renderIssue={(item, state) => (
            <TimelineRowPresenter
              issueKey={item.issueKey}
              type={item.type}
              title={item.title}
              keyLink={linkFor(item.issueKey)}
              weeks={weeks}
              today={timeline.today}
              bar={timeline.bars[item.issueKey]}
              selected={state.selected}
              focused={state.focused}
            />
          )}
        />
      }
    />
  );
}
