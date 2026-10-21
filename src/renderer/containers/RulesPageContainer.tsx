import { COMMANDS, type CommandId } from '../../shared/commands';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RulesImportPreview } from '../../shared/commands';
import type { RuleEntry } from '../../shared/data/rules';
import { formatDayMonth } from '../../shared/format';
import { isForIssues, ruleKind, type Rule } from '../../shared/rules/model';
import { ruleSentence, triggerLabel } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { ruleDraft } from '../hooks/useRuleDrafts';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import { useDragReorder } from '../hooks/useDragReorder';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { RuleRowPresenter } from '../presenters/RuleRowPresenter';
import { RulesFooterPresenter } from '../presenters/RulesFooterPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import {
  ImportChecklistPresenter,
  type ImportChecklistRowView,
} from '../presenters/ImportChecklistPresenter';
import { DryRunContainer, type DryRunRequest } from './DryRunContainer';
import { RulesListQuestionContainer } from './RulesListQuestionContainer';
import { blankRule, newRuleId } from '../../shared/rules/factory';
import { selectRule, useRulesCursor } from '../hooks/useRulesCursor';
import {
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader, type SegmentedOption } from '../primitives';

type RulesFilter = 'all' | 'needs_me' | 'hide' | 'act';

const FILTERS: SegmentedOption<RulesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_me', label: 'Inbox' },
  { value: 'hide', label: 'Hide' },
  { value: 'act', label: 'Act for me' },
];

interface ImportState {
  preview: RulesImportPreview;
  chosen: ReadonlySet<string>;
}

/** A row of the list: a rule, or the For specific issues heading. */
type RuleListRow =
  | { kind: 'rule'; entry: RuleEntry }
  | { kind: 'section'; title: string; count: number };

const SPECIFIC = 'section:specific';

const matchesFilter = (rule: Rule, filter: RulesFilter) =>
  filter === 'all' || ruleKind(rule) === filter;

/** Where focus is in the editor panel, ⌘R dry-runs the open rule. */
const editorHasFocus = () =>
  !!document.activeElement?.closest('[data-panel="rule-editor"]');

/**
 * The Rules page: the ordered rule list with its filter, ⋯ import
 * and export, drag to reorder, and the rule commands (⌘R, ⌘D, ⌘⌫, Space).
 * The editor in the right panel is `RuleEditorContainer`.
 */
