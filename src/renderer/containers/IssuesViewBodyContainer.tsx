import type { ReactNode } from 'react';
import { isoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { IssueColumn } from '../../shared/workflow';
import { runCommand, useCommandOffered } from '../hooks/useCommands';
import type { useIssueViewCalendar } from '../hooks/useIssueViewCalendar';
import type { useIssueViewKeys } from '../hooks/useIssueViewKeys';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import type { IssueViewGroup } from '../view-models/issueRow';
import type {
  IssuesViewBody,
  TimelineListProps,
} from '../view-models/issuesView';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueCalendarContainer } from './IssueCalendarContainer';
import { IssueListContainer } from './IssueListContainer';

/**
 * A view of issues' body, as `issuesViewBody` chose it: the loader, why
 * nothing shows, or its Timeline, calendar, board or list. Under a head
 * (`flow`) the issues scroll with the page; else in their own region.
 */
export function IssuesViewBodyContainer({
  body,
  loading,
  keys,
  groups,
  collapsed,
  onCollapsedChange,
  flat,
  columns,
  calendar,
  issues,
  now,
  dayNotes,
  timeline,
  underHead,
}: {
  body: IssuesViewBody;
  /** The loader's label. */
  loading: string;
  keys: ReturnType<typeof useIssueViewKeys>;
  groups: IssueViewGroup[];
  collapsed: string[];
  onCollapsedChange: (next: string[]) => void;
  /** Grouped by None: the rows without headers. */
  flat: boolean;
  columns: readonly IssueColumn[] | undefined;
  calendar: ReturnType<typeof useIssueViewCalendar>;
  /** What a calendar places. */
  issues: readonly Issue[];
  now: number;
  dayNotes?: Readonly<Record<string, string>>;
  /** The Timeline, drawn by the view's own from the list's props. */
  timeline: (list: TimelineListProps) => ReactNode;
  /** Under a page's head: the issues scroll with it. */
  underHead: boolean;
}) {
  // A release opens from here only while Releases is on.
  const releasesOn = useCommandOffered('releases.open');
  if (body.kind === 'wait') {
    return (
      body.loader && (
        <Loader size="page" label={loading} detail="Fetching from Jira" />
      )
    );
  }
  if (body.kind === 'message') return <MessagePresenter {...body.message} />;
  const rows = {
    selection: keys.selection,
    onSelectionChange: keys.onSelectionChange,
    onActivate: keys.onActivate,
    onIssueMenu: keys.onIssueMenu,
    onKeyDown: keys.onKeyDown,
  };
  let view: ReactNode;
  if (body.kind === 'timeline') {
    view = timeline({
      ...rows,
      collapsed,
      onCollapsedChange,
      flat,
      outerScroll: underHead,
    });
  } else if (body.kind === 'calendar') {
    view = (
      <IssueCalendarContainer
        issues={issues}
        items={calendar.items}
        range={calendar.range === 'week' ? 'week' : 'month'}
        by={calendar.by}
        date={calendar.date}
        onDateChange={calendar.setDate}
        events={calendar.events}
        today={isoDate(new Date(now))}
        {...rows}
        onOpenDay={(date) => void runCommand('timesheet.showDay', { date })}
        dayNotes={dayNotes}
        dayReleases={calendar.dayReleases}
        // A release opens in a new tab: the calendar stays where it was.
        onOpenRelease={
          releasesOn
            ? (name) => void runCommand('releases.open', { name, tab: true })
            : undefined
        }
      />
    );
  } else if (body.kind === 'board') {
    view = <IssueBoardContainer groups={groups} {...rows} columns={columns} />;
  } else {
    view = (
      <IssueListContainer
        // A calendar's day on its own: its issues, as rows.
        groups={body.day ? calendar.dayGroups : groups}
        {...rows}
        collapsed={body.day ? calendar.dayFolded : collapsed}
        onCollapsedChange={body.day ? calendar.setDayFolded : onCollapsedChange}
        flat={flat}
        outerScroll={underHead}
      />
    );
  }
  if (underHead) return view;
  return (
    <KeyedListLayout list={view} onListMouseDown={keys.onRegionMouseDown} />
  );
}
