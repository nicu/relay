import type { EpicTone } from '../../shared/workflow';
import {
  IssueTypeIcon,
  SideRow,
  type IconName,
  type SideRowAction,
  type SideRowDrag,
} from '../primitives';
import type { IssueRowBase } from '../view-models/issueRow';
import type { SidebarRowView } from '../view-models/sidebar';
import type { EpicNavItem } from './EpicNavPresenter';
import type { NavListItem } from './NavListPresenter';

export type SidebarSection = 'pinned' | 'open' | 'epics';

/** A project in the sidebar's Epics: its epics, and whether it's followed. */
export interface ProjectNavItem {
  key: string;
  name: string;
  followed: boolean;
  epics: EpicNavItem[];
}

/** Where a dragged tab lands on a row: beside it, or into it. */
export type DropZone = 'before' | 'after' | 'into';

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
      kind: 'group';
      id: string;
      name: string;
      tone: EpicTone;
      count: number;
      actions?: readonly SideRowAction[];
    }
  | { kind: 'issue'; key: string; nested: boolean }
  | {
      kind: 'project';
      key: string;
      name: string;
      count: number;
      actions?: readonly SideRowAction[];
    }
  | { kind: 'epic'; item: EpicNavItem; nested: boolean };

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
  /** An issue row's stored issue (absent until synced). */
  issue?: IssueRowBase;
  onCloseTab: (key: string) => void;
  /** A tab group's × on hover: closes its tabs. */
  onCloseGroup: (id: string) => void;
  drag?: SideRowDrag;
  dropHint?: DropZone;
}

/**
 * One sidebar row: a page, a section heading, a tab group, a tab, a project
 * or an epic.
 */
export function SidebarRowPresenter({
  row,
  view,
  selected,
  marked,
  focused,
  compact,
  issue,
  onCloseTab,
  onCloseGroup,
  drag,
  dropHint,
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
          drag={drag}
          dropHint={dropHint}
        />
      );
    case 'group':
      return (
        <SideRow
          testId={{ id: 'sidebar-group', 'data-group-id': row.id }}
          kind="group"
          swatch={row.tone}
          {...view}
          focused={focused}
          compact={compact}
          anchor={row.id}
          actions={row.actions}
          onClose={() => onCloseGroup(row.id)}
          drag={drag}
          dropHint={dropHint}
        />
      );
    case 'issue':
      return (
        <SideRow
          testId="sidebar-issue"
          kind="issue"
          status={issue?.status}
          issueKey={row.key}
          keyLead={
            issue?.type && (
              <IssueTypeIcon kind={issue.type.kind} label={issue.type.name} />
            )
          }
          {...view}
          nested={row.nested}
          active={selected}
          marked={marked}
          focused={focused}
          compact={compact}
          onClose={() => onCloseTab(row.key)}
          drag={drag}
          dropHint={dropHint}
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
