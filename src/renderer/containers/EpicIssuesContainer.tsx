import type { EpicProgress } from '../../shared/epic';
import type { IssueDetails } from '../../shared/data/queries';
import { isoDate } from '../../shared/calendar';
import type { EpicIssues } from '../hooks/useEpicIssues';
import type { useIssueCalendar } from '../hooks/useIssueCalendar';
import { runCommand } from '../hooks/useCommands';
import type { useEpicSelection } from '../hooks/useEpicSelection';
import { usePersistentState } from '../hooks/usePersistentState';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import type { IssueLinkActions } from '../primitives';
import { EpicTimelineContainer } from './EpicTimelineContainer';
import { IssueCalendarContainer } from './IssueCalendarContainer';
import { UNDATED_CALENDAR } from '../view-models/issueCalendar';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';

/** An epic's issues: why there are none, or its timeline, board, calendar or list. */
export function EpicIssuesContainer({
  issues,
  selection,
  mode,
  calendar,
  details,
  progress,
  error,
  now,
  linkFor,
}: {
  issues: EpicIssues;
  selection: ReturnType<typeof useEpicSelection>;
  mode: IssuesViewMode;
  calendar: ReturnType<typeof useIssueCalendar>;
  details: Pick<IssueDetails, 'dueDate'>;
  progress: EpicProgress | undefined;
  error?: string;
  now: number;
  linkFor: (key: string) => IssueLinkActions & { href: string };
}) {
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.epic.collapsed',
    [],
  );
  if (issues.all.length === 0) {
    return (
      <MessagePresenter
        title="No issues in this epic"
        detail={error ?? 'Issues added to it in Jira show up here.'}
        tone={error ? 'error' : 'quiet'}
      />
    );
  }
  if (issues.theirs.length === 0) {
    return (
      <MessagePresenter
        title="No issues match these filters"
        detail="Change a filter, or clear them."
        tone="quiet"
      />
    );
  }
  if (mode === 'board') {
    return (
      <IssueBoardContainer
        groups={issues.groups}
        {...selection.list}
        columns={issues.columns}
      />
    );
  }
  if (calendar.grid && calendar.undated) {
    return <MessagePresenter {...UNDATED_CALENDAR} tone="quiet" />;
  }
  if (calendar.grid) {
    // The epic's own target on its day, as the timeline marks it.
    return (
      <IssueCalendarContainer
        issues={issues.theirs}
        items={calendar.items}
        range={calendar.range === 'week' ? 'week' : 'month'}
        date={calendar.date}
        onDateChange={calendar.setDate}
        events={calendar.events}
        today={isoDate(new Date(now))}
        {...selection.list}
        onOpenDay={(date) => void runCommand('week.showDay', { date })}
        dayNotes={details.dueDate ? { [details.dueDate]: 'Epic target' } : {}}
      />
    );
  }
  const list = {
    // A calendar's day on its own: its issues, as rows.
    groups: mode === 'calendar' ? calendar.dayGroups : issues.groups,
    ...selection.list,
    collapsed,
    onCollapsedChange: setCollapsed,
    flat: issues.view.display.grouping === 'none',
    outerScroll: true,
  };
  if (mode === 'timeline') {
    return (
      <EpicTimelineContainer
        issues={issues.theirs}
        dueDate={details.dueDate}
        progress={progress}
        people={issues.people}
        now={now}
        linkFor={linkFor}
        list={list}
      />
    );
  }
  return <IssueListContainer {...list} />;
}
