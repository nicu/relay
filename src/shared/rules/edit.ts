// What the rule editor does to a rule, without the editor: each edit takes a
// rule and returns the next one, so main, MCP tools and plugins can make the
// same edits the form does.

import { scopeOf, type ScopeKind, type WorkScope } from '../conversations';
import type { Recipe } from '../recipes';
import { switchWhen } from './factory';
import {
  FIELDS,
  ME,
  OP_LABELS,
  emptyValue,
  fieldsFor,
  isEventRule,
  isGroup,
  needsValue,
  ruleStatuses,
  sameStatus,
  type Action,
  type Condition,
  type ConditionBlock,
  type ConditionGroup,
  type ConditionRow,
  type FieldKey,
  type Match,
  type Op,
  type Rule,
  type StatusRef,
  type UserRef,
  type WhenKind,
} from './model';
import { NO_WHEN } from './normalize';
import { isStatusKey, statusFromKey, type StatusChoice } from './statuses';
import { valueText } from './text';
import { isEqual } from '../equal';

/** Where a condition row lives: its block, top level or inside a group. */
export interface RowPath {
  block: ConditionBlock;
  index: number;
  row?: number;
}

// ── Conditions ─────────────────────────────────────────────────────────

/** The row at `path`; a top-level path must not be a group. */
export function rowAt(rule: Rule, path: RowPath): ConditionRow {
  const condition = rule[path.block].conditions[path.index];
  return path.row === undefined
    ? (condition as ConditionRow)
    : (condition as ConditionGroup).conditions[path.row];
}

/** The rule with this block's rows replaced. */
export const withConditions = (
  rule: Rule,
  block: ConditionBlock,
  conditions: Condition[],
): Rule => ({ ...rule, [block]: { ...rule[block], conditions } });

/** The rule with the row at `path` replaced, or gone with `null`. */
export function withRow(
  rule: Rule,
  path: RowPath,
  row: ConditionRow | null,
): Rule {
  const conditions = [...rule[path.block].conditions];
  if (path.row === undefined) {
    if (row) conditions[path.index] = row;
    else conditions.splice(path.index, 1);
  } else {
    const group = conditions[path.index] as ConditionGroup;
    const rows = [...group.conditions];
    if (row) rows[path.row] = row;
    else rows.splice(path.row, 1);
    conditions[path.index] = { ...group, conditions: rows };
  }
  return withConditions(rule, path.block, conditions);
}

/** A row on `field` with its first operator and nothing picked. */
export const blankRow = (field: FieldKey): ConditionRow => ({
  field,
  op: FIELDS[field].ops[0],
  value: emptyValue(field),
});

/** A new row for this block: the field a rule most likely starts from. */
export function freshRow(when: WhenKind, block: ConditionBlock): ConditionRow {
  const fields = fieldsFor(when, block);
  const preferred: FieldKey[] = ['change', 'status', 'loggedTime'];
  return blankRow(preferred.find((f) => fields.includes(f)) ?? fields[0]);
}

/** The row with another operator; the value empties only once it needs one. */
export const rowWithOp = (row: ConditionRow, op: Op): ConditionRow => ({
  ...row,
  op,
  value:
    needsValue(op) && !needsValue(row.op) ? emptyValue(row.field) : row.value,
});

/** The top-level row at `index` as the only row of a new group. */
export function withRowGrouped(
  rule: Rule,
  block: ConditionBlock,
  index: number,
  match: Match,
): Rule {
  const conditions = [...rule[block].conditions];
  conditions[index] = {
    match,
    conditions: [conditions[index] as ConditionRow],
  };
  return withConditions(rule, block, conditions);
}

/** The group at `index` with another All / Any. */
export function withGroupMatch(
  rule: Rule,
  block: ConditionBlock,
  index: number,
  match: Match,
): Rule {
  const conditions = [...rule[block].conditions];
  conditions[index] = { ...(conditions[index] as ConditionGroup), match };
  return withConditions(rule, block, conditions);
}

/** The group at `index` dissolved: its rows take its place. */
export function withoutGroup(
  rule: Rule,
  block: ConditionBlock,
  index: number,
): Rule {
  const conditions = [...rule[block].conditions];
  const group = conditions[index] as ConditionGroup;
  conditions.splice(index, 1, ...group.conditions);
  return withConditions(rule, block, conditions);
}

/** The group at `index` with a new row at its end. */
export function withGroupRow(
  rule: Rule,
  block: ConditionBlock,
  index: number,
): Rule {
  const conditions = [...rule[block].conditions];
  const group = conditions[index] as ConditionGroup;
  conditions[index] = {
    ...group,
    conditions: [...group.conditions, freshRow(rule.when.kind, block)],
  };
  return withConditions(rule, block, conditions);
}

