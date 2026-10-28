import { useMemo, useState } from 'react';
import {
  dataLines,
  entryText,
  LOG_LEVELS,
  type LogEntry,
  type LogLevel,
} from '../../shared/dev-logs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import {
  useContextMenu,
  useMenuButton,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { LogDataLinePresenter } from '../presenters/LogDataLinePresenter';
import { LogEntryRowPresenter } from '../presenters/LogEntryRowPresenter';
import {
  LogsHeaderPresenter,
  type LogsGrouping,
} from '../presenters/LogsHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Dot } from '../primitives';
import {
  entryKey,
  LEVEL_LABELS,
  LEVEL_TONES,
  logScopes,
  logTime,
  logTree,
  shownEntries,
  type LogNode,
} from '../view/logsShape';
import { setLogsCursor } from '../hooks/useLogsCursor';
import { KeyHintsContainer } from './KeyHintsContainer';
import { VirtualTreeContainer } from './VirtualTreeContainer';

const copy = (text: string) => void runCommand('app.copyText', { text });
const copyData = (entry: LogEntry) => copy(dataLines(entry.data).join('\n'));

/**
 * Develop › Logs (page `logs`, development builds only): what main-side
 * features wrote with `context.log`, live, newest first, as a tree by scope
 * or one flat list. An entry with data unfolds into its JSON (→, Enter or a
 * double-click); its menu copies it. The level, the hidden scopes, the
 * grouping and the folded scopes are kept per window, like other pages'.
 */
