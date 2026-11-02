import type { ReactNode } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { runCommand } from '../hooks/useCommands';
import type { InboxList } from '../hooks/useInboxList';
import type { useInboxListKeys } from '../hooks/useInboxListKeys';
import type { InboxPicks } from '../hooks/useInboxPicks';
import type { InboxRowActions } from '../hooks/useInboxRowActions';
import { useListHints } from '../hooks/useListHints';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { InboxRowPresenter } from '../presenters/InboxRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SnoozedRowPresenter } from '../presenters/SnoozedRowPresenter';
import { Swatch, ToneIcon } from '../primitives';
import { inboxRowView, type InboxRow } from '../view-models/inboxTree';
import { untilText } from '../../shared/inbox-text';
import { itemRow } from '../view-models/inboxItem';
import { KeyHintsContainer } from './KeyHintsContainer';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/** Inbox's rows, their key strip and the bulk bar over them. */
export function InboxListContainer({
  list,
  picks,
  open,
  ticked,
  now,
  actions: { linkFor, openInApp },
  keys,
  onRowMenu,
  bulkBar,
}: {
  list: InboxList;
  picks: InboxPicks;
  /** The open item. */
  open: string | null;
  /** Ticked for a bulk action; may hold rows not shown. */
  ticked: ReadonlySet<string>;
  now: number;
  actions: InboxRowActions;
  keys: ReturnType<typeof useInboxListKeys>;
  onRowMenu: (item: InboxItem, at?: { x: number; y: number }) => void;
  bulkBar: ReactNode;
}) {
  const prefs = useStore('app.preferences');
  const { hint, hints } = useListHints();
  const rowHeight = useTokenPx('--inbox-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const { roots, expanded, onExpandedChange, grouping } = list;

  return (
    <KeyedListLayout
      list={
        <VirtualTreeContainer<InboxRow>
          roots={roots}
          expanded={expanded}
          onExpandedChange={onExpandedChange}
          rowSize={(row) => (row.kind === 'group' ? headerHeight : rowHeight)}
          isSelectable={(row) => row.kind === 'item'}
          skipUnselectable
          multiple={false}
          onKeyDown={keys.onKeyDown}
          onItemMouseDown={keys.onItemMouseDown}
          onItemContextMenu={(row, at) => {
            if (row.kind === 'item') onRowMenu(row.item, at);
          }}
          selection={open ? new Set([open]) : new Set<string>()}
          onSelectionChange={picks.onSelectionChange}
          onActivate={(ids) => ids[0] && openInApp(ids[0])}
          label="Inbox"
          stickyRoots={grouping !== 'none'}
          empty={<MessagePresenter title="No unread items" />}
          renderItem={(row, state) => {
            if (row.kind === 'group') {
              return (
                <GroupHeaderPresenter
                  title={row.title}
                  count={row.count}
                  lead={
                    row.icon ? (
                      <ToneIcon name={row.icon} tone="faint" size="header" />
                    ) : (
                      row.swatch && <Swatch tone={row.swatch} />
                    )
                  }
                  expanded={state.expanded}
                  focused={state.focused}
                />
              );
            }
            const { item } = row;
            const keyLink = item.issue ? linkFor(item.issue.key) : undefined;
            if (row.kind === 'snoozed') {
              const shown = itemRow(item, now);
              return (
                <SnoozedRowPresenter
                  issueKey={shown.issueKey}
                  type={shown.type}
                  title={shown.title}
                  until={untilText(item, prefs.timeFormat)}
                  onWake={() =>
                    void runCommand('inbox.wake', { ids: [item.id] })
                  }
                  keyLink={keyLink}
                />
              );
            }
            return (
              <InboxRowPresenter
                {...inboxRowView(item, now)}
                open={item.id === open}
                focused={state.focused}
                checked={ticked.has(item.id)}
                picking={picks.picking}
                onToggleCheck={(range) =>
                  range ? picks.tickRange(item.id) : picks.toggle(item.id)
                }
                keyLink={keyLink}
                linkFor={linkFor}
              />
            );
          }}
        />
      }
      keys={
        // What this list's keys do, in the user's bindings: every list's,
        // then Inbox's own.
        <KeyHintsContainer
          hints={hints([
            ...hint('inbox.toggleRead', 'Unread'),
            ...hint('inbox.done', 'Done'),
            ...hint('inbox.snooze', 'Snooze'),
            ...hint('inbox.markAllRead', 'All read'),
          ])}
        />
      }
      bulkBar={bulkBar}
    />
  );
}