/** The first top-level value left to pick: where a dialog puts focus. */
export function firstEmptyValue(rule: Rule): RowPath | null {
  for (const block of ['event', 'if'] as const) {
    const index = rule[block].conditions.findIndex(
      (c) =>
        !isGroup(c) &&
        needsValue(c.op) &&
        Array.isArray(c.value) &&
        c.value.length === 0,
    );
    if (index >= 0) return { block, index };
  }
  return null;
}

/** A group's rows in one line: `Assignee is me · Reporter is me`. */
export const groupSummary = (group: ConditionGroup) =>
  group.conditions
    .map((row) => {
      const value = valueText(row);
      return `${FIELDS[row.field].label} ${OP_LABELS[row.op]}${value ? ` ${value}` : ''}`;
    })
    .join(' · ');

/** What a block with no rows means. */
export function emptyBlockText(rule: Rule, block: ConditionBlock) {
  if (block === 'if' && isEventRule(rule)) {
    return 'Any issue you’re involved in.';
  }
  return rule.when.kind === 'summary'
    ? 'None: it runs at the time, on no issues.'
    : 'Nothing yet: the rule never matches.';
}

// ── Picked values ──────────────────────────────────────────────────────

/** The list with `item` taken out, or added at the end. */
export const toggledValue = <T>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((i) => i !== item) : [...list, item];

/** Change kinds, categories, roles: Any change stands alone. */
export function toggledKind(chosen: readonly string[], id: string): string[] {
  if (chosen.includes(id)) return chosen.filter((v) => v !== id);
  return [...(id === 'any' ? [] : chosen.filter((v) => v !== 'any')), id];
}

/** The statuses with the choice keyed `key` taken out, or added. */
export function toggledStatus(
  choices: readonly StatusChoice[],
  chosen: readonly StatusRef[],
  key: string,
): StatusRef[] {
  const existing = chosen.find((s) => isStatusKey(choices, s, key));
  if (existing) return chosen.filter((s) => s !== existing);
  const ref = statusFromKey(choices, key);
  return [...chosen, ...(ref ? [ref] : [])];
}

/** Move to's status after a pick: the one keyed `key`, or none again. */
export function pickedStatus(
  choices: readonly StatusChoice[],
  current: StatusRef | null,
  key: string,
): StatusRef | null {
  const to = statusFromKey(choices, key);
  const picked = !!current && isStatusKey(choices, current, key);
  return to && !picked ? to : null;
}

/** The statuses with `ref` under the name it has now. */
export const renamedStatus = (
  chosen: readonly StatusRef[],
  ref: StatusRef,
  name: string,
): StatusRef[] => chosen.map((s) => (s === ref ? { ...s, name } : s));

/** The people with `user` taken out (by id), or added at the end. */
export const toggledUser = (
  chosen: readonly UserRef[],
  user: UserRef,
): UserRef[] =>
  chosen.some((u) => u.id === user.id)
    ? chosen.filter((u) => u.id !== user.id)
    : [...chosen, user];

/** A typed account ID added; undefined when blank or already there. */
export function withTypedUser(
  chosen: readonly UserRef[],
  typed: string,
): UserRef[] | undefined {
  const id = typed.trim();
  if (!id || chosen.some((u) => u.id === id)) return undefined;
  return [...chosen, { id, name: id }];
}

/** A typed value added; undefined when blank or already there. */
export function withTypedValue(
  chosen: readonly string[],
  typed: string,
): string[] | undefined {
  const text = typed.trim();
  return text && !chosen.includes(text) ? [...chosen, text] : undefined;
}

/** Everyone a user picker can offer: you, those in rules, those chosen. */
export function usersInRules(
  rules: readonly Rule[],
  chosen: readonly UserRef[],
): Map<string, UserRef> {
  const seen = new Map<string, UserRef>([['me', ME]]);
  for (const rule of rules) {
    const rows = [...rule.event.conditions, ...rule.if.conditions].flatMap(
      (c) => (isGroup(c) ? c.conditions : [c]),
    );
    for (const row of rows) {
      if (FIELDS[row.field].kind !== 'user' || !Array.isArray(row.value)) {
        continue;
      }
      for (const user of row.value as UserRef[]) seen.set(user.id, user);
    }
  }
  for (const user of chosen) seen.set(user.id, user);
  return seen;
}

/** The statuses a value picker opens with. */
export const rowStatuses = (row: Condition): StatusRef[] =>
  !isGroup(row) && FIELDS[row.field].kind === 'status'
    ? [...(row.value as StatusRef[])]
    : [];

/** The status a Move to action picks, as a list. */
export const actionStatuses = (action: Action): StatusRef[] =>
  action.do === 'transition' && action.to ? [action.to] : [];

/** "Also change it": one status swapped for another across other rules. */
export interface StatusReplacement {
  from: StatusRef;
  to: StatusRef;
  /** How many other rules use `from`. */
  count: number;
}

