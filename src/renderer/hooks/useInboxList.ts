import { useCallback, useEffect, useMemo, useState } from 'react';
import { inboxOrder } from '../../shared/inbox-selection';
import { useInbox } from '../data/useInbox';
import type { InboxFilter } from '../presenters/InboxHeaderPresenter';
import { inboxTree } from '../view-models/inboxTree';
import { groupItems } from '../view-models/inboxItem';
import { usePersistentState } from './usePersistentState';
import { useStore } from './useStore';

/**
 * What Inbox's list shows: the items through its filter, grouped per the
 * display, folded groups, and the Snoozed section.
 */
export function useInboxList() {
  const inbox = useInbox();
  const { grouping } = useStore('inbox.display');
  const [filter, setFilter] = usePersistentState<InboxFilter>(
    'relay.inbox.filter',
    'all',
  );
  const [showSnoozed, setShowSnoozed] = useState(false);
  const all = useMemo(() => inbox.data?.items ?? [], [inbox.data]);
  const snoozed = useMemo(() => inbox.data?.snoozed ?? [], [inbox.data]);
  // Unread keeps what you read on this visit, so rows don't vanish under the
  // cursor; switching filter or leaving the page drops them.
  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setReadHere(new Set()), [filter]);
  const keepUnderUnread = useCallback(
    (id: string) => setReadHere((ids) => new Set(ids).add(id)),
    [],
  );
  const items = useMemo(
    () =>
      filter === 'unread'
        ? all.filter((item) => item.unread || readHere.has(item.id))
        : all,
    [filter, all, readHere],
  );
  const groups = useMemo(() => groupItems(items, grouping), [items, grouping]);
  // Folded groups, by id (clicking a group header folds it), as in My work.
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.inbox.collapsed',
    [],
  );
  const shownSnoozed = useMemo(
    () => (showSnoozed ? snoozed : []),
    [showSnoozed, snoozed],
  );
  const roots = useMemo(
    () => inboxTree(items, groups, grouping, shownSnoozed),
    [items, groups, grouping, shownSnoozed],
  );
  const expanded = useMemo(
    () =>
      new Set(
        roots
          .filter((node) => !collapsed.includes(node.key))
          .map((node) => node.key),
      ),
    [roots, collapsed],
  );
  const onExpandedChange = (next: ReadonlySet<string>) =>
    setCollapsed(
      roots.filter((node) => !next.has(node.key)).map((node) => node.key),
    );

  return {
    inbox,
    grouping,
    filter,
    setFilter,
    all,
    items,
    snoozed,
    shownSnoozed,
    showSnoozed,
    setShowSnoozed,
    keepUnderUnread,
    order: inboxOrder(groups, grouping, collapsed),
    roots,
    expanded,
    onExpandedChange,
  };
}

export type InboxList = ReturnType<typeof useInboxList>;
