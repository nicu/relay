import { useMemo, useState, type ComponentProps } from 'react';
import type { Issue } from '../../shared/data/models';
import { paceOf } from '../../shared/epic-page';
import { epicTimeline } from '../../shared/epic-timeline';
import { epicList } from '../../shared/data/queries';
import { useEpicChildren } from '../data/useEpicPage';
import { useStatusLine } from '../hooks/useStatusLine';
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
 * burn-up over the Gantt, whose rows are the list's (those the filter bar
 * lets through, `shown`). With a status chosen
 * under View › Burn-up Line, the burn-up adds the issues that reached it,
 * from their changelogs (read only then).
 */
export function EpicTimelineContainer({
  epicKey,
  lineStatus,
  shown,
  dueDate,
  people,
  now,
  linkFor,
  list,
}: {
  epicKey: string;
  /** The status line's status (`IssueDisplay.burnupStatus`), if any. */
  lineStatus: string | null;
  /** The issues the list shows: drafts and what the filters let through. */
  shown: readonly Pick<Issue, 'key'>[];
  dueDate?: string;
  /** Whom the people filter chose, for whose pace it reads. */
  people: { chosen: readonly string[]; me: string | null };
  now: number;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The list's own props, but for how a row draws. */
  list: Omit<ComponentProps<typeof IssueListContainer>, 'renderIssue'>;
}) {
  const { weekStartsOn } = useCalendarPrefs();
  const line = useStatusLine(epicList(epicKey), lineStatus);
  const children = useEpicChildren(epicKey).data;
  const issues = useMemo(() => {
    const keys = new Set(shown.map((issue) => issue.key));
    return (children ?? []).filter((child) => keys.has(child.key));
  }, [children, shown]);
  const timeline = useMemo(
    () => epicTimeline(issues, { now, target: dueDate, weekStartsOn, line }),
    [issues, now, dueDate, weekStartsOn, line],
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
