import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { RulesImportPreview } from '../../shared/commands';
import type { RuleEntry } from '../../shared/data/rules';
import { KEYMAP, bindingLabel, toAccelerator } from '../../shared/keymap';
import { ruleKind, type Rule } from '../../shared/rules/model';
import type { RunResult } from '../../shared/rules/run';
import { ruleSentence, triggerLabel } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import { useElementWidth } from '../hooks/useElementWidth';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RuleConfirmPresenter } from '../presenters/RuleConfirmPresenter';
import { RuleRowPresenter } from '../presenters/RuleRowPresenter';
import { RuleRunResultPresenter } from '../presenters/RuleRunResultPresenter';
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
import { RulesTemplatesPresenter } from '../presenters/RulesTemplatesPresenter';
import { blankRule, newRuleId, RULE_TEMPLATES } from './RulesModel';
import { selectRule, useRulesCursor } from './RulesCursor';
import { VirtualListContainer } from './VirtualListContainer';

type Drop = { id: string; at: 'before' | 'after' } | null;

interface DryRun {
  title: string;
  result: RunResult | null;
  error?: string;
}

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
 * Flow → Rules: the ordered rule list with its filter, templates, ⋯ import
 * and export, drag to reorder, and the rule commands (⌘R, ⌘D, ⌘⌫, Space).
 * The editor in the right panel is `RuleEditorContainer`.
 */
export function FlowPageContainer() {
  const { platform } = usePlatform();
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
  const linkFor = useIssueLinks();
  const save = useMutation('ruleSave');
  const toggle = useMutation('ruleToggle');
  const reorder = useMutation('ruleReorder');
  const duplicate = useMutation('ruleDuplicate');
  const remove = useMutation('ruleDelete');
  const importRules = useMutation('rulesImport');

  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [dryRun, setDryRun] = useState<DryRun | null>(null);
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

  // Start on the first rule, and move on when the open one is gone.
  useEffect(() => {
    const known = all.some((e) => e.rule.id === cursor.current);
    if (known && pendingNew.current === cursor.current) {
      pendingNew.current = null;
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
    void save.run({ rule, after: cursor.current ?? undefined });
    if (!matchesFilter(rule, filter)) setFilter('all');
    pendingNew.current = rule.id;
    selectRule(rule.id, true);
  };

  const startDryRun = (ruleIds: string[] | undefined, title: string) => {
    setDryRun({ title, result: null });
    runCommand('rules.run', { ruleIds, dryRun: true })
      .then((result) =>
        setDryRun((shownRun) =>
          shownRun?.title === title
            ? result
              ? { title, result }
              : { title, result: null, error: 'The run returned nothing.' }
            : shownRun,
        ),
      )
      .catch((error: unknown) =>
        setDryRun({
          title,
          result: null,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
  };

  const dryRunRule = (entry: RuleEntry | undefined) => {
    if (entry) startDryRun([entry.rule.id], `Dry run · ${entry.rule.name}`);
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
    else startDryRun(undefined, 'Dry run · all rules');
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

  const accelerator = (id: keyof typeof KEYMAP) => {
    const binding = KEYMAP[id];
    return binding ? toAccelerator(binding) : undefined;
  };

  const openMore = () =>
    void moreMenu.show([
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
          accelerator: accelerator('rules.duplicate'),
          run: () => duplicateRule(entry),
        },
        {
          label: 'Export…',
          run: () => void runCommand('rules.export', { ids: [entry.rule.id] }),
        },
        { separator: true },
        {
          label: 'Delete',
          accelerator: accelerator('rules.delete'),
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
  const dryRunKey = KEYMAP['rules.dryRunAll'];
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

  let list;
  if (rules.status === 'loading') {
    list = <MessagePresenter title="Loading…" />;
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
                ? 'Start from a template, or create a new rule.'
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
            hits={entry.hits}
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
        <RuleRunResultPresenter
          title={dryRun.title}
          result={dryRun.result}
          error={dryRun.error}
          linkFor={linkFor}
          onClose={() => setDryRun(null)}
        />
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
        <RuleConfirmPresenter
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
      templates={
        <RulesTemplatesPresenter
          templates={RULE_TEMPLATES}
          onPick={(id) => {
            const template = RULE_TEMPLATES.find((t) => t.id === id);
            if (template) create(template.make());
          }}
        />
      }
      list={list}
      footer={
        <RulesFooterPresenter
          shortcut={dryRunKey ? bindingLabel(dryRunKey, platform) : undefined}
          onDryRunAll={() => startDryRun(undefined, 'Dry run · all rules')}
        />
      }
      overlay={overlay}
    />
  );
}