export function LogsPageContainer() {
  const { entries } = useStore('dev.logs');
  const { platform, shortcutFor, acceleratorFor } = usePlatform();
  const rowHeight = useTokenPx('--list-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const openMenu = useContextMenu();
  const viewMenu = useMenuButton();
  const [grouping, setGrouping] = usePersistentState<LogsGrouping>(
    'relay.logs.grouping',
    'scope',
  );
  const [level, setLevel] = usePersistentState<LogLevel>(
    'relay.logs.level',
    'debug',
  );
  const [hidden, setHidden] = usePersistentState<string[]>(
    'relay.logs.hiddenScopes',
    [],
  );
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.logs.collapsed',
    [],
  );
  // Unfolded entries last only while the app runs, as their ids do.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const shown = useMemo(
    () => shownEntries(entries, level, hidden),
    [entries, level, hidden],
  );
  const roots = useMemo(() => logTree(shown, grouping), [shown, grouping]);
  const scopes = useMemo(() => logScopes(entries), [entries]);
  const byKey = useMemo(
    () => new Map(shown.map((entry) => [entryKey(entry), entry])),
    [shown],
  );
  const expanded = useMemo(
    () =>
      new Set([
        ...roots
          .filter((root) => root.item.kind === 'scope')
          .map((root) => root.key)
          .filter((key) => !collapsed.includes(key)),
        ...unfolded,
      ]),
    [roots, collapsed, unfolded],
  );

  const toggleScope = (scope: string) =>
    setHidden((list) =>
      list.includes(scope) ? list.filter((s) => s !== scope) : [...list, scope],
    );
  useCommandHandler('logs.toggleGrouping', () =>
    setGrouping((g) => (g === 'scope' ? 'flat' : 'scope')),
  );
  useCommandHandler('logs.setLevel', ({ level }) => setLevel(level));
  useCommandHandler('logs.toggleScope', ({ scope }) => toggleScope(scope));

  const clear = () => void runCommand('logs.clear', undefined);

  const openViewMenu = () =>
    void viewMenu.show([
      {
        label: 'Level',
        meta: LEVEL_LABELS[level],
        submenu: () =>
          LOG_LEVELS.map((value) => ({
            label: LEVEL_LABELS[value],
            lead: <Dot tone={LEVEL_TONES[value]} />,
            checked: value === level,
            run: () => void runCommand('logs.setLevel', { level: value }),
          })),
        run: () => {},
      },
      {
        label: 'Scopes',
        enabled: scopes.length > 0,
        submenu: () =>
          scopes.map((scope) => ({
            label: scope,
            checked: !hidden.includes(scope),
            run: () => void runCommand('logs.toggleScope', { scope }),
          })),
        run: () => {},
      },
      { separator: true },
      {
        label: 'Group by Scope',
        checked: grouping === 'scope',
        accelerator: acceleratorFor('logs.toggleGrouping'),
        run: () => void runCommand('logs.toggleGrouping', undefined),
      },
      { separator: true },
      {
        label: 'Clear Logs',
        accelerator: acceleratorFor('logs.clear'),
        run: clear,
      },
    ]);

  const nodeMenu = (node: LogNode, at?: { x: number; y: number }) => {
    let items: MenuEntry[];
    if (node.kind === 'scope') {
      items = [
        { header: node.scope },
        {
          label: `Hide ${node.scope}`,
          run: () => toggleScope(node.scope),
        },
      ];
    } else if (node.kind === 'entry') {
      const { entry } = node;
      setSelected(new Set([entryKey(entry)]));
      items = [
        { header: `${entry.level} · ${entry.scope}` },
        { label: 'Copy Entry', run: () => copy(entryText(entry)) },
        {
          label: 'Copy Data as JSON',
          enabled: entry.data !== undefined,
          run: () => copyData(entry),
        },
        { separator: true },
        {
          label: `Hide ${entry.scope}`,
          run: () => toggleScope(entry.scope),
        },
      ];
    } else {
      items = [{ label: 'Copy Line', run: () => copy(node.text.trim()) }];
    }
    void openMenu(
      [
        ...items,
        { separator: true },
        {
          label: 'Clear Logs',
          accelerator: acceleratorFor('logs.clear'),
          run: clear,
        },
      ],
      at,
    );
  };

  const filtered = [
    level !== 'debug' && LEVEL_LABELS[level],
    hidden.length > 0 &&
      `${hidden.length} ${hidden.length === 1 ? 'scope' : 'scopes'} hidden`,
  ].filter(Boolean);

  const hint = (id: 'logs.clear' | 'view.focusSearch', label: string) => {
    const keys = shortcutFor(id);
    return keys ? [{ keys: [keys], label }] : [];
  };
  const hints = [
    { keys: ['↑', '↓'], label: 'Move' },
    { keys: ['→', '←'], label: 'Fold' },
    { keys: [platform === 'macos' ? '⌘C' : 'Ctrl+C'], label: 'Copy' },
    ...hint('logs.clear', 'Clear'),
    ...hint('view.focusSearch', 'Commands'),
    { keys: ['⇧F10'], label: 'Menu' },
  ];

  const list = (
    <VirtualTreeContainer<LogNode>
      roots={roots}
      expanded={expanded}
      onExpandedChange={(next) => {
        const scopeRoots = roots.filter((r) => r.item.kind === 'scope');
        setCollapsed([
          // Folded scopes not written to lately stay folded.
          ...collapsed.filter((key) => !scopeRoots.some((r) => r.key === key)),
          ...scopeRoots.filter((r) => !next.has(r.key)).map((r) => r.key),
        ]);
        setUnfolded(new Set([...next].filter((key) => byKey.has(key))));
      }}
      rowSize={(node) => (node.kind === 'scope' ? headerHeight : rowHeight)}
      isSelectable={(node) => node.kind === 'entry'}
      getLabel={(node) =>
        node.kind === 'scope'
          ? node.scope
          : node.kind === 'entry'
            ? node.entry.message
            : node.text
      }
      multiple={false}
      label="Logs"
      selection={selected}
      onSelectionChange={(keys) => {
        setSelected(keys);
        // One entry picked: the side panel shows it.
        const picked = keys.size === 1 ? byKey.get([...keys][0]) : undefined;
        if (picked) setLogsCursor({ current: picked.id });
      }}
      onActivate={([key]) => {
        const entry = byKey.get(key);
        if (!entry || entry.data === undefined) return;
        setUnfolded((keys) => {
          const next = new Set(keys);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
      }}
      onItemContextMenu={nodeMenu}
      onKeyDown={(event, node) => {
        const mod = platform === 'macos' ? event.metaKey : event.ctrlKey;
        if (!mod || event.key.toLowerCase() !== 'c' || !node) return false;
        event.preventDefault();
        if (node.kind === 'entry') copy(entryText(node.entry));
        else if (node.kind === 'line') copy(node.text.trim());
        else copy(node.scope);
        return true;
      }}
      stickyRoots={grouping === 'scope'}
      empty={
        <MessagePresenter
          title={entries.length === 0 ? 'No logs yet' : 'No logs here'}
          detail={
            entries.length === 0
              ? 'Main-side features write here with context.log.debug(scope, message, data).'
              : 'The level or hidden scopes leave nothing to show.'
          }
        />
      }
      renderItem={(node, state) =>
        node.kind === 'scope' ? (
          <GroupHeaderPresenter
            title={node.scope}
            count={node.count}
            expanded={state.expanded}
            focused={state.focused}
          />
        ) : node.kind === 'entry' ? (
          <LogEntryRowPresenter
            tone={LEVEL_TONES[node.entry.level]}
            time={logTime(node.entry.at)}
            scope={node.showScope ? node.entry.scope : undefined}
            message={node.entry.message}
            expanded={state.hasChildren ? state.expanded : undefined}
            selected={state.selected}
            focused={state.focused}
          />
        ) : (
          <LogDataLinePresenter text={node.text} focused={state.focused} />
        )
      }
    />
  );

  return (
    <IssuesViewLayout
      header={
        <LogsHeaderPresenter
          count={shown.length}
          status={filtered.join(' · ') || undefined}
          clearShortcut={shortcutFor('logs.clear')}
          onClear={clear}
          menuOpen={viewMenu.open}
          menuButtonRef={viewMenu.buttonRef}
          onOpenMenu={openViewMenu}
          grouping={grouping}
          onGroupingChange={setGrouping}
        />
      }
      body={
        <KeyedListLayout
          list={list}
          keys={<KeyHintsContainer hints={hints} />}
        />
      }
    />
  );
}
