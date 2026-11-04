import { useMemo, useState, type ComponentProps } from 'react';
import type { EpicChild } from '../../shared/data/queries';
import type { EpicProgress } from '../../shared/epic';
import { paceOf } from '../../shared/epic-page';
import { epicTimeline } from '../../shared/epic-timeline';
import { dayStart } from '../../shared/calendar';
import { formatDayMonth } from '../../shared/format';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useTimelineViewport } from '../hooks/useTimelineViewport';
import { EpicTimelineLayout } from '../layouts/EpicTimelineLayout';
import { EpicBurnupPresenter } from '../presenters/EpicBurnupPresenter';
import {
  TimelineHeadPresenter,
  TimelineRowPresenter,
} from '../presenters/TimelineRowPresenter';
import type { IssueLinkActions } from '../primitives';
import { epicBurnupView } from '../view-models/epicPage';
import { IssueListContainer } from './IssueListContainer';

/**
 * An epic's timeline: every issue's weeks, with its due date as target: the
 * burn-up over the Gantt, whose rows are the list's.
 */
export function EpicTimelineContainer({
  issues,
  dueDate,
  progress,
  people,
  now,
  linkFor,
  list,
}: {
  issues: readonly EpicChild[];
  dueDate?: string;
  progress: EpicProgress | undefined;
  /** Whom the people filter chose, for whose pace it reads. */
  people: { chosen: readonly string[]; me: string | null };
  now: number;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The list's own props, but for how a row draws. */
  list: Omit<ComponentProps<typeof IssueListContainer>, 'renderIssue'>;
}) {
  const { weekStartsOn } = useCalendarPrefs();
  const timeline = useMemo(
    () => epicTimeline(issues, { now, target: dueDate, weekStartsOn }),
    [issues, now, dueDate, weekStartsOn],
  );
  // The Gantt's zoom and sideways scroll (pinch, ⌘-scroll, ⌥⌘= ⌥⌘− ⌥⌘0).
  const [gantt, setGantt] = useState<HTMLDivElement | null>(null);
  useTimelineViewport(gantt, timeline.weeks.length, timeline.today);
  return (
    <EpicTimelineLayout
      ganttRef={setGantt}
      chart={
        <EpicBurnupPresenter
          {...epicBurnupView(timeline, {
            whose: paceOf(people.chosen, people.me),
            inProgress:
              progress?.buckets.find((part) => part.bucket === 'inProgress')
                ?.amount ?? 0,
            now,
          })}
        />
      }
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
          renderIssue={(item, state) => (
            <TimelineRowPresenter
              issueKey={item.issueKey}
              type={item.type}
              title={item.title}
              keyLink={linkFor(item.issueKey)}
              weeks={timeline.weeks.length}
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
