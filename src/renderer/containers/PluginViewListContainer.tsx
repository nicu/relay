import type { KeyboardEvent } from 'react';
import type { TreeNode } from '../../shared/tree';
import { groupKey } from '../../shared/tree';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { usePluginRowBadges } from '../hooks/usePluginRowBadges';
import { useTokenPx } from '../hooks/useTokenPx';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { IssueRowPresenter } from '../presenters/IssueRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { PluginViewRowPresenter } from '../presenters/PluginViewRowPresenter';
import type { PluginViewItem } from '../view-models/pluginView';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/**
 * A plugin view's rows (docs/plugins.md › Views) in the shared virtual
 * tree, as My work's list draws its own: sections as its folding group
 * headers, an issue as its `IssueRowPresenter` (with its link, the row
 * badges and the plugin's pill), a plain row as a `PluginViewRowPresenter` of
 * the same height.
 */
export function PluginViewListContainer({
  roots,
  selection,
  onSelectionChange,
  collapsed,
  onCollapsedChange,
  onActivate,
  onRowMenu,
  onKeyDown,
}: {
  roots: readonly TreeNode<PluginViewItem>[];
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  collapsed: readonly string[];
  onCollapsedChange: (next: string[]) => void;
  onActivate: (keys: string[]) => void;
  onRowMenu: (key: string, at: { x: number; y: number } | undefined) => void;
  onKeyDown: (event: KeyboardEvent, focused: string | undefined) => boolean;
}) {
  const rowHeight = useTokenPx('--list-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const linkFor = useIssueLinks();
  const badgesFor = usePluginRowBadges();
  const sections = roots.flatMap((node) =>
    node.item.kind === 'section' ? [node.item.id] : [],
  );
  const keyChars = Math.max(
    0,
    ...roots.flatMap((node) =>
      [node, ...(node.children ?? [])].map((child) =>
        child.item.kind === 'issue' ? child.item.key.length : 0,
      ),
    ),
  );
  const expanded = new Set(
    sections.filter((id) => !collapsed.includes(id)).map(groupKey),
  );

  return (
    <VirtualTreeContainer<PluginViewItem>
      roots={roots}
      expanded={expanded}
      onExpandedChange={(next) =>
        onCollapsedChange(sections.filter((id) => !next.has(groupKey(id))))
      }
      rowSize={(item) => (item.kind === 'section' ? headerHeight : rowHeight)}
      isSelectable={(item) => item.kind !== 'section'}
      getLabel={(item) =>
        item.kind === 'section'
          ? item.title
          : item.kind === 'issue'
            ? item.issue.title
            : item.view.title
      }
      selection={selection}
      onSelectionChange={onSelectionChange}
      onActivate={onActivate}
      onItemContextMenu={(item, at) => {
        if (item.kind !== 'section') onRowMenu(item.key, at);
      }}
      onKeyDown={(event, item) =>
        onKeyDown(event, item && item.kind !== 'section' ? item.key : undefined)
      }
      label="Rows"
      stickyRoots
      empty={<MessagePresenter title="Nothing here" />}
      renderItem={(item, state) => {
        if (item.kind === 'section') {
          return (
            <GroupHeaderPresenter
              title={item.title}
              count={item.count}
              expanded={state.expanded}
              focused={state.focused}
            />
          );
        }
        if (item.kind === 'issue') {
          return (
            <IssueRowPresenter
              {...item.issue}
              keyChars={keyChars}
              keyLink={linkFor(item.key)}
              badges={[
                ...badgesFor(item.key),
                ...(item.badge ? [item.badge] : []),
              ]}
              selected={state.selected}
              focused={state.focused}
            />
          );
        }
        return (
          <PluginViewRowPresenter
            row={item.view}
            selected={state.selected}
            focused={state.focused}
          />
        );
      }}
    />
  );
}
