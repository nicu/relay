import { shownKey } from '../../shared/new-issue';
import type { Issue } from '../../shared/data/models';
import { plural } from '../../shared/format';
import {
  issueTypeKind,
  statusKind,
  type EpicTone,
} from '../../shared/workflow';
import { IssueTypeIcon, SideRow, type SideRowDrag } from '../primitives';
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
      count?: number;
      action?: { label: string; onClick: () => void };
    }
  | { kind: 'group'; id: string; name: string; tone: EpicTone; count: number }
  | { kind: 'issue'; key: string; nested: boolean }
  | { kind: 'project'; key: string; name: string; count: number }
  | { kind: 'epic'; item: EpicNavItem; nested: boolean };

interface SidebarRowPresenterProps {
  row: SidebarRow;
  selected: boolean;
  focused: boolean;
  expanded: boolean;
  /** The collapsed rail: icons only. */
  compact: boolean;
  showCounts: boolean;
  /** An issue row's stored issue (absent until synced). */
  issue?: Issue;
  closeLabel: string;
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
  selected,
  focused,
  expanded,
  compact,
  showCounts,
  issue,
  closeLabel,
  onCloseTab,
  onCloseGroup,
  drag,
  dropHint,
}: SidebarRowPresenterProps) {
  switch (row.kind) {
    case 'nav':
      return (
        <SideRow
          kind="nav"
          icon={row.item.icon}
          label={row.item.label}
          badge={showCounts ? row.item.badge : undefined}
          trailing={showCounts ? row.item.trailing : undefined}
          active={selected}
          focused={focused}
          compact={compact}
        />
      );
    case 'heading':
      return (
        <SideRow
          kind="heading"
          icon={row.id === 'pinned' ? 'star' : undefined}
          label={row.label}
          trailing={row.count}
          action={row.action}
          expanded={expanded}
          focused={focused}
          compact={compact}
          drag={drag}
          dropHint={dropHint}
        />
      );
    case 'group':
      return (
        <SideRow
          kind="group"
          swatch={row.tone}
          label={row.name}
          tooltip={`${row.name} · ${plural(row.count, 'tab')}`}
          trailing={expanded ? undefined : String(row.count)}
          expanded={expanded}
          focused={focused}
          compact={compact}
          anchor={row.id}
          closeLabel={`Close ${row.name}`}
          onClose={() => onCloseGroup(row.id)}
          drag={drag}
          dropHint={dropHint}
        />
      );
    case 'issue':
      return (
        <SideRow
          kind="issue"
          status={issue ? statusKind(issue.status) : undefined}
          issueKey={row.key}
          keyLead={
            issue?.type && (
              <IssueTypeIcon
                kind={issueTypeKind(issue.type)}
                label={issue.type}
              />
            )
          }
          label={issue?.summary ?? row.key}
          tooltip={
            issue
              ? `${shownKey(row.key)} · ${issue.summary} · ${issue.status.name}`
              : shownKey(row.key)
          }
          nested={row.nested}
          active={selected}
          focused={focused}
          compact={compact}
          closeLabel={closeLabel}
          onClose={() => onCloseTab(row.key)}
          drag={drag}
          dropHint={dropHint}
        />
      );
    case 'project':
      return (
        <SideRow
          kind="group"
          icon="board"
          label={row.name}
          tooltip={`${row.name} · ${row.key}`}
          trailing={
            expanded || !showCounts || row.count === 0
              ? undefined
              : String(row.count)
          }
          // No epics: nothing to fold.
          expanded={row.count > 0 ? expanded : undefined}
          active={selected}
          focused={focused}
          compact={compact}
        />
      );
    case 'epic':
      return (
        <SideRow
          kind="nav"
          nested={row.nested}
          swatch={row.item.tone}
          label={row.item.name}
          tooltip={row.item.name}
          // Your open issues in it; none (a project's other epics): no count.
          trailing={
            showCounts && row.item.count > 0
              ? String(row.item.count)
              : undefined
          }
          active={selected}
          focused={focused}
          compact={compact}
        />
      );
  }
}