/**
 * After a status pick: the swap to offer, when exactly one status went for
 * one other and other rules still use the old one.
 */
export function statusReplacement(
  start: readonly StatusRef[],
  next: readonly StatusRef[],
  rules: readonly Rule[],
  ruleId: string,
): StatusReplacement | null {
  const removed = start.filter((s) => !next.some((n) => sameStatus(n, s)));
  const added = next.filter((n) => !start.some((s) => sameStatus(s, n)));
  if (removed.length !== 1 || added.length !== 1) return null;
  const count = rules.filter(
    (rule) =>
      rule.id !== ruleId &&
      ruleStatuses(rule).some((s) => sameStatus(s, removed[0])),
  ).length;
  return count > 0 ? { from: removed[0], to: added[0], count } : null;
}

export const replacementText = (count: number) =>
  count === 1
    ? 'Also change it in 1 other rule'
    : `Also change it in ${count} other rules`;

// ── When ───────────────────────────────────────────────────────────────

/**
 * What picking a When kind does: `apply` this rule, `confirm` what it would
 * drop first, or nothing. The same kind only settles a rule that had no When.
 */
export function whenSwitch(
  rule: Rule,
  kind: WhenKind,
): { apply?: Rule; confirm?: string[] } {
  const { rule: next, drops } = switchWhen(rule, kind);
  if (kind === rule.when.kind) {
    return rule.problem === NO_WHEN ? { apply: next } : {};
  }
  return drops.length > 0 ? { confirm: drops } : { apply: next };
}

/** A summary's weekdays with `day` taken out or put in, in order. */
export const toggledDay = (days: readonly number[], day: number) =>
  days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort();

/** A summary's time, as a time field reports it once complete. */
export const isClockText = (at: string) => /^\d{2}:\d{2}$/.test(at);

/** The rule with a summary's slot changed; any other kind stays as it is. */
export const withSlot = (
  rule: Rule,
  change: { days?: number[]; at?: string },
): Rule =>
  rule.when.kind === 'summary'
    ? { ...rule, when: { ...rule.when, ...change } }
    : rule;

// ── Actions ────────────────────────────────────────────────────────────

/** The rule with the action at `index` replaced. */
export function withAction(rule: Rule, index: number, action: Action): Rule {
  const then = [...rule.then];
  then[index] = action;
  return { ...rule, then };
}

/** The rule without the action at `index`. */
export const withoutAction = (rule: Rule, index: number): Rule => ({
  ...rule,
  then: rule.then.filter((_, i) => i !== index),
});

/**
 * The rule with its actions in `order` (each an index into `then`, as a drag
 * reorders them); the same rule when the order hasn't changed.
 */
export function withActionsInOrder(rule: Rule, order: readonly number[]): Rule {
  if (order.every((from, to) => from === to)) return rule;
  return { ...rule, then: order.map((from) => rule.then[from]) };
}

/** A day or summary rule has no issue to run a recipe on, only general ones. */
export const generalRecipesOnly = (when: WhenKind) =>
  when === 'day' || when === 'summary';

/**
 * Where a rule's general recipe can look: the matched issues (not ones
 * typed), the user's work, a sprint, a JQL search. A day rule has no issues.
 */
export const actionScopeKinds = (when: WhenKind): ScopeKind[] =>
  when === 'day'
    ? ['myWork', 'sprint', 'jql']
    : ['issues', 'myWork', 'sprint', 'jql'];

/** The scope a pick of `kind` gives; a JQL search keeps what's typed. */
export function actionScope(
  kind: ScopeKind,
  from: WorkScope | undefined,
): WorkScope {
  if (kind === 'issues') return { kind: 'issues', keys: [] };
  if (kind === 'jql') {
    return { kind: 'jql', jql: from?.kind === 'jql' ? from.jql : '' };
  }
  return scopeOf(kind, '') ?? { kind: 'myWork' };
}

/**
 * Ask the Assistant with `recipe`: a general recipe keeps the scope it had,
 * else the rule's default (a summary's: the issues it matched); one on an
 * issue has none.
 */
export function assistantActionFor(
  recipe: Pick<Recipe, 'id' | 'name' | 'scope'>,
  from: WorkScope | undefined,
  when: WhenKind,
): Action {
  return {
    do: 'assistant',
    recipeId: recipe.id,
    recipeName: recipe.name,
    ...(recipe.scope === 'general'
      ? {
          scope:
            from ??
            (when === 'day'
              ? { kind: 'myWork' as const }
              : { kind: 'issues' as const, keys: [] }),
        }
      : {}),
  };
}

// ── Proposals ──────────────────────────────────────────────────────────

/**
 * A proposed rule is the saved one: the same rule but for `enabled`, the
 * switch the list owns. A change counts as made once this holds.
 */
export const sameRule = (a: Rule, b: Rule) =>
  isEqual({ ...a, enabled: true }, { ...b, enabled: true });
