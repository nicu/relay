import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import type { InboxGrouping } from '../../shared/data/inbox';
import { formatAge, plural } from '../../shared/format';
import {
  bindingLabel,
  isModPress,
  LIST_KEYS,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import type { Rule } from '../../shared/rules/model';
import type { PreviewItem } from '../../shared/rules/preview';
import { TOAST_MS } from '../../shared/undo';
import type { EpicTone } from '../../shared/workflow';
import { useDryRunPreview } from '../data/useDryRunPreview';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useTicks } from '../hooks/useTicks';
import { useTokenPx } from '../hooks/useTokenPx';
import { DryRunLayout } from '../layouts/DryRunLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { DryRunBulkBarPresenter } from '../presenters/DryRunBulkBarPresenter';
import { DryRunStalePresenter } from '../presenters/DryRunStalePresenter';
import {
  DryRunHeaderPresenter,
  type DryRunFilter,
} from '../presenters/DryRunHeaderPresenter';
import {
  DryRunTabsPresenter,
  type DryRunTab,
} from '../presenters/DryRunTabsPresenter';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { InboxRowPresenter } from '../presenters/InboxRowPresenter';
import { KeyHintsContainer } from './KeyHintsContainer';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { ToastPresenter } from '../presenters/ToastPresenter';
import {
  ModalSheet,
  Swatch,
  ToneIcon,
  type IconName,
  Loader,
  floatingLayerOf,
} from '../primitives';
import { DryRunDetailContainer } from './DryRunDetailContainer';
import { applies, ruleOf } from '../../shared/rules/preview';
import { itemJson, whyText } from '../view/dryRunShape';
import { groupItems, itemKind, itemRow } from '../view/inboxShape';
import type { VirtualListHandle } from './VirtualListContainer';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';
import { useLoaderVisible } from '../hooks/useLoaderVisible';

type Row =
  | {
      kind: 'group';
      id: string;
      title: string;
      count: number;
      icon?: IconName;
      swatch?: EpicTone | 'none';
    }
  | { kind: 'item'; preview: PreviewItem };

/** What opened the dry run; a new object (⌘R again) runs it again. */
export interface DryRunRequest {
  /** One rule (the editor's Dry run); absent: every enabled rule. */
  ruleIds?: string[];
  /**
   * An unsaved rule (Rule from an event), run alone. Read-only: nothing can
   * be applied for a rule that doesn't exist yet.
   */
  draft?: Rule;
  /** The draft is unsaved edits to an existing rule, not a new one. */
  edited?: boolean;
}

/**
 * The dry run: Inbox as the rules would make it, in a sheet over Flow →
 * Rules. Every row starts included; Space leaves it out. Apply makes only the
 * included items' changes (`rules.applyPreview`), then runs again.
 */
