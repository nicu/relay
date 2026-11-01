import { useMemo, useState, type KeyboardEvent } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import { nextAfter } from '../../shared/list-page';
import { blankRule, newRuleId } from '../../shared/rules/factory';
import {
  matchesRulesFilter,
  ruleListRows,
  type RulesFilter,
} from '../../shared/rules/list';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useImportChecklist } from './useImportChecklist';
import { useListPageCursor } from './useListPageCursor';
import { usePaletteContext } from './usePaletteContext';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { selectRule, useRulesCursor } from './useRulesCursor';

/**
 * The Rules page's state and handlers: the filtered list, the rule commands
 * (⌘D, ⌘⌫, Space), import and export, drag to reorder.
 */
export function useRulesPage() {
  const { acceleratorFor } = usePlatform();
  const entry = useCommandEntry();
  const rules = useRules();
  const cursor = useRulesCursor();
  const [filter, setFilter] = usePersistentState<RulesFilter>(
    'relay.rules.filter',
    'all',
  );
  const openMenu = useContextMenu();
  const add = useMutation('ruleCreate');
  const toggle = useMutation('ruleToggle');
  const reorder = useMutation('ruleReorder');
  const duplicate = useMutation('ruleDuplicate');
  const remove = useMutation('ruleDelete');
  const importRules = useMutation('rulesImport');

  const [confirmDelete, setConfirmDelete] = useState<Rule | null>(null);
  const rulesMenu = useMenuButton();

  const all = useMemo(() => rules.data?.rules ?? [], [rules.data]);
  const { shown, rows } = useMemo(
    () => ruleListRows(all, filter),
    [all, filter],
  );
  const current = all.find((e) => e.rule.id === cursor.current);

  const { listRef, markNew } = useListPageCursor({
    all,
    shown,
    idOf: (e: RuleEntry) => e.rule.id,
    rowIndex: (id) =>
      rows.findIndex((r) => r.kind === 'rule' && r.entry.rule.id === id),
    current: cursor.current,
    status: rules.status,
    select: selectRule,
  });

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
    if (!matchesRulesFilter(rule, filter)) setFilter('all');
    markNew(rule.id);
    selectRule(rule.id, true);
  };

  const duplicateRule = (target: RuleEntry | undefined) => {
    if (!target) return;
    const newId = newRuleId();
    void duplicate.run({ id: target.rule.id, newId });
    markNew(newId);
    selectRule(newId);
  };

  const askDelete = (target: RuleEntry | undefined) => {
    // Built-in rules can be turned off or reset, never deleted.
    if (target && !target.rule.builtIn) setConfirmDelete(target.rule);
  };

  const deleteNow = (rule: Rule) => {
    setConfirmDelete(null);
    const next = nextAfter(shown, (e) => e.rule.id, rule.id);
    void remove.run({ ids: [rule.id] });
    selectRule(next ? next.rule.id : null);
  };

  const importing = useImportChecklist(
    () => runCommand('rules.readImport', undefined),
    (e) => e.rule.id,
  );

  const applyImport = () => {
    if (!importing.state) return;
    void importRules.run({
      rules: importing.state.preview.entries.map((e) => e.rule),
      ids: [...importing.state.chosen],
    });
    importing.close();
  };

  useCommandHandler('rules.new', () => create(blankRule()));
  useCommandHandler('rules.import', () => void importing.start());
  useCommandHandler('rules.toggle', () => {
    if (current) void toggle.run({ ids: [current.rule.id] });
  });
  useCommandHandler('rules.duplicate', () => duplicateRule(current));
  useCommandHandler('rules.delete', () => askDelete(current));
  useCommandHandler('rules.exportSelected', () => {
    if (current) void runCommand('rules.export', { ids: [current.rule.id] });
  });

  // The header's Rules menu: what acts on all of them.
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

  const rowMenu = (target: RuleEntry, at?: { x: number; y: number }) => {
    selectRule(target.rule.id);
    void openMenu(
      [
        { header: target.rule.name },
        {
          label: 'Duplicate',
          accelerator: acceleratorFor('rules.duplicate'),
          run: () => duplicateRule(target),
        },
        {
          label: 'Export…',
          run: () => void runCommand('rules.export', { ids: [target.rule.id] }),
        },
        { separator: true },
        {
          label: 'Delete',
          accelerator: acceleratorFor('rules.delete'),
          enabled: !target.rule.builtIn,
          run: () => askDelete(target),
        },
      ],
      at,
    );
  };

  /** Space and ↵ on the row under the cursor; true when it took the key. */
  const rowKey = (event: KeyboardEvent, focusedIndex: number) => {
    const row = rows[focusedIndex];
    const target = row?.kind === 'rule' ? row.entry : undefined;
    if (!target || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === ' ') {
      event.preventDefault();
      void toggle.run({ ids: [target.rule.id] });
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      selectRule(target.rule.id, true);
      return true;
    }
    return false;
  };

  // The full order goes to main.
  const reorderable = useDragReorder(
    all.map((e) => e.rule.id),
    (ids) => void reorder.run({ ids }),
  );

  return {
    rules,
    all,
    rows,
    filter,
    setFilter,
    openId: cursor.current,
    listRef,
    rulesMenu,
    openRulesMenu,
    rowMenu,
    rowKey,
    rowProps: reorderable.rowProps,
    toggleRule: (id: string) => void toggle.run({ ids: [id] }),
    importing,
    applyImport,
    confirmDelete,
    deleteNow,
    cancelDelete: () => setConfirmDelete(null),
  };
}

export type RulesPage = ReturnType<typeof useRulesPage>;
