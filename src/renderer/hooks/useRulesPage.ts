import { useMemo } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import { blankRule, newRuleId } from '../../shared/rules/factory';
import {
  matchesRulesFilter,
  ruleListRows,
  type RuleListRow,
  type RulesFilter,
} from '../../shared/rules/list';
import type { Rule } from '../../shared/rules/model';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useEntityListPage } from './useEntityListPage';
import { useImportChecklist } from './useImportChecklist';
import { useListFilter } from './useListFilter';

const idOf = (entry: RuleEntry) => entry.rule.id;
import { useStore } from './useStore';

/**
 * The Rules page's state and handlers, on the list pages' hook
 * (`useEntityListPage`): the filtered list, the rule commands (⌘N, ⌘D, ⌘⌫,
 * Space through the keymap), import and export, drag to reorder. Deleting
 * is an undo step; built-in rules are turned off or reset, never deleted.
 */
export function useRulesPage() {
  const entry = useCommandEntry();
  const rules = useRules();
  const [filter, setFilter] = useListFilter<RulesFilter>('rules');
  const add = useMutation('ruleCreate');
  const toggle = useMutation('ruleToggle');
  const reorder = useMutation('ruleReorder');
  const duplicate = useMutation('ruleDuplicate');
  const remove = useMutation('ruleDelete');
  const importRules = useMutation('rulesImport');
  const rulesMenu = useMenuButton();
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;

  const all = useMemo(() => rules.data?.rules ?? [], [rules.data]);
  const { shown, rows } = useMemo(
    () => ruleListRows(all, filter),
    [all, filter],
  );
  const toggleRule = (id: string) => void toggle.run({ ids: [id] });

  const page = useEntityListPage<RuleEntry, RuleListRow>({
    page: 'rules',
    all,
    shown,
    rows,
    itemOf: (row) => (row.kind === 'rule' ? row.entry : undefined),
    idOf,
    status: rules.status,
    keys: { 'rules.toggle': (target) => toggleRule(idOf(target)) },
    palette: (current) => ({
      kinds: ['rule'],
      count: 1,
      title: current.rule.name,
      issueKeys: [],
    }),
    header: (target) => target.rule.name,
    menu: () => [
      entry('automation.duplicate', { kind: 'rule' }, { label: 'Duplicate' }),
      entry(
        'automation.exportSelected',
        { kind: 'rule' },
        { label: 'Export…' },
      ),
    ],
    remove: {
      command: 'automation.delete',
      kind: 'rule',
      run: (targets) => void remove.run({ ids: targets.map(idOf) }),
      can: (target) => !target.rule.builtIn,
    },
  });
  const { current, markNew, select } = page;

  // ── Commands ─────────────────────────────────────────────────────────
  const create = (rule: Rule) => {
    void add.run({ rule });
    if (!matchesRulesFilter(rule, filter)) setFilter('all');
    markNew(rule.id);
    select(rule.id, true);
  };

  const duplicateRule = (target: RuleEntry | null) => {
    if (!target) return;
    const newId = newRuleId();
    void duplicate.run({ id: target.rule.id, newId });
    markNew(newId);
    select(newId);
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

  useCommandHandler(
    'automation.new',
    () => create(blankRule()),
    true,
    false,
    'rule',
  );
  useCommandHandler(
    'automation.import',
    () => void importing.start(),
    true,
    false,
    'rule',
  );
  useCommandHandler(
    'rules.toggle',
    () => current && toggleRule(current.rule.id),
    !!current,
  );
  useCommandHandler(
    'automation.duplicate',
    () => duplicateRule(current),
    !!current,
    false,
    'rule',
  );
  useCommandHandler(
    'automation.exportSelected',
    () => {
      if (current) void runCommand('rules.export', { ids: [current.rule.id] });
    },
    !!current,
    false,
    'rule',
  );

  // The header's Rules menu: what acts on all of them.
  const openRulesMenu = () =>
    void rulesMenu.show([
      entry('rules.resort'),
      {
        ...entry('rules.toggleRunAfterSync'),
        checked: prefs.rulesRunAfterSync,
      },
      entry('rules.editTestingInstructions'),
      { separator: true },
      entry('automation.import', { kind: 'rule' }),
      {
        label: 'Export',
        submenu: () => [
          entry('rules.export', undefined, { label: 'All rules…' }),
          {
            ...entry(
              'automation.exportSelected',
              { kind: 'rule' },
              {
                label: 'This rule…',
              },
            ),
            enabled: !!current,
          },
        ],
        run: () => {},
      },
    ]);

  // The full order goes to main.
  const reorderable = useDragReorder(
    all.map(idOf),
    (ids) => void reorder.run({ ids }),
  );

  return {
    ...page,
    rules,
    all,
    rows,
    filter,
    setFilter,
    rulesMenu,
    openRulesMenu,
    rowProps: reorderable.rowProps,
    toggleRule,
    importing,
    applyImport,
  };
}

export type RulesPage = ReturnType<typeof useRulesPage>;
