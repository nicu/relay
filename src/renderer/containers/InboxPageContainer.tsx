import { COMMANDS } from '../../shared/commands';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type { CommandId } from '../../shared/commands';
import type { InboxGrouping, InboxItem } from '../../shared/data/inbox';
import {
  INBOX_LIST_KEYS,
  isModPress,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import type { EpicTone } from '../../shared/workflow';
import { useInbox } from '../data/useInbox';
import { useMutation } from '../data/useMutation';
import { openIssues } from '../hooks/openIssues';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import {
  menuAnchor,
  useContextMenu,
  useMenuButton,
} from '../hooks/useContextMenu';
import { useInboxCommands } from '../hooks/useInboxCommands';
import { useInboxCursor } from '../hooks/useInboxCursor';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { useListHints } from '../hooks/useListHints';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTicks } from '../hooks/useTicks';
import { useTokenPx } from '../hooks/useTokenPx';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { BulkBarPresenter } from '../presenters/BulkBarPresenter';
import {
  ClearedRowPresenter,
  InboxEmptyPresenter,
  type ClearedView,
} from '../presenters/InboxEmptyPresenter';
import { BoundedListLayout } from '../layouts/BoundedListLayout';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import {
  InboxHeaderPresenter,
  type InboxFilter,
} from '../presenters/InboxHeaderPresenter';
import { InboxRowPresenter } from '../presenters/InboxRowPresenter';
import { KeyHintsContainer } from './KeyHintsContainer';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SnoozedRowPresenter } from '../presenters/SnoozedRowPresenter';
import { Swatch, ToneIcon, type IconName, Loader } from '../primitives';
import { groupItems, itemKind, itemRow, untilText } from '../view/inboxShape';
import { issueTypeView } from '../view/issueShape';
import { snoozeMenu, snoozeTimes } from '../view/snoozeMenu';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';
import { NO_SELECTION, VirtualListContainer } from './VirtualListContainer';
import { useLoaderVisible } from '../hooks/useLoaderVisible';

/** Cleared today shows this many rows; more scroll. */
const CLEARED_ROWS = 8;

type Row =
  | {
      kind: 'group';
      id: string;
      title: string;
      count: number;
      icon?: IconName;
      swatch?: EpicTone | 'none';
    }
  | { kind: 'item'; item: InboxItem }
  | { kind: 'snoozed'; item: InboxItem };

/** Commands that act on "the targets": the ticked rows, else the open item. */
type TargetCommand =
  | 'inbox.done'
  | 'inbox.dismiss'
  | 'inbox.snooze'
  | 'inbox.toggleRead';

/**
 * Inbox: what other people did on your issues, and your checks, until you
 * deal with it. Deterministic: every row is a fixed sentence about an event.
 *
 * Selection works like Linear: the keyboard cursor, the open item (`current`,
 * which follows the cursor) and the ticked set (`picked`) are separate. A
 * click opens and never ticks; X, the row checkbox, Shift-click, Shift+arrows
 * and ⌘A tick; Esc clears the ticks and keeps the open item.
 */
