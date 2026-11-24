import { SideRow, type IconName, type SideRowAction } from '../primitives';
import type { SidebarRowView } from '../view-models/sidebar';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import type { EpicNavItem } from './EpicNavPresenter';
import type { NavListItem } from './NavListPresenter';

export type SidebarSection = 'epics' | 'timers';

/** A project in the sidebar's Epics, with its epics. */
export interface ProjectNavItem {
  key: string;
  name: string;
  epics: EpicNavItem[];
}

/** One row of the sidebar's tree. */
export type SidebarRow =
  | { kind: 'nav'; item: NavListItem }
  | {
      kind: 'heading';
      id: SidebarSection;
      label: string;
      icon?: IconName;
      count?: number;
      actions?: readonly SideRowAction[];
    }
  | {
      kind: 'project';
      key: string;
      name: string;
      count: number;
      actions?: readonly SideRowAction[];
    }
  | { kind: 'epic'; item: EpicNavItem; nested: boolean }
  | {
      /** A running timer (docs/plans/playbooks.md › Timers). */
      kind: 'timer';
      issueKey: string;
      summary: string;
      /** Its day's real total so far: `1:42`. */
      elapsed: string;
      running: boolean;
      /** Other timers run: Stop Other Timers is offered. */
      others: boolean;
      /** Running, it probably should have ended (`suggestTimerEnd`). */
      suggested?: { id: string; at: number; label: string; reason: string };
      actions?: readonly SideRowAction[];
    };

interface SidebarRowPresenterProps {
  row: SidebarRow;
  /** Its words and counts. */
  view: SidebarRowView;
  selected: boolean;
  /** What the page has selected or shows is this row's (`markedRows`). */
  marked?: boolean;
  focused: boolean;
  /** The collapsed rail: icons only. */
  compact: boolean;
}

/** One sidebar row: a page, a section heading, a project, an epic or a timer. */
export function SidebarRowPresenter({
  row,
  view,
  selected,
  marked,
  focused,
  compact,
}: SidebarRowPresenterProps) {
  switch (row.kind) {
    case 'nav':
      return (
        <SideRow
          testId={{ id: 'sidebar-nav', 'data-nav-id': row.item.id }}
          kind="nav"
          icon={row.item.icon}
          {...view}
          active={selected}
          marked={marked}
          focused={focused}
          compact={compact}
        />
      );
    case 'heading':
      return (
        <SideRow
          testId={{ id: 'sidebar-heading', 'data-section': row.id }}
          kind="heading"
          icon={row.icon}
          {...view}
          actions={row.actions}
          focused={focused}
          compact={compact}
        />
      );
    case 'project':
      return (
        <SideRow
          testId={{ id: 'sidebar-project', 'data-project-key': row.key }}
          kind="group"
          icon="board"
          {...view}
          actions={row.actions}
          active={selected}
          marked={marked}
          focused={focused}
          compact={compact}
        />
      );
    case 'timer':
      return (
        <SideRow
          testId={{
            id: 'sidebar-timer',
            'data-issue-key': row.issueKey,
            'data-running': String(row.running),
          }}
          kind="issue"
          icon={row.suggested ? 'warning' : row.running ? 'clock' : 'stop'}
          leadTone={row.suggested ? 'bad' : row.running ? 'accent' : undefined}
          issueKey={row.issueKey}
          keyMark={
            <IssueKeyPresenter
              testId="sidebar-timer-key"
              issueKey={row.issueKey}
            />
          }
          {...view}
          actions={row.actions}
          active={selected}
          marked={marked}
          focused={focused}
          compact={compact}
        />
      );
    case 'epic':
      return (
        <SideRow
          testId={{ id: 'sidebar-epic', 'data-epic-id': row.item.id }}
          kind="nav"
          nested={row.nested}
          swatch={row.item.tone}
          {...view}
          active={selected}
          marked={marked}
          focused={focused}
          compact={compact}
        />
      );
  }
}
