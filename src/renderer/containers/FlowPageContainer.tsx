import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { RulesImportPreview } from '../../shared/commands';
import type { RuleEntry } from '../../shared/data/rules';
import { ruleKind, type Rule } from '../../shared/rules/model';
import { ruleSentence, triggerLabel } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { decidingDraft } from '../hooks/useRuleDrafts';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import { useElementWidth } from '../hooks/useElementWidth';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { RuleRowPresenter } from '../presenters/RuleRowPresenter';
import { RulesFooterPresenter } from '../presenters/RulesFooterPresenter';
import {
  RULES_FILTERS,
  RulesHeaderPresenter,
  type RulesFilter,
} from '../presenters/RulesHeaderPresenter';
import {
  RulesImportPresenter,
  type RulesImportRowView,
} from '../presenters/RulesImportPresenter';
import { DryRunContainer, type DryRunRequest } from './DryRunContainer';
import { blankRule, newRuleId } from '../../shared/rules/factory';
import { selectRule, useRulesCursor } from '../hooks/useRulesCursor';
import {
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';

type Drop = { id: string; at: 'before' | 'after' } | null;

interface ImportState {
  preview: RulesImportPreview;
  chosen: ReadonlySet<string>;
}

const matchesFilter = (rule: Rule, filter: RulesFilter) =>
  filter === 'all' || ruleKind(rule) === filter;

/** Where focus is in the editor panel, ⌘R dry-runs the open rule. */
const editorHasFocus = () =>
  !!document.activeElement?.closest('[data-rule-editor]');

/**
 * Flow → Rules: the ordered rule list with its filter, ⋯ import
 * and export, drag to reorder, and the rule commands (⌘R, ⌘D, ⌘⌫, Space).
 * The editor in the right panel is `RuleEditorContainer`.
 */
export function FlowPageContainer() {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const rules = useRules();
  const [cursor] = useRulesCursor();
  const [filter, setFilter] = usePersistentState<RulesFilter>(
    'jiraAssistant.rules.filter',
    'all',
  );
  const rowHeight = useTokenPx('--rule-row-min-h');
  const compactWidth = useTokenPx('--rules-compact-w');
  const pageRef = useRef<HTMLDivElement>(null);
  const pageWidth = useElementWidth(pageRef);
  const filterMenu = useMenuButton();
  const openMenu = useContextMenu();
  const add = useMutation('ruleCreate');
  const toggle = useMutation('ruleToggle');
  const reorder = useMutation('ruleReorder');
  const duplicate = useMutation('ruleDuplicate');
  const remove = useMutation('ruleDelete');
  const importRules = useMutation('rulesImport');

  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [dryRun, setDryRun] = useState<DryRunRequest | null>(null);
  const [importing, setImporting] = useState<ImportState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Rule | null>(null);
  const moreMenu = useMenuButton();

  const all = useMemo(() => rules.data?.rules ?? [], [rules.data]);
  const shown = useMemo(
    () => all.filter((entry) => matchesFilter(entry.rule, filter)),
    [all, filter],
  );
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
      const index = shown.findIndex((e) => e.rule.id === cursor.current);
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

  // Unsaved edits run as they stand (read-only until saved); an edit that
  // decides nothing differently (the apply option) runs the saved rule.
  const dryRunRule = (entry: RuleEntry | undefined) => {
    if (!entry) return;
    const draft = decidingDraft(entry.rule);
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

  const openMore = () =>
    void moreMenu.show([
      {
        label: 'Apply rules to existing events',
        run: () => void runCommand('rules.resort', undefined),
      },
      { separator: true },
      { label: 'Import rules…', run: () => void startImport() },
      {
        label: 'Export all rules…',
        run: () => void runCommand('rules.export', undefined),
      },
      {
        label: 'Export this rule…',
        enabled: !!current,
        run: () =>
          current &&
          void runCommand('rules.export', { ids: [current.rule.id] }),
      },
    ]);

  const openFilter = () =>
    void filterMenu.show(
      RULES_FILTERS.map(({ value, label }) => ({
        label,
        checked: filter === value,
        run: () => setFilter(value),
      })),
    );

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
  const dragHandlers = (entry: RuleEntry) => ({
    onDragStart: (event: DragEvent<HTMLDivElement>) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', entry.rule.id);
      setDrag(entry.rule.id);
    },
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (!drag || drag === entry.rule.id) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const at =
        event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      if (drop?.id !== entry.rule.id || drop.at !== at) {
        setDrop({ id: entry.rule.id, at });
      }
    },
    onDragLeave: () => {
      if (drop?.id === entry.rule.id) setDrop(null);
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      if (drag && drop) {
        const ids = all.map((e) => e.rule.id).filter((id) => id !== drag);
        const target = ids.indexOf(drop.id);
        ids.splice(drop.at === 'before' ? target : target + 1, 0, drag);
        void reorder.run({ ids });
      }
      setDrag(null);
      setDrop(null);
    },
    onDragEnd: () => {
      setDrag(null);
      setDrop(null);
    },
  });

  // ── Render ───────────────────────────────────────────────────────────
  const header = (
    <RulesHeaderPresenter
      count={all.length}
      filter={filter}
      onFilterChange={setFilter}
      compact={pageWidth > 0 && pageWidth < compactWidth}
      filterOpen={filterMenu.open}
      filterButtonRef={filterMenu.buttonRef}
      onOpenFilter={openFilter}
      onNewRule={() => void runCommand('rules.new', undefined)}
      moreOpen={moreMenu.open}
      moreButtonRef={moreMenu.buttonRef}
      onOpenMore={openMore}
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
      <VirtualListContainer<RuleEntry>
        handleRef={listRef}
        items={shown}
        getKey={(entry) => entry.rule.id}
        estimateSize={() => rowHeight}
        measure
        vimKeys
        multiple={false}
        label="Rules"
        getLabel={(entry) => entry.rule.name}
        selection={
          cursor.current ? new Set([cursor.current]) : new Set<string>()
        }
        onSelectionChange={(next) => {
          const id = [...next][0];
          if (id) selectRule(id);
        }}
        onActivate={(ids) => ids[0] && selectRule(ids[0], true)}
        onItemContextMenu={(entry, at) => rowMenu(entry, at)}
        onKeyDown={(event, navigation) => {
          const entry = shown[navigation.focusedIndex];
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
        renderItem={(entry, state) => (
          <RuleRowPresenter
            name={entry.rule.name}
            tokens={ruleSentence(entry.rule)}
            enabled={entry.rule.enabled}
            onToggle={() => void toggle.run({ ids: [entry.rule.id] })}
            when={entry.rule.on.map(triggerLabel).join(', ') || 'never'}
            builtIn={!!entry.rule.builtIn}
            selected={state.selected}
            focused={state.focused}
            dragging={drag === entry.rule.id}
            drop={drop?.id === entry.rule.id ? drop.at : null}
            {...dragHandlers(entry)}
          />
        )}
      />
    );
  }

  const importRows: RulesImportRowView[] =
    importing?.preview.entries.map((entry) => ({
      id: entry.rule.id,
      name: entry.rule.name,
      state: entry.state,
      unknownStatuses: entry.unknownStatuses,
      checked: importing.chosen.has(entry.rule.id),
    })) ?? [];

  const overlay = (
    <>
      {dryRun && (
        <DryRunContainer request={dryRun} onClose={() => setDryRun(null)} />
      )}
      {importing && (
        <RulesImportPresenter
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
        />
      }
      overlay={overlay}
    />
  );
}