export function InboxPageContainer() {
  const inbox = useInbox();
  const now = useNow();
  const { platform, keymap, acceleratorFor, shortcutFor } = usePlatform();
  const { hint, hints } = useListHints();
  const display = useStore('inbox.display');
  const prefs = useStore('app.preferences');
  const [cursor, setCursor] = useInboxCursor();
  const [filter, setFilter] = usePersistentState<InboxFilter>(
    'relay.inbox.filter',
    'all',
  );
  const [showSnoozed, setShowSnoozed] = useState(false);
  const inboxActions = useInboxCommands({
    onToggleSnoozed: () => setShowSnoozed((value) => !value),
  });
  const displayMenu = useMenuButton();
  const rowHeight = useTokenPx('--inbox-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const clearedRow = useTokenPx('--row-h');
  const viewRef = useRef<HTMLDivElement>(null);
  const markRead = useMutation('inboxMarkRead');
  // Opening an item reads it; that is not an action to undo.
  const markSeen = useMutation('inboxMarkRead', { undoable: false });
  const markUnread = useMutation('inboxMarkUnread');
  const openMenu = useContextMenu();
  const clear = useMutation('inboxClear');
  const snooze = useMutation('inboxSnooze');
  const wake = useMutation('inboxWake');

  const all = useMemo(() => inbox.data?.items ?? [], [inbox.data]);
  const snoozed = inbox.data?.snoozed ?? [];
  // Unread keeps what you read on this visit, so rows don't vanish under the
  // cursor; switching filter or leaving the page drops them.
  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setReadHere(new Set()), [filter]);
  const items =
    filter === 'unread'
      ? all.filter((item) => item.unread || readHere.has(item.id))
      : all;
  const groups = groupItems(items, display.grouping);
  // Folded groups, by id (clicking a group header folds it), as in My work.
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.inbox.collapsed',
    [],
  );
  // Visible order: for ranges, ⌘A, and moving on after an item leaves.
  const order = groups
    .filter(
      (group) => display.grouping === 'none' || !collapsed.includes(group.id),
    )
    .flatMap((group) => group.items.map((item) => item.id));

  // Peek (Space, or Peek in a key's menu): show it here without moving on.
  const allRef = useRef(all);
  allRef.current = all;
  const peek = useCallback(
    (key: string) => {
      const item = allRef.current.find((i) => i.issue?.key === key);
      if (!item) {
        void runCommand('issue.open', { key });
        return;
      }
      // Shown under Unread too, as an item read on this visit is.
      setReadHere((ids) => new Set(ids).add(item.id));
      setCursor({ current: item.id, snoozeMenu: false });
      void runCommand('view.showInspector', undefined);
    },
    [setCursor],
  );
  const linkFor = useIssueLinks({ peek });
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const roots = useMemo<TreeNode<Row>[]>(() => {
    const itemNode = (item: InboxItem): TreeNode<Row> => ({
      key: item.id,
      item: { kind: 'item', item },
    });
    const nodes: TreeNode<Row>[] =
      display.grouping === 'none'
        ? items.map(itemNode)
        : groups.map((group) => ({
            key: group.id,
            item: {
              kind: 'group',
              id: group.id,
              title: group.title,
              count: group.items.length,
              icon: 'icon' in group ? group.icon : undefined,
              swatch: 'swatch' in group ? group.swatch : undefined,
            },
            children: group.items.map(itemNode),
          }));
    if (showSnoozed && snoozed.length > 0) {
      nodes.push({
        key: 'snoozed',
        item: {
          kind: 'group',
          id: 'snoozed',
          title: 'Snoozed',
          count: snoozed.length,
          icon: 'clock',
        },
        children: snoozed.map((item) => ({
          key: `snoozed:${item.id}`,
          item: { kind: 'snoozed', item },
        })),
      });
    }
    return nodes;
    // `groups` is derived from these.
  }, [items, display.grouping, showSnoozed, snoozed]);
  const expanded = useMemo(
    () =>
      new Set(
        roots
          .filter((node) => !collapsed.includes(node.key))
          .map((node) => node.key),
      ),
    [roots, collapsed],
  );

  // Start on the first item, or where the last launch left off while that
  // item is still here (checked once, when the list first has items).
  const checkedStart = useRef(false);
  useEffect(() => {
    if (order.length === 0) return;
    const gone =
      !checkedStart.current &&
      cursor.current !== null &&
      !all.some((item) => item.id === cursor.current);
    checkedStart.current = true;
    if (cursor.current === null || gone) setCursor({ current: order[0] });
  }, [cursor.current, order.join()]);
  // The open item is always a shown row: one the filter hides (Unread)
  // moves the cursor to the first row, or to nothing when none show, so the
  // panel never shows an item the list doesn't.
  const shown =
    cursor.current === null ||
    items.some((item) => item.id === cursor.current) ||
    (showSnoozed && snoozed.some((item) => item.id === cursor.current));
  useEffect(() => {
    if (!inbox.data || shown) return;
    setCursor({ current: order[0] ?? null, snoozeMenu: false });
  }, [inbox.data, shown]);
  const currentItem = all.find((item) => item.id === cursor.current);
  // Arriving at an item marks it read; marking it unread while on it sticks.
  useEffect(() => {
    if (!currentItem?.unread) return;
    setReadHere((ids) => new Set(ids).add(currentItem.id));
    void markSeen.run({ ids: [currentItem.id] });
  }, [currentItem?.id]);

  // What the current Shift+arrow run ticked, so reversing unticks it.
  const extension = useRef<string[]>([]);
  // Set by a Shift+arrow key press; the list's move then extends from here.
  const extendFrom = useRef<string | null>(null);

  // Ticking by hand ends a Shift+arrow run.
  const {
    ids: picked,
    picking,
    anchor,
    rangeOf,
    tick: setPicked,
    toggle: toggleCheck,
    tickRange: pickRange,
  } = useTicks({
    order,
    ticked: cursor.picked,
    anchor: cursor.anchor,
    fallback: cursor.current,
    onTick: (next, nextAnchor) => {
      extension.current = [];
      setCursor({ picked: next, anchor: nextAnchor });
    },
  });

  // The command palette acts on what inbox commands act on: the ticked
  // rows, else the open item.
  const paletteItems = (picking ? picked : [cursor.current])
    .map((id) => all.find((item) => item.id === id))
    .filter((item): item is InboxItem => !!item);
  const paletteKeys = [
    ...new Set(paletteItems.flatMap((item) => item.issue?.key ?? [])),
  ];
  usePaletteContext(
    paletteItems.length === 0
      ? null
      : {
          kinds: paletteItems.every((item) => item.issue)
            ? ['inboxItem', 'issue']
            : ['inboxItem'],
          count: paletteItems.length,
          key: paletteItems[0].issue?.key,
          type: paletteItems[0].issue?.type,
          title: itemRow(paletteItems[0], now).title,
          issueKeys: paletteKeys,
        },
  );
  const stopPicking = () => {
    extension.current = [];
    setCursor({ picked: new Set(), anchor: null });
    setBulkSnooze(null);
  };

  // A row menu acts on its own row(s): commands read these while they run.
  const forced = useRef<string[] | null>(null);
  const targets = () =>
    forced.current ??
    (picked.length > 0 ? picked : cursor.current ? [cursor.current] : []);
  const runOn = (ids: string[], id: TargetCommand) => {
    forced.current = ids;
    try {
      void runCommand(id, undefined);
    } finally {
      forced.current = null;
    }
  };

  // The bulk bar's snooze menu, with the items it will snooze.
  const [bulkSnooze, setBulkSnooze] = useState<string[] | null>(null);
  const bulkSnoozeRef = useRef<HTMLSpanElement>(null);
  const bulkSnoozeShown = useRef(false);
  useEffect(() => {
    if (!bulkSnooze || bulkSnoozeShown.current) return;
    const anchor = bulkSnoozeRef.current;
    bulkSnoozeShown.current = true;
    void openMenu(
      snoozeMenu(
        snoozeTitle(bulkSnooze),
        snoozeTimes(
          Date.now(),
          (until) => void runCommand('inbox.snoozeWith', { until }),
          prefs,
        ),
      ),
      anchor ? menuAnchor(anchor) : undefined,
    ).finally(() => {
      bulkSnoozeShown.current = false;
      setBulkSnooze(null);
    });
  }, [bulkSnooze]);

  // After items leave, open the one that took their place (or keep the open
  // one if it stayed), and drop them from the ticked set.
  const moveOn = (gone: string[]) => {
    let next = cursor.current;
    if (!next || gone.includes(next)) {
      const firstGone = Math.min(
        ...gone.map((id) => order.indexOf(id)).filter((i) => i >= 0),
      );
      const rest = order.filter((id) => !gone.includes(id));
      next =
        rest[
          Math.min(Number.isFinite(firstGone) ? firstGone : 0, rest.length - 1)
        ] ?? null;
    }
    extension.current = [];
    setBulkSnooze(null);
    setCursor({
      current: next,
      picked: new Set([...cursor.picked].filter((id) => !gone.includes(id))),
      anchor: anchor && !gone.includes(anchor) ? anchor : null,
      snoozeMenu: false,
    });
  };

  const finish = (how: 'done' | 'dismissed') => {
    const ids = targets();
    if (ids.length === 0) return;
    moveOn(ids);
    void clear.run({ ids, how });
  };

  useCommandHandler('inbox.done', () => finish('done'));
  useCommandHandler('inbox.dismiss', () => finish('dismissed'));
  // While rows are ticked the menu opens from the bulk bar; otherwise from
  // the detail panel. Never both.
  useCommandHandler('inbox.snooze', () => {
    const ids = targets();
    if (ids.length === 0) return;
    if (picking) {
      setBulkSnooze(bulkSnooze ? null : ids);
      if (cursor.snoozeMenu) setCursor({ snoozeMenu: false });
      return;
    }
    setBulkSnooze(null);
    setCursor({
      current: ids[0],
      snoozeMenu: ids[0] !== cursor.current || !cursor.snoozeMenu,
    });
    void runCommand('view.showInspector', undefined);
  });
  useCommandHandler('inbox.snoozeWith', ({ until, condition }) => {
    const ids = bulkSnooze ?? targets();
    if (ids.length === 0) return;
    moveOn(ids);
    void snooze.run({ ids, until, condition });
  });
  useCommandHandler('inbox.wake', ({ ids }) => {
    void wake.run({ ids });
  });
  // An undo brought items back: open the first of them again.
  useCommandHandler('inbox.reveal', ({ ids }) => {
    if (ids[0]) setCursor({ current: ids[0], snoozeMenu: false });
  });
  useCommandHandler('inbox.comment', () => {
    const key = currentItem?.issue?.key;
    if (key) void runCommand('issue.comment', { key });
  });
  useCommandHandler('inbox.toggleDisplayOptions', () => {
    const group = (grouping: InboxGrouping, label: string) => ({
      label,
      checked: display.grouping === grouping,
      run: () => void runCommand('inbox.setDisplay', { change: { grouping } }),
    });
    void displayMenu.show([
      {
        label: 'Grouping',
        meta: { type: 'Type', epic: 'Epic', none: 'None' }[display.grouping],
        submenu: () => [
          group('type', 'Type'),
          group('epic', 'Epic'),
          group('none', 'None'),
        ],
        run: () => {},
      },
      { separator: true },
      {
        label: COMMANDS['inbox.toggleSnoozed'].title,
        checked: showSnoozed,
        accelerator: acceleratorFor('inbox.toggleSnoozed'),
        run: () => void runCommand('inbox.toggleSnoozed', undefined),
      },
      ...inboxActions,
      { separator: true },
      {
        label: 'Edit Rules…',
        run: () => void runCommand('nav.open', { page: 'rules' }),
      },
    ]);
  });
  // Read if any is unread; otherwise all unread again.
  useCommandHandler('inbox.toggleRead', () => {
    const ids = targets();
    if (ids.length === 0) return;
    if (all.some((item) => ids.includes(item.id) && item.unread)) {
      void markRead.run({ ids });
    } else {
      void markUnread.run({ ids });
    }
  });

  const keyOf = (item: InboxItem) => item.issue?.key;
  const keysOf = (ids: string[]) =>
    ids
      .map((id) => all.find((item) => item.id === id))
      .map((item) => item && keyOf(item))
      .filter((key): key is string => !!key);
  const openInApp = (id: string) => {
    setCursor({ current: id });
    void runCommand('view.showInspector', undefined);
  };
  const openInBrowser = (ids: string[]) => {
    openIssues(keysOf(ids), 'browser');
  };
  const copy = (ids: string[], what: 'key' | 'link') => {
    const keys = keysOf(ids);
    if (keys.length === 0) return;
    const text = keys
      .map((key) => (what === 'key' ? key : linkFor(key).href))
      .join('\n');
    void runCommand('app.copyText', { text });
  };

  // Right-click on a ticked row (several ticked) acts on all of them;
  // otherwise on just that row.
  const rowMenu = (item: InboxItem, at?: { x: number; y: number }) => {
    const many = cursor.picked.has(item.id) && picked.length > 1;
    const ids = many ? picked : [item.id];
    const anyUnread = all.some((i) => ids.includes(i.id) && i.unread);
    const key = keyOf(item);
    const issue = entriesFor(key);
    const readEntry = {
      label: anyUnread ? 'Mark as read' : 'Mark as unread',
      accelerator: acceleratorFor('inbox.toggleRead'),
      run: () => runOn(ids, 'inbox.toggleRead'),
    };
    const actions = [
      {
        label: 'Snooze…',
        accelerator: acceleratorFor('inbox.snooze'),
        run: () => runOn(ids, 'inbox.snooze'),
      },
      {
        label: 'Done',
        accelerator: acceleratorFor('inbox.done'),
        run: () => runOn(ids, 'inbox.done'),
      },
      {
        label: 'Not mine',
        accelerator: acceleratorFor('inbox.dismiss'),
        run: () => runOn(ids, 'inbox.dismiss'),
      },
    ];
    if (many) {
      void openMenu(
        [
          { header: `${ids.length} selected` },
          readEntry,
          ...actions,
          { separator: true },
          {
            label: `Copy ${keysOf(ids).length} keys`,
            accelerator: acceleratorFor('issue.copyKey'),
            enabled: keysOf(ids).length > 0,
            run: () => copy(ids, 'key'),
          },
        ],
        at,
      );
      return;
    }
    void openMenu(
      issueMenu(
        key ?? 'Worklog',
        // Peek opens the item here (Enter, Space); ⌘T its tab.
        {
          ...issue,
          openInTab: {
            ...issue.openInTab,
            accelerator: acceleratorFor('issue.openInTab'),
          },
          peek: {
            ...issue.peek,
            accelerator: 'Enter',
            run: () => openInApp(item.id),
          },
        },
        {
          fields: key ? fieldEntries(key) : [],
          actions: [
            readEntry,
            ...actions,
            {
              label: 'Hide changes like this…',
              enabled: item.events.length > 0,
              run: () =>
                void runCommand('rules.fromEvent', { itemId: item.id }),
            },
          ],
        },
      ),
      at,
    );
  };

  const onKeyDown = (event: KeyboardEvent, focused: Row | undefined) => {
    extendFrom.current = null;
    const item = focused?.kind === 'item' ? focused.item : undefined;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey && !event.shiftKey && event.key === 'a') {
      event.preventDefault();
      setPicked(order, anchor);
      return true;
    }
    // Every list's keys (X, Space, S, A, P, ⌘↵, ⌘C, ⇧⌘C) and Inbox's own
    // (⌥D, ⌥Z, ⌥N, ⌥C, ⌥R, ⌥U, ⇧⌥U, ⇧⌫): only while the list has focus.
    const command = viewCommandForKeyPress(
      event,
      platform,
      INBOX_LIST_KEYS,
      keymap,
    );
    if (command) {
      event.preventDefault();
      runListKey(command, item);
      return true;
    }
    if (mod || event.altKey) return false;
    if (event.key === 'Escape') {
      if (!picking) return true; // Keeps the open item; lets Esc bubble.
      event.preventDefault();
      stopPicking();
      return true;
    }
    // Shift+↑↓: the list moves (and opens); the move then ticks.
    const extendKey = ['ArrowDown', 'ArrowUp'].includes(event.key);
    if (event.shiftKey && extendKey && item) {
      extendFrom.current = item.id;
      return false;
    }
    if (event.key === 'Enter' && item) {
      event.preventDefault();
      openInApp(item.id);
      return true;
    }
    return false;
  };

  // A list key on the row under the cursor (`item`), the ticked rows or the
  // open item; Inbox's own commands read their targets themselves.
  const runListKey = (command: CommandId, item: InboxItem | undefined) => {
    if (command === 'list.toggleSelect') {
      if (item) toggleCheck(item.id);
    } else if (command === 'issue.peek') {
      if (item) setCursor({ current: item.id });
      void runCommand('view.showInspector', undefined);
    } else if (command === 'issue.openInBrowser') {
      openInBrowser(targets());
    } else if (
      command === 'issue.changeStatus' ||
      command === 'issue.changeAssignee' ||
      command === 'issue.changePriority' ||
      command === 'issue.addBlocker' ||
      command === 'issue.addRelationToRow' ||
      command === 'comment.reply'
    ) {
      const key = item?.issue?.key;
      if (key) void runCommand(command, { key });
    } else if (command === 'issue.copyKey' || command === 'issue.copyLink') {
      const ids = picking ? picked : item ? [item.id] : targets();
      copy(ids, command === 'issue.copyKey' ? 'key' : 'link');
    } else {
      void runCommand(command, undefined as never);
    }
  };
  // ⌘K's Select / Deselect: the open item.
  useCommandHandler(
    'list.toggleSelect',
    () => cursor.current && toggleCheck(cursor.current),
    !!cursor.current,
  );

  // Shift-click ticks a range, ⌘/Ctrl-click opens in the browser, and a
  // right-click leaves the open item alone (its menu names the row).
  const onItemMouseDown = (row: Row, event: MouseEvent) => {
    if (row.kind !== 'item') return false;
    const isMac = platform === 'macos';
    if (event.button === 2 || (isMac && event.ctrlKey)) return true;
    if (event.button !== 0) return false;
    if (event.shiftKey) {
      event.preventDefault();
      pickRange(row.item.id);
      return true;
    }
    if (isModPress(event, platform)) {
      event.preventDefault();
      openInBrowser([row.item.id]);
      return true;
    }
    return false;
  };

  // The list's selection is the open item only; ticks live in `picked`.
  const onSelectionChange = (next: ReadonlySet<string>) => {
    const id = [...next][0];
    if (!id) return; // The list's own Esc: keep the open item.
    const from = extendFrom.current;
    extendFrom.current = null;
    if (from) {
      const start = anchor ?? from;
      const base = new Set(cursor.picked);
      for (const gone of extension.current) base.delete(gone);
      const range = rangeOf(start, id);
      extension.current = range;
      setCursor({
        current: id,
        picked: new Set([...base, ...range]),
        anchor: start,
        snoozeMenu: false,
      });
      return;
    }
    setCursor({ current: id, snoozeMenu: false });
  };

  // What this list's keys do, in the user's bindings: every list's, then
  // Inbox's own.
  const keyHints = hints([
    ...hint('inbox.toggleRead', 'Unread'),
    ...hint('inbox.done', 'Done'),
    ...hint('inbox.snooze', 'Snooze'),
    ...hint('inbox.markAllRead', 'All read'),
  ]);

  const header = (
    <InboxHeaderPresenter
      count={all.length}
      filter={filter}
      onFilterChange={setFilter}
      displayOpen={displayMenu.open}
      displayButtonRef={displayMenu.buttonRef}
      onToggleDisplay={() =>
        void runCommand('inbox.toggleDisplayOptions', undefined)
      }
    />
  );

  const snoozeTitle = (ids: string[]) => {
    const keys = keysOf(ids);
    return ids.length === 1 && keys.length === 1
      ? `Snooze ${keys[0]} until`
      : `Snooze ${ids.length} items until`;
  };

  const cleared: ClearedView[] = (inbox.data?.clearedToday ?? []).map(
    (item) => ({ ...item, type: issueTypeView(item.type) }),
  );
  const phase = useLoaderVisible(inbox.status === 'loading');
  let body;
  if (phase !== 'content') {
    body = phase === 'loader' && (
      <Loader size="page" label="Loading Inbox" detail="Fetching from Jira" />
    );
  } else if (inbox.status === 'error' && !inbox.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load Inbox"
        detail={inbox.error}
        tone="error"
      />
    );
  } else if (all.length === 0 && !showSnoozed) {
    body = (
      <InboxEmptyPresenter
        snoozedCount={snoozed.length}
        cleared={
          cleared.length > 0 && (
            <BoundedListLayout
              height={Math.min(cleared.length, CLEARED_ROWS) * clearedRow}
            >
              <VirtualListContainer<ClearedView>
                items={cleared}
                getKey={(item) => item.id}
                estimateSize={() => clearedRow}
                isSelectable={() => false}
                selection={NO_SELECTION}
                onSelectionChange={() => undefined}
                getLabel={(item) => item.label}
                label="Cleared today"
                renderItem={(item) => (
                  <ClearedRowPresenter item={item} linkFor={linkFor} />
                )}
              />
            </BoundedListLayout>
          )
        }
        onOpenMyWork={() => void runCommand('nav.open', { page: 'my-work' })}
      />
    );
  } else {
    const list = (
      <VirtualTreeContainer<Row>
        roots={roots}
        expanded={expanded}
        onExpandedChange={(next) =>
          setCollapsed(
            roots.filter((node) => !next.has(node.key)).map((node) => node.key),
          )
        }
        rowSize={(row) => (row.kind === 'group' ? headerHeight : rowHeight)}
        isSelectable={(row) => row.kind === 'item'}
        skipUnselectable
        multiple={false}
        onKeyDown={onKeyDown}
        onItemMouseDown={onItemMouseDown}
        onItemContextMenu={(row, at) => {
          if (row.kind === 'item') rowMenu(row.item, at);
        }}
        selection={
          cursor.current ? new Set([cursor.current]) : new Set<string>()
        }
        onSelectionChange={onSelectionChange}
        onActivate={(ids) => ids[0] && openInApp(ids[0])}
        label="Inbox"
        stickyRoots={display.grouping !== 'none'}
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
          if (row.kind === 'snoozed') {
            const shown = itemRow(row.item, now);
            return (
              <SnoozedRowPresenter
                issueKey={shown.issueKey}
                type={shown.type}
                title={shown.title}
                until={untilText(row.item, prefs.timeFormat)}
                onWake={() =>
                  void runCommand('inbox.wake', { ids: [row.item.id] })
                }
                keyLink={
                  row.item.issue ? linkFor(row.item.issue.key) : undefined
                }
              />
            );
          }
          const kind = itemKind(row.item);
          const id = row.item.id;
          return (
            <InboxRowPresenter
              {...itemRow(row.item, now)}
              icon={kind.icon}
              tone={kind.tone}
              unread={row.item.unread}
              open={id === cursor.current}
              focused={state.focused}
              checked={cursor.picked.has(id)}
              picking={picking}
              onToggleCheck={(range) =>
                range ? pickRange(id) : toggleCheck(id)
              }
              keyLink={row.item.issue ? linkFor(row.item.issue.key) : undefined}
              linkFor={linkFor}
            />
          );
        }}
      />
    );
    const anyUnread = all.some(
      (item) => cursor.picked.has(item.id) && item.unread,
    );
    body = (
      <KeyedListLayout
        list={list}
        keys={<KeyHintsContainer hints={keyHints} />}
        bulkBar={
          picking && (
            <BulkBarPresenter
              count={picked.length}
              anyUnread={anyUnread}
              onToggleRead={() => runOn(picked, 'inbox.toggleRead')}
              onSnooze={() => runOn(picked, 'inbox.snooze')}
              snoozeRef={bulkSnoozeRef}
              snoozeOpen={bulkSnooze !== null}
              onDone={() => runOn(picked, 'inbox.done')}
              onDismiss={() => runOn(picked, 'inbox.dismiss')}
              onClear={stopPicking}
              shortcuts={{
                toggleRead: shortcutFor('inbox.toggleRead'),
                snooze: shortcutFor('inbox.snooze'),
                done: shortcutFor('inbox.done'),
                dismiss: shortcutFor('inbox.dismiss'),
              }}
            />
          )
        }
      />
    );
  }

  return <IssuesViewLayout viewRef={viewRef} header={header} body={body} />;
}
