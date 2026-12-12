import { statusKind } from '../../shared/workflow';
import type { MouseEvent } from 'react';
import type { Issue } from '../../shared/data/models';
import {
  blankRow,
  rowAt,
  rowWithOp,
  toggledValue,
  withGroupMatch,
  withRow,
  withRowGrouped,
  withoutGroup,
  type RowPath,
} from '../../shared/rules/edit';
import {
  WORKDAY,
  fieldsFor,
  type ConditionBlock,
  type ConditionRow,
  type ConditionValue,
  type Rule,
} from '../../shared/rules/model';
import type { MenuEntry } from './useContextMenu';
import { menuAnchor, useContextMenu } from './useContextMenu';
import { useIssueCandidates } from './useIssueCandidates';
import { useRuleStatusChoices } from './useRuleStatusChoices';
import {
  conditionValueView,
  conditionWarnings,
} from '../view-models/ruleCondition';
import {
  fieldEntries,
  groupEntries,
  opEntries,
} from '../view-models/ruleMenus';

/** How the rule form changes its draft. */
export interface RuleEdit {
  /** The latest rule, also between a change and the parent's next render. */
  latest: () => Rule;
  /** `typing`: a keystroke in a text field. */
  edit: (change: (rule: Rule) => Rule, typing?: boolean) => void;
}

/**
 * A rule's condition rows: their menus, value, warnings and edits. The rows
 * are drawn by `RuleConditionContainer`, one hook for all of them.
 */
export function useRuleConditions(
  { latest, edit }: RuleEdit,
  workdayHours: number,
  emptyPath: RowPath | null,
) {
  const openMenu = useContextMenu();
  const candidates = useIssueCandidates();
  const statuses = useRuleStatusChoices();

  const setRow = (path: RowPath, row: ConditionRow | null, typing = false) =>
    edit((rule) => withRow(rule, path, row), typing);

  const setValue = (path: RowPath, value: ConditionValue, typing = false) =>
    setRow(path, { ...rowAt(latest(), path), value }, typing);

  const fieldMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const { block, index, row } = path;
    const entries = fieldEntries(
      fieldsFor(latest().when.kind, block),
      rowAt(latest(), path),
      (field) => setRow(path, blankRow(field)),
      row === undefined
        ? (match) => edit((r) => withRowGrouped(r, block, index, match))
        : undefined,
    );
    void openMenu(entries, menuAnchor(event.currentTarget));
  };

  const opMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const row = rowAt(latest(), path);
    const entries = opEntries(
      row,
      workdayHours,
      (op) => setRow(path, rowWithOp(row, op)),
      (op) => setRow(path, { ...row, op, value: WORKDAY }),
    );
    void openMenu(entries, menuAnchor(event.currentTarget));
  };

  /**
   * Issue is: the `#` menu's issues (recently open, then My work; typing
   * searches every stored issue), those chosen when it opened first. Each
   * is a checklist row: its box adds or removes its key and keeps the menu
   * open, the row does and closes.
   */
  const issueMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const keysNow = () =>
      (rowAt(latest(), path).value as string[] | null) ?? [];
    const first = keysNow();
    const toggle = (key: string) =>
      setValue(path, toggledValue(keysNow(), key));
    const pick = (issue: Issue) => toggle(issue.key);
    const known = new Map(candidates.issues.map((i) => [i.key, i]));
    const checkRow = (key: string, row: MenuEntry): MenuEntry => ({
      ...row,
      checked: keysNow().includes(key),
      toggle: () => toggle(key),
    });
    // The order it opened in, so a toggle never moves rows under the pointer.
    const rows = (): MenuEntry[] => [
      { header: 'Issue' },
      ...first.map((key) => {
        const issue = known.get(key);
        return checkRow(
          key,
          issue
            ? candidates.row(issue, pick)
            : { label: key, issueKey: key, run: () => toggle(key) },
        );
      }),
      ...candidates.issues
        .filter((issue) => !first.includes(issue.key))
        .map((issue) => checkRow(issue.key, candidates.row(issue, pick))),
    ];
    void openMenu(rows(), menuAnchor(event.currentTarget), {
      ...candidates.options(pick),
      label: 'Issue',
      live: rows,
    });
  };

  const groupMenu = (
    block: ConditionBlock,
    index: number,
    event: MouseEvent<HTMLElement>,
  ) =>
    void openMenu(
      groupEntries(
        (match) => edit((rule) => withGroupMatch(rule, block, index, match)),
        () => edit((rule) => withoutGroup(rule, block, index)),
      ),
      menuAnchor(event.currentTarget),
    );

  const valueView = (
    path: RowPath,
    open: boolean,
    onOpen: (event: MouseEvent<HTMLElement>) => void,
  ) =>
    conditionValueView(rowAt(latest(), path), {
      workdayHours,
      open,
      autoFocus:
        emptyPath?.block === path.block &&
        emptyPath.index === path.index &&
        path.row === undefined,
      onOpen,
      onIssues: (event) => issueMenu(path, event),
      onValue: (value, typing) => setValue(path, value, typing),
      statusOf: (name) => {
        const choice = statuses.choices.find((one) => one.name === name);
        return choice ? statusKind({ id: '', ...choice }) : undefined;
      },
    });

  const warningsFor = (path: RowPath) =>
    conditionWarnings(rowAt(latest(), path), statuses, (value) =>
      setValue(path, value),
    );

  return {
    statuses,
    setRow,
    setValue,
    fieldMenu,
    opMenu,
    groupMenu,
    valueView,
    warningsFor,
  };
}
