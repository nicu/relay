import { useMemo, type KeyboardEvent, type ReactNode } from 'react';
import { groupKey } from '../../shared/tree';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useTokenPx } from '../hooks/useTokenPx';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { GroupMarkerPresenter } from '../presenters/GroupMarkerPresenter';
import { IssueRowPresenter } from '../presenters/IssueRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import {
  issueNode,
  type IssueListRow as Row,
  type IssueViewGroup,
  type IssueViewItem,
} from '../view-models/issueRow';
import {
  VirtualTreeContainer,
  type TreeNode,
  type VirtualTreeItemState,
} from './VirtualTreeContainer';

const NONE: readonly string[] = [];

interface IssueListContainerProps {
  groups: IssueViewGroup[];
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  collapsed: readonly string[];
  onCollapsedChange: (next: string[]) => void;
  onActivate: (keys: string[]) => void;
  /** No group headers: the issues as one flat list. */
  flat?: boolean;
  /** Scroll with the page around it (the epic page, whose header scrolls away). */
  outerScroll?: boolean;
  /**
   * The rows with rows under them (`IssueViewItem.children`) that are
   * expanded, by key; → and ← and a row's fold change them.
   */
  expandedIssues?: readonly string[];
  onExpandedIssuesChange?: (next: string[]) => void;
  /** Right-click, the Menu key or ⇧F10 on an issue row. */
  onIssueMenu?: (key: string, at: { x: number; y: number } | undefined) => void;
  /**
   * The view's keys (`useIssueListKeys`), before the list's own, with the
   * issue under the cursor; true when handled.
   */
  onKeyDown?: (event: KeyboardEvent, focused: string | undefined) => boolean;
  /** Draws each issue's row in place of the list's (an epic's Gantt). */
  renderIssue?: (
    issue: IssueViewItem,
    state: Pick<
      VirtualTreeItemState,
      'selected' | 'focused' | 'level' | 'hasChildren' | 'expanded' | 'toggle'
    >,
  ) => ReactNode;
  /** A group's own bar on a Gantt (the Releases page's Timeline: a release's). */
  groupTrack?: (group: IssueViewGroup) => ReactNode;
}

/** Issues as a grouped outline: collapsible groups with sticky headers. */
export function IssueListContainer({
  groups,
  selection,
  onSelectionChange,
  collapsed,
  onCollapsedChange,
  onActivate,
  flat,
  outerScroll,
  onIssueMenu,
  onKeyDown,
  renderIssue,
  groupTrack,
  expandedIssues = NONE,
  onExpandedIssuesChange,
}: IssueListContainerProps) {
  const rowHeight = useTokenPx('--list-row-h');
  const linkFor = useIssueLinks();
  const headerHeight = useTokenPx('--group-header-h');

  const keyChars = useMemo(
    () =>
      Math.max(
        0,
        ...groups.flatMap((group) =>
          group.issues.map((i) => i.issueKey.length),
        ),
      ),
    [groups],
  );

  const roots = useMemo<TreeNode<Row>[]>(
    () =>
      flat
        ? groups.flatMap((group) => group.issues.map(issueNode))
        : groups.map((group) => ({
            key: groupKey(group.id),
            item: { kind: 'group', group },
            children: group.issues.map(issueNode),
          })),
    [groups, flat],
  );

  const expanded = useMemo(
    () =>
      new Set([
        ...groups
          .filter((group) => !collapsed.includes(group.id))
          .map((group) => groupKey(group.id)),
        ...expandedIssues,
      ]),
    [groups, collapsed, expandedIssues],
  );

  return (
    <VirtualTreeContainer<Row>
      roots={roots}
      expanded={expanded}
      onExpandedChange={(next) => {
        const collapsedNow = groups
          .filter((group) => !next.has(groupKey(group.id)))
          .map((group) => group.id);
        if (
          collapsedNow.length !== collapsed.length ||
          collapsedNow.some((id) => !collapsed.includes(id))
        )
          onCollapsedChange(collapsedNow);
        // Rows with rows under them: those expanded now.
        const groupKeys = new Set(groups.map((group) => groupKey(group.id)));
        const issuesNow = [...next].filter((key) => !groupKeys.has(key));
        if (
          onExpandedIssuesChange &&
          (issuesNow.length !== expandedIssues.length ||
            issuesNow.some((key) => !expandedIssues.includes(key)))
        )
          onExpandedIssuesChange(issuesNow);
      }}
      rowSize={(row) => (row.kind === 'group' ? headerHeight : rowHeight)}
      isSelectable={(row) => row.kind === 'issue'}
      // A row's chevron (`TreeFold`) folds it, a header's ↗ opens its page,
      // neither selecting nor folding the row.
      onItemMouseDown={(_row, event) =>
        !!(event.target as Element).closest('[data-fold], [data-row-action]')
      }
      getLabel={(row) =>
        row.kind === 'group' ? row.group.title : row.issue.title
      }
      selection={selection}
      onSelectionChange={onSelectionChange}
      onActivate={onActivate}
      onItemContextMenu={
        onIssueMenu &&
        ((row, at) => {
          if (row.kind === 'issue') onIssueMenu(row.issue.issueKey, at);
        })
      }
      onKeyDown={
        onKeyDown &&
        ((event, row) =>
          onKeyDown(
            event,
            row?.kind === 'issue' ? row.issue.issueKey : undefined,
          ))
      }
      label="Issues"
      stickyRoots={!flat}
      outerScroll={outerScroll}
      empty={<MessagePresenter title="No issues here" />}
      renderItem={(row, state) => {
        if (row.kind === 'group') {
          return (
            <GroupHeaderPresenter
              title={row.group.title}
              count={row.group.issues.length}
              detail={row.group.detail}
              open={row.group.open}
              track={groupTrack?.(row.group)}
              lead={<GroupMarkerPresenter marker={row.group.marker} />}
              expanded={state.expanded}
              focused={state.focused}
            />
          );
        }
        if (renderIssue) return renderIssue(row.issue, state);
        return (
          <IssueRowPresenter
            {...row.issue}
            keyChars={keyChars}
            keyLink={linkFor(row.issue.issueKey)}
            epicPreview={
              row.issue.epic && linkFor(row.issue.epic.key).onPreview
            }
            selected={state.selected}
            focused={state.focused}
          />
        );
      }}
    />
  );
}
