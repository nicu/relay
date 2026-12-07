import { SideRow } from '../primitives';
import type { SidebarRowView, SidebarRow } from '../view-models/sidebar';
import { IssueKeyPresenter } from './IssueKeyPresenter';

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

/**
 * One sidebar row: a page, a section heading, a project, the hidden
 * projects' row, an epic or a timer.
 */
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
    case 'hidden':
      return (
        <SideRow
          testId="sidebar-hidden-projects"
          kind="group"
          icon="eye-off"
          {...view}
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