export function DryRunContainer({
  request,
  onClose,
}: {
  request: DryRunRequest;
  onClose: () => void;
}) {
  const run = useDryRunPreview(request.ruleIds, request, request.draft);
  const readOnly = !!request.draft;
  const now = useNow();
  const { platform, keymap, shortcutFor } = usePlatform();
  const linkFor = useIssueLinks();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const openMenu = useContextMenu();
  const displayMenu = useMenuButton();
  const rowHeight = useTokenPx('--inbox-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const [grouping, setGrouping] = usePersistentState<InboxGrouping>(
    'relay.dryRun.grouping',
    'type',
  );
  const [filter, setFilter] = useState<DryRunFilter>('all');
  const [tab, setTab] = useState<DryRunTab>('details');
  const [current, setCurrent] = useState<string | null>(null);
  const [picked, setPickedState] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<{ id: number; message: string } | null>(
    null,
  );
  const sheetRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<VirtualListHandle>(null);

  const preview = run.data;
  const all = useMemo(() => preview?.items ?? [], [preview]);
  const byId = useMemo(() => new Map(all.map((p) => [p.item.id, p])), [all]);
  const shown =
    filter === 'out' ? all.filter((p) => leftOut.has(p.item.id)) : all;
  const isIn = (id: string) => !leftOut.has(id);

  // A new run keeps what the user chose for ids it still has (left out,
  // ticked, open) and drops the rest.
  useEffect(() => {
    const keep = (set: ReadonlySet<string>) =>
      [...set].every((id) => byId.has(id))
        ? set
        : new Set([...set].filter((id) => byId.has(id)));
    setLeftOut(keep);
    setPickedState(keep);
    setAnchor((id) => (id && byId.has(id) ? id : null));
    setCurrent((id) => (id && byId.has(id) ? id : null));
  }, [byId]);

  // Inbox's grouping for what would enter it; asks and leavers after.
  const roots = useMemo<TreeNode<Row>[]>(() => {
    const node = (p: PreviewItem): TreeNode<Row> => ({
      key: p.item.id,
      item: { kind: 'item', preview: p },
    });
    const of = (change: PreviewItem['change']) =>
      shown.filter((p) => p.change === change);
    const enters = of('enters');
    const nodes: TreeNode<Row>[] =
      grouping === 'none'
        ? enters.map(node)
        : groupItems(
            enters.map((p) => p.item),
            grouping,
          ).map((group) => ({
            key: group.id,
            item: {
              kind: 'group',
              id: group.id,
              title: group.title,
              count: group.items.length,
              icon: 'icon' in group ? group.icon : undefined,
              swatch: 'swatch' in group ? group.swatch : undefined,
            },
            children: group.items.map((item) => node(byId.get(item.id)!)),
          }));
    const tail: [string, string, IconName, PreviewItem[]][] = [
      ['asks', 'Asks first', 'check-circle', of('asks')],
      ['leaves', 'Leaves Inbox', 'inbox-clear', of('leaves')],
      ['drafts', 'Would draft', 'sparkle', of('drafts')],
    ];
    for (const [id, title, icon, items] of tail) {
      if (items.length === 0) continue;
      nodes.push({
        key: `change:${id}`,
        item: { kind: 'group', id, title, count: items.length, icon },
        children: items.map(node),
      });
    }
    return nodes;
  }, [shown, grouping, byId]);
  const expanded = useMemo(
    () => new Set(roots.map((node) => node.key)),
    [roots],
  );
  // Visible order: for ranges, ⌘A and the fallback open item.
  const order = roots.flatMap((root) =>
    root.children ? root.children.map((child) => child.key) : [root.key],
  );

  // Open the first row, and move on when the open one is gone.
  const open =
    current && order.includes(current) ? current : (order[0] ?? null);
  const openItem = open ? byId.get(open) : undefined;
  // Ticking (X, the checkbox, Shift-click, ⌘A), as in Inbox.
  const {
    ids: pickedIds,
    picking,
    tick: setPicked,
    toggle: toggleCheck,
    tickRange: pickRange,
  } = useTicks({
    order,
    ticked: picked,
    anchor,
    fallback: open,
    onTick: (next, nextAnchor) => {
      setPickedState(next);
      setAnchor(nextAnchor);
    },
  });
  const targets = () => (picking ? pickedIds : open ? [open] : []);

  // Focus the list once there is one, else the sheet; give focus back on close.
  useReturnFocus();
  const hasList = order.length > 0;
  useEffect(() => {
    if (hasList) listRef.current?.focus();
    else sheetRef.current?.focus();
  }, [hasList]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);
  const say = (message: string) => setToast({ id: Date.now(), message });

  // A re-run that failed over data already shown: the list stays, marked
  // out of date under a notice, and nothing applies until a run succeeds.
  const stale = run.stale;
  const staleError = stale ? run.error : undefined;

  // ── Counting and applying ────────────────────────────────────────────
  // One per item that changes something, as `rules.applyPreview` counts.
  const [applying, setApplying] = useState(false);
  const blocked = readOnly || applying || run.running || stale;
  const canApply = (p: PreviewItem) => isIn(p.item.id) && applies(p);
  const total = all.filter(applies).length;
  const kept = all.filter(canApply).length;
  const applyLabel = readOnly
    ? request.edited
      ? 'Save the rule to apply'
      : 'Create the rule to apply'
    : kept === total
      ? `Apply ${plural(total, 'change')}`
      : `Apply ${kept} of ${plural(total, 'change')}`;

  const apply = (ids: string[]) => {
    if (blocked) return;
    const itemIds = ids.filter((id) => {
      const p = byId.get(id);
      return !!p && canApply(p);
    });
    if (itemIds.length === 0) return;
    setApplying(true);
    run
      .apply(itemIds)
      .then((changed) => {
        say(`Applied ${plural(changed, 'change')}`);
        setPickedState(new Set());
      })
      .catch((error: unknown) =>
        say(error instanceof Error ? error.message : String(error)),
      )
      .finally(() => setApplying(false));
  };
  const applyAll = () => apply(all.map((p) => p.item.id));

  const setIncluded = (ids: string[], include: boolean) =>
    setLeftOut((out) => {
      const next = new Set(out);
      for (const id of ids) {
        if (include) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  // Space: leave them out, or bring them back when all are out already.
  const toggleIncluded = (ids: string[]) =>
    setIncluded(
      ids,
      ids.every((id) => leftOut.has(id)),
    );

  // ── Copying, menus ───────────────────────────────────────────────────
  const keysOf = (ids: string[]) => [
    ...new Set(ids.flatMap((id) => byId.get(id)?.item.issue?.key ?? [])),
  ];
  const copyKeys = (ids: string[]) => {
    const keys = keysOf(ids);
    if (keys.length > 0) {
      void runCommand('app.copyText', { text: keys.join('\n') });
    }
  };
  const copyJson = (p: PreviewItem | undefined) => {
    if (p) void runCommand('app.copyText', { text: itemJson(p) });
  };
  const editRule = (id: string) => {
    onClose();
    void runCommand('rules.edit', { id });
  };
  const openItemDetail = (id: string) => {
    setCurrent(id);
    setTab('details');
  };

  const rowMenu = (p: PreviewItem, at?: { x: number; y: number }) => {
    const id = p.item.id;
    const many = picked.has(id) && pickedIds.length > 1;
    if (many) {
      const keys = keysOf(pickedIds);
      void openMenu(
        [
          { header: `${pickedIds.length} selected` },
          { label: 'Include', run: () => setIncluded(pickedIds, true) },
          {
            label: 'Leave out',
            accelerator: 'Space',
            run: () => setIncluded(pickedIds, false),
          },
          {
            label: 'Apply to these',
            enabled: !blocked && pickedIds.some((id) => isIn(id)),
            run: () => apply(pickedIds),
          },
          { separator: true },
          {
            label: `Copy ${plural(keys.length, 'key')}`,
            accelerator: 'CmdOrCtrl+C',
            enabled: keys.length > 0,
            run: () => copyKeys(pickedIds),
          },
        ],
        at,
      );
      return;
    }
    const key = p.item.issue?.key;
    const issue = entriesFor(key);
    const rule = ruleOf(p);
    const included = isIn(id);
    void openMenu(
      issueMenu(
        key ?? 'Worklog',
        // ⌘Enter applies here; Peek (Enter) opens the item's detail.
        {
          ...issue,
          openInBrowser: { ...issue.openInBrowser, accelerator: undefined },
          peek: {
            ...issue.peek,
            accelerator: 'Enter',
            run: () => openItemDetail(id),
          },
        },
        {
          fields: key ? fieldEntries(key) : [],
          actions: [
            {
              label: included ? 'Leave out' : 'Include',
              accelerator: 'Space',
              run: () => setIncluded([id], !included),
            },
            {
              label: 'Apply to this issue',
              enabled: !blocked && canApply(p),
              run: () => apply([id]),
            },
            ...(rule
              ? [
                  {
                    label: `Edit rule “${rule.name}”`,
                    run: () => editRule(rule.id),
                  },
                  {
                    label: 'Leave out everything from this rule',
                    run: () =>
                      setIncluded(
                        all
                          .filter((other) => ruleOf(other)?.id === rule.id)
                          .map((other) => other.item.id),
                        false,
                      ),
                  },
                ]
              : []),
          ],
          copy: [
            {
              label: 'Copy JSON',
              accelerator: 'Alt+CmdOrCtrl+C',
              run: () => copyJson(p),
            },
          ],
        },
      ),
      at,
    );
  };

  const showDisplay = () => {
    const option = (value: InboxGrouping, label: string) => ({
      label,
      checked: grouping === value,
      run: () => setGrouping(value),
    });
    void displayMenu.show([
      {
        label: 'Grouping',
        meta: { type: 'Type', epic: 'Epic', none: 'None' }[grouping],
        submenu: () => [
          option('type', 'Type'),
          option('epic', 'Epic'),
          option('none', 'None'),
        ],
        run: () => {},
      },
      { separator: true },
      {
        label: 'Include Everything',
        enabled: leftOut.size > 0,
        run: () => setLeftOut(new Set()),
      },
      { label: 'Run Again', accelerator: 'CmdOrCtrl+R', run: run.rerun },
      {
        label: 'Copy JSON',
        enabled: !!preview,
        run: () =>
          preview &&
          void runCommand('app.copyText', {
            text: JSON.stringify(preview.result, null, 2),
          }),
      },
    ]);
  };
  // ── Keys ─────────────────────────────────────────────────────────────

  const onListKeyDown = (event: KeyboardEvent, focused: Row | undefined) => {
    const p = focused?.kind === 'item' ? focused.preview : undefined;
    const mod = isModPress(event, platform);
    // X and ⌘C as on every list (the keymap's); ⇧⌘C copies the JSON here.
    const listKey = viewCommandForKeyPress(event, platform, LIST_KEYS, keymap);
    if (listKey === 'issue.copyKey') {
      event.preventDefault();
      copyKeys(picking ? pickedIds : p ? [p.item.id] : targets());
      return true;
    }
    if (listKey === 'list.toggleSelect' && p) {
      event.preventDefault();
      toggleCheck(p.item.id);
      return true;
    }
    // ⌥⌘C: ⇧⌘C stays Copy link, as in every list.
    if (mod && event.altKey && !event.shiftKey && event.code === 'KeyC') {
      event.preventDefault();
      copyJson(p ?? openItem);
      return true;
    }
    if (mod && !event.altKey && !event.shiftKey && event.key === 'a') {
      event.preventDefault();
      setPicked(order, anchor);
      return true;
    }
    // ⌘↵ and ⌘R: the sheet's keys, not the list's.
    if (mod || event.altKey) return false;
    if (event.key === 'Escape') {
      if (!picking) return true; // Lets Esc bubble to the sheet: close.
      event.preventDefault();
      setPicked([], null);
      return true;
    }
    if (event.key === 'Enter' && p) {
      event.preventDefault();
      openItemDetail(p.item.id);
      return true;
    }
    if (event.key === ' ') {
      event.preventDefault();
      const ids = picking ? pickedIds : p ? [p.item.id] : targets();
      if (ids.length > 0) toggleIncluded(ids);
      return true;
    }
    return false;
  };

  // Every key pressed in the sheet stays in it: Mod keys never reach the
  // page's keymap behind it (⌘K, ⌘N, …), except native copy and select all.
  const onSheetKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    const mod = isModPress(event, platform);
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (mod && event.key === 'Enter') {
      event.preventDefault();
      applyAll();
      return;
    }
    if (mod && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      run.rerun();
      return;
    }
    if (event.key === ' ' && openItem && !picking) {
      // Space anywhere in the sheet outside a button: leave out the open item.
      const target = event.target as HTMLElement;
      if (!target.closest('button, a, [role="checkbox"]')) {
        event.preventDefault();
        toggleIncluded([openItem.item.id]);
      }
      return;
    }
    const nativeEdit = ['c', 'a'].includes(event.key.toLowerCase());
    if ((mod || event.ctrlKey) && !nativeEdit) event.preventDefault();
  };

  // Keys pressed while focus is outside the sheet (it fell to the body):
  // pull focus back in, never let them reach the page.
  const latest = useRef({ onClose });
  latest.current = { onClose };
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const sheet = sheetRef.current;
      // A menu or popover over it has the keys.
      if (floatingLayerOf(event.target)) return;
      if (!sheet || sheet.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') latest.current.onClose();
      else if (listRef.current) listRef.current.focus();
      else sheet.focus();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Shift-click ticks a range; the checkbox ticks one.
  const onItemMouseDown = (row: Row, event: MouseEvent) => {
    if (row.kind !== 'item' || event.button !== 0 || !event.shiftKey) {
      return false;
    }
    event.preventDefault();
    pickRange(row.preview.item.id);
    return true;
  };

  // ── Render ───────────────────────────────────────────────────────────
  const mod = (key: string) => bindingLabel(`Mod+${key}`, platform);
  const hints = [
    { keys: ['J', 'K'], label: 'Move' },
    ...(shortcutFor('list.toggleSelect')
      ? [
          {
            keys: [shortcutFor('list.toggleSelect') as string],
            label: 'Select',
          },
        ]
      : []),
    { keys: ['Space'], label: 'Include / leave out' },
    { keys: ['↵'], label: 'Open' },
    ...(readOnly ? [] : [{ keys: [mod('Enter')], label: 'Apply' }]),
    { keys: [mod('R')], label: 'Run again' },
    { keys: ['⇧F10'], label: 'Menu' },
    { keys: ['Esc'], label: 'Close' },
  ];

  const scope = request.draft
    ? `${request.draft.name} (${request.edited ? 'unsaved changes' : 'not created yet'})`
    : request.ruleIds
      ? request.ruleIds.length === 1
        ? (preview?.ruleNames[request.ruleIds[0]] ?? 'This rule')
        : plural(request.ruleIds.length, 'rule')
      : 'All rules';
  const age = preview ? formatAge(preview.at, now) : '';
  const summary = preview
    ? [
        scope,
        `${preview.checked} checked`,
        run.running
          ? 'running…'
          : stale
            ? `out of date (${age === 'now' ? 'just now' : `${age} ago`})`
            : age === 'now'
              ? 'just now'
              : `${age} ago`,
      ].join(' · ')
    : scope;

  const header = (
    <DryRunHeaderPresenter
      count={all.length}
      summary={summary}
      applyLabel={applyLabel}
      applyShortcut={mod('Enter')}
      applyDisabled={kept === 0 || blocked}
      onApply={applyAll}
      displayOpen={displayMenu.open}
      displayButtonRef={displayMenu.buttonRef}
      onToggleDisplay={showDisplay}
      filter={filter}
      onFilterChange={setFilter}
      onClose={onClose}
    />
  );

  const phase = useLoaderVisible(run.status === 'loading');
  let list;
  if (phase !== 'content') {
    list = phase === 'loader' && <Loader size="page" label="Running rules" />;
  } else if (run.status === 'error') {
    list = (
      <MessagePresenter
        title="Couldn’t run the rules"
        detail={run.error}
        tone="error"
      />
    );
  } else if (all.length === 0) {
    list = (
      <MessagePresenter
        title="Nothing would change."
        detail="Inbox already matches your rules."
      />
    );
  } else {
    const tree = (
      <VirtualTreeContainer<Row>
        handleRef={listRef}
        roots={roots}
        expanded={expanded}
        onExpandedChange={() => {}}
        rowSize={(row) => (row.kind === 'group' ? headerHeight : rowHeight)}
        isSelectable={(row) => row.kind === 'item'}
        skipUnselectable
        vimKeys
        multiple={false}
        onKeyDown={onListKeyDown}
        onItemMouseDown={onItemMouseDown}
        onItemContextMenu={(row, at) => {
          if (row.kind === 'item') rowMenu(row.preview, at);
        }}
        selection={open ? new Set([open]) : new Set<string>()}
        onSelectionChange={(next) => {
          const id = [...next][0];
          if (id) setCurrent(id);
        }}
        onActivate={(ids) => ids[0] && openItemDetail(ids[0])}
        label="Dry run results"
        stickyRoots={roots.some((root) => root.children)}
        empty={<MessagePresenter title="Nothing left out" />}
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
                focused={state.focused}
              />
            );
          }
          const p = row.preview;
          const id = p.item.id;
          const kind = itemKind(p.item);
          const included = isIn(id);
          return (
            <InboxRowPresenter
              {...itemRow(p.item, now)}
              actor={ruleOf(p)?.name}
              text={`· ${included ? whyText(p.item, now) : 'left out'}`}
              icon={kind.icon}
              tone={kind.tone}
              unread={false}
              open={id === open}
              focused={state.focused}
              checked={picked.has(id)}
              picking={picking}
              onToggleCheck={(range) =>
                range ? pickRange(id) : toggleCheck(id)
              }
              keyLink={p.item.issue ? linkFor(p.item.issue.key) : undefined}
              linkFor={linkFor}
              leftOut={!included}
            />
          );
        }}
      />
    );
    const pickedKept = pickedIds.filter((id) => {
      const p = byId.get(id);
      return !!p && canApply(p);
    }).length;
    list = (
      <KeyedListLayout
        list={tree}
        keys={<KeyHintsContainer hints={hints} />}
        bulkBar={
          picking && (
            <DryRunBulkBarPresenter
              count={pickedIds.length}
              applyLabel={`Apply ${pickedKept}`}
              applyDisabled={pickedKept === 0 || blocked}
              onInclude={() => setIncluded(pickedIds, true)}
              onLeaveOut={() => setIncluded(pickedIds, false)}
              onApply={() => apply(pickedIds)}
              onClear={() => setPicked([], null)}
            />
          )
        }
      />
    );
  }

  return (
    <ModalSheet
      sheetRef={sheetRef}
      label="Dry run"
      size="dryRun"
      onDismiss={onClose}
      onKeyDown={onSheetKeyDown}
    >
      <DryRunLayout
        header={header}
        list={list}
        notice={
          staleError && (
            <DryRunStalePresenter error={staleError} onRerun={run.rerun} />
          )
        }
        tabs={<DryRunTabsPresenter tab={tab} onChange={setTab} />}
        detail={
          openItem && preview ? (
            <DryRunDetailContainer
              key={openItem.item.id}
              preview={openItem}
              ruleNames={preview.ruleNames}
              now={now}
              tab={tab}
              included={isIn(openItem.item.id)}
              applyDisabled={blocked}
              onToggleIncluded={() => toggleIncluded([openItem.item.id])}
              onApply={() => apply([openItem.item.id])}
              onEditRule={editRule}
            />
          ) : (
            <MessagePresenter
              title={run.status === 'ready' ? 'Nothing selected' : ''}
            />
          )
        }
        toast={
          toast && <ToastPresenter key={toast.id} message={toast.message} />
        }
      />
    </ModalSheet>
  );
}