export function RulesPageContainer() {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const rules = useRules();
  const cursor = useRulesCursor();
  const [filter, setFilter] = usePersistentState<RulesFilter>(
    'relay.rules.filter',
    'all',
  );
  const rowHeight = useTokenPx('--rule-row-min-h');
  const pageRef = useRef<HTMLDivElement>(null);
  const openMenu = useContextMenu();
  const add = useMutation('ruleCreate');
  const toggle = useMutation('ruleToggle');
  const reorder = useMutation('ruleReorder');
  const duplicate = useMutation('ruleDuplicate');
  const remove = useMutation('ruleDelete');
  const importRules = useMutation('rulesImport');

  const [dryRun, setDryRun] = useState<DryRunRequest | null>(null);
  const [importing, setImporting] = useState<ImportState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Rule | null>(null);
  const rulesMenu = useMenuButton();

  const all = useMemo(() => rules.data?.rules ?? [], [rules.data]);
  // Rules for specific issues sit under the rest, in their own section.
  const { shown, rows } = useMemo(() => {
    const listed = all.filter((entry) => matchesFilter(entry.rule, filter));
    const general = listed.filter((e) => !isForIssues(e.rule));
    const specific = listed.filter((e) => isForIssues(e.rule));
    const row = (entry: RuleEntry): RuleListRow => ({ kind: 'rule', entry });
    return {
      shown: [...general, ...specific],
      rows: [
        ...general.map(row),
        ...(specific.length > 0
          ? [
              {
                kind: 'section' as const,
                title: 'For specific issues',
                count: specific.length,
              },
            ]
          : []),
        ...specific.map(row),
      ],
    };
  }, [all, filter]);
  const rowIndex = (id: string | null) =>
    rows.findIndex((r) => r.kind === 'rule' && r.entry.rule.id === id);
  const current = all.find((entry) => entry.rule.id === cursor.current);

  // A rule just created here: selected before the list has it.
  const pendingNew = useRef<string | null>(null);
  const listRef = useRef<VirtualListHandle>(null);

  // Start on the first rule, and move on when the open one is gone.
  useEffect(() => {
    const known = all.some((e) => e.rule.id === cursor.current);
    if (known && pendingNew.current === cursor.current) {
      pendingNew.current = null;
      // Bring the new rule into view.
      const index = rowIndex(cursor.current);
      if (index >= 0) listRef.current?.moveTo(index, 'select');
    }
    if (shown.length === 0 || rules.status !== 'ready') return;
    if (cursor.current && pendingNew.current === cursor.current) return;
    if (!cursor.current || !known) selectRule(shown[0].rule.id);
  }, [cursor.current, all, shown, rules.status]);

  usePaletteContext(
    current
      ? {
          kinds: ['rule'],
          count: 1,
          title: current.rule.name,
          issueKeys: [],
        }
      : null,
  );

  // ── Commands ─────────────────────────────────────────────────────────
  const create = (rule: Rule) => {
    void add.run({ rule });
    if (!matchesFilter(rule, filter)) setFilter('all');
    pendingNew.current = rule.id;
    selectRule(rule.id, true);
  };

  // A new request object each time, so ⌘R again runs again.
  const startDryRun = (ruleIds?: string[]) => setDryRun({ ruleIds });

  // Unsaved edits run as they stand (read-only until saved).
  const dryRunRule = (entry: RuleEntry | undefined) => {
    if (!entry) return;
    const draft = ruleDraft(entry.rule);
    if (draft) setDryRun({ ruleIds: [entry.rule.id], draft, edited: true });
    else startDryRun([entry.rule.id]);
  };

  const duplicateRule = (entry: RuleEntry | undefined) => {
    if (!entry) return;
    const newId = newRuleId();
    void duplicate.run({ id: entry.rule.id, newId });
    pendingNew.current = newId;
    selectRule(newId);
  };

  const askDelete = (entry: RuleEntry | undefined) => {
    // Built-in rules can be turned off or reset, never deleted.
    if (entry && !entry.rule.builtIn) setConfirmDelete(entry.rule);
  };

  const deleteNow = (rule: Rule) => {
    setConfirmDelete(null);
    const index = shown.findIndex((e) => e.rule.id === rule.id);
    const next = shown[index + 1] ?? shown[index - 1];
    void remove.run({ ids: [rule.id] });
    selectRule(next ? next.rule.id : null);
  };

  const startImport = async () => {
    const preview = await runCommand('rules.readImport', undefined);
    if (!preview) return;
    setImporting({
      preview,
      chosen: new Set(
        preview.entries
          .filter((entry) => entry.state !== 'unchanged')
          .map((entry) => entry.rule.id),
      ),
    });
  };

  const applyImport = () => {
    if (!importing) return;
    void importRules.run({
      rules: importing.preview.entries.map((entry) => entry.rule),
      ids: [...importing.chosen],
    });
    setImporting(null);
  };

  useCommandHandler('rules.new', () => create(blankRule()));
  useCommandHandler('rules.import', () => void startImport());
  useCommandHandler('rules.dryRunAll', () => {
    if (editorHasFocus() && current) dryRunRule(current);
    else startDryRun();
  });
  useCommandHandler('rules.dryRun', () => dryRunRule(current));
  useCommandHandler('rules.toggle', () => {
    if (current) void toggle.run({ ids: [current.rule.id] });
  });
  useCommandHandler('rules.duplicate', () => duplicateRule(current));
  useCommandHandler('rules.delete', () => askDelete(current));
  useCommandHandler('rules.exportSelected', () => {
    if (current) void runCommand('rules.export', { ids: [current.rule.id] });
  });

  // The header's Rules menu: what acts on all of them.
  const entry = (id: CommandId, label = COMMANDS[id].title) => ({
    label,
    accelerator: acceleratorFor(id),
    run: () => void runCommand(id, undefined as never),
  });
  const openRulesMenu = () =>
    void rulesMenu.show([
      entry('rules.resort'),
      { separator: true },
      entry('rules.import'),
      {
        label: 'Export',
        submenu: () => [
          entry('rules.export', 'All Rules…'),
          {
            ...entry('rules.exportSelected', 'This Rule…'),
            enabled: !!current,
          },
        ],
        run: () => {},
      },
    ]);

  const rowMenu = (entry: RuleEntry, at?: { x: number; y: number }) => {
    selectRule(entry.rule.id);
    void openMenu(
      [
        { header: entry.rule.name },
        {
          label: 'Duplicate',
          accelerator: acceleratorFor('rules.duplicate'),
          run: () => duplicateRule(entry),
        },
        {
          label: 'Export…',
          run: () => void runCommand('rules.export', { ids: [entry.rule.id] }),
        },
        { separator: true },
        {
          label: 'Delete',
          accelerator: acceleratorFor('rules.delete'),
          enabled: !entry.rule.builtIn,
          run: () => askDelete(entry),
        },
      ],
      at,
    );
  };

  // ── Drag to reorder (the full order goes to main) ────────────────────
  const reorderable = useDragReorder(
    all.map((entry) => entry.rule.id),
    (ids) => void reorder.run({ ids }),
  );

  // ── Render ───────────────────────────────────────────────────────────
  const header = (
    <ListPageHeaderPresenter
      title="Rules"
      count={all.length}
      newLabel="New rule"
      newShortcut={shortcutFor('rules.new')}
      onNew={() => void runCommand('rules.new', undefined)}
      menuLabel="Rules"
      menuOpen={rulesMenu.open}
      menuButtonRef={rulesMenu.buttonRef}
      onOpenMenu={openRulesMenu}
      filterLabel="Show rules"
      filters={FILTERS}
      filter={filter}
      onFilterChange={setFilter}
    />
  );

  const phase = useLoaderVisible(rules.status === 'loading');
  let list;
  if (phase !== 'content') {
    list = phase === 'loader' && <Loader size="page" label="Loading rules" />;
  } else if (rules.status === 'error' && !rules.data) {
    list = (
      <MessagePresenter
        title="Couldn’t load rules"
        detail={rules.error}
        tone="error"
      />
    );
  } else {
    list = (
      <VirtualListContainer<RuleListRow>
        handleRef={listRef}
        items={rows}
        getKey={(row) => (row.kind === 'rule' ? row.entry.rule.id : SPECIFIC)}
        estimateSize={() => rowHeight}
        measure
        vimKeys
        multiple={false}
        isSelectable={(row) => row.kind === 'rule'}
        skipUnselectable
        label="Rules"
        getLabel={(row) => (row.kind === 'rule' ? row.entry.rule.name : '')}
        selection={
          cursor.current ? new Set([cursor.current]) : new Set<string>()
        }
        onSelectionChange={(next) => {
          const id = [...next][0];
          if (id) selectRule(id);
        }}
        onActivate={(ids) => ids[0] && selectRule(ids[0], true)}
        onItemContextMenu={(row, at) =>
          row.kind === 'rule' && rowMenu(row.entry, at)
        }
        onKeyDown={(event, navigation) => {
          const row = rows[navigation.focusedIndex];
          const entry = row?.kind === 'rule' ? row.entry : undefined;
          if (!entry || event.metaKey || event.ctrlKey || event.altKey) {
            return false;
          }
          if (event.key === ' ') {
            event.preventDefault();
            void toggle.run({ ids: [entry.rule.id] });
            return true;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            selectRule(entry.rule.id, true);
            return true;
          }
          return false;
        }}
        empty={
          <MessagePresenter
            title={all.length === 0 ? 'No rules yet' : 'No rules here'}
            detail={
              all.length === 0
                ? 'Create a rule with New rule, or import some from ⋯.'
                : 'Pick another filter to see the rest.'
            }
          />
        }
        renderItem={(row, state) => {
          if (row.kind === 'section') {
            return (
              <GroupHeaderPresenter
                title={row.title}
                count={row.count}
                focused={state.focused}
              />
            );
          }
          const { rule } = row.entry;
          return (
            <RuleRowPresenter
              name={rule.name}
              tokens={ruleSentence(rule)}
              enabled={rule.enabled}
              onToggle={() => void toggle.run({ ids: [rule.id] })}
              when={rule.on.map(triggerLabel).join(', ') || 'never'}
              ended={
                !rule.enabled && rule.endedAt
                  ? `Ended ${formatDayMonth(rule.endedAt)}`
                  : undefined
              }
              builtIn={!!rule.builtIn}
              selected={state.selected}
              focused={state.focused}
              {...reorderable.rowProps(rule.id)}
            />
          );
        }}
      />
    );
  }

  const importRows: ImportChecklistRowView[] =
    importing?.preview.entries.map((entry) => ({
      id: entry.rule.id,
      name: entry.rule.name,
      state: entry.state,
      detail:
        entry.unknownStatuses.length > 0
          ? `Unknown here: ${entry.unknownStatuses.join(', ')}. It arrives turned off.`
          : undefined,
      checked: importing.chosen.has(entry.rule.id),
    })) ?? [];

  const overlay = (
    <>
      {dryRun && (
        <DryRunContainer request={dryRun} onClose={() => setDryRun(null)} />
      )}
      {importing && (
        <ImportChecklistPresenter
          title="Import rules"
          noun={['rule', 'rules']}
          fileName={importing.preview.fileName}
          rows={importRows}
          onToggle={(id) =>
            setImporting((state) => {
              if (!state) return state;
              const chosen = new Set(state.chosen);
              if (chosen.has(id)) chosen.delete(id);
              else chosen.add(id);
              return { ...state, chosen };
            })
          }
          onApply={applyImport}
          onCancel={() => setImporting(null)}
        />
      )}
      {confirmDelete && (
        <ConfirmPresenter
          title="Delete rule?"
          detail={`“${confirmDelete.name}” will stop running. Its past matches stay in the log.`}
          confirmLabel="Delete"
          onConfirm={() => deleteNow(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </>
  );

  return (
    <RulesPageLayout
      pageRef={pageRef}
      header={header}
      list={list}
      footer={
        <RulesFooterPresenter
          shortcut={shortcutFor('rules.dryRunAll')}
          onDryRunAll={() => startDryRun()}
          question={<RulesListQuestionContainer />}
        />
      }
      overlay={overlay}
    />
  );
}
