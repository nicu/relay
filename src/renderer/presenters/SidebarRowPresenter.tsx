import { SideRow, type IconName, type SideRowAction } from '../primitives';
import type { SidebarRowView } from '../view-models/sidebar';
import type { EpicNavItem } from './EpicNavPresenter';
import type { NavListItem } from './NavListPresenter';

export type SidebarSection = 'epics';

/** A project in the sidebar's Epics: its epics, and whether it's followed. */
export interface ProjectNavItem {
  key: string;
  name: string;
  followed: boolean;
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
}

/** One sidebar row: a page, a section heading, a project or an epic. */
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
