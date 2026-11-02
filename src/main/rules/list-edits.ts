// Changes to the rule list, as data: each takes the list and returns the one
// to store, or null when nothing changes. Pure; rule-mutations.ts stores them
// and makes them undoable.

import type { MutationParams } from '../../shared/data/mutations';
import type { ProjectStatuses } from '../../shared/data/rules';
import {
  FIELDS,
  isGroup,
  sameStatus,
  type Condition,
  type Rule,
  type StatusRef,
} from '../../shared/rules/model';
import { isEqual } from '../../shared/equal';

/** Every status ref in a rule, rewritten by `map` (null keeps it). */
function mapStatuses(
  rule: Rule,
  map: (status: StatusRef) => StatusRef | null,
): Rule {
  const row = (condition: Condition): Condition => {
    if (isGroup(condition)) {
      return {
        ...condition,
        conditions: condition.conditions.map((r) => row(r) as typeof r),
      };
    }
    if (
      FIELDS[condition.field].kind !== 'status' ||
      !Array.isArray(condition.value)
    ) {
      return condition;
    }
    return {
      ...condition,
      value: (condition.value as StatusRef[]).map((s) => map(s) ?? s),
    };
  };
  return {
    ...rule,
    event: { ...rule.event, conditions: rule.event.conditions.map(row) },
    if: { ...rule.if, conditions: rule.if.conditions.map(row) },
    then: rule.then.map((action) =>
      action.do === 'transition' && action.to
        ? { ...action, to: map(action.to) ?? action.to }
        : action,
    ),
  };
}

/** Statuses resolved against this site: id, else name, else unknown. */
function resolveStatuses(rule: Rule, statuses: ProjectStatuses[]): Rule {
  const known = statuses.flatMap((p) =>
    p.statuses.map((s) => ({ ...s, projectKey: p.projectKey })),
  );
  // Nothing fetched yet: keep the file's statuses as they are.
  if (known.length === 0) return rule;
  const unknown: string[] = [];
  const resolved = mapStatuses(rule, (status) => {
    const byId = status.id && known.find((k) => k.id === status.id);
    if (byId) return status;
    const byName = known.find(
      (k) => k.name.toLowerCase() === status.name.toLowerCase(),
    );
    // A name-only ref stays one: it means that name in every project.
    if (byName) return status.id ? { ...status, id: byName.id } : status;
    unknown.push(status.name);
    return null;
  });
  return unknown.length
    ? {
        ...resolved,
        enabled: false,
        problem: `Unknown status: ${[...new Set(unknown)].join(', ')}`,
      }
    : resolved;
}

export const created = (list: Rule[], rule: Rule) =>
  list.some((r) => r.id === rule.id) ? null : [rule, ...list];

/**
 * Update only: saving a rule that was deleted meanwhile must not bring it
 * back. The list's switch owns `enabled`, so the stored one stays.
 */
export function saved(rules: Rule[], rule: Rule) {
  const list = [...rules];
  const index = list.findIndex((r) => r.id === rule.id);
  if (index < 0) return null;
  list[index] = { ...rule, enabled: list[index].enabled };
  return list;
}

export function deleted(list: Rule[], ids: string[]) {
  // Built-ins can be turned off, never deleted.
  const gone = new Set(
    list.filter((r) => ids.includes(r.id) && !r.builtIn).map((r) => r.id),
  );
  return gone.size ? list.filter((r) => !gone.has(r.id)) : null;
}

export function toggled(list: Rule[], ids: string[], enabled?: boolean) {
  let changed = false;
  const next = list.map((rule) => {
    if (!ids.includes(rule.id)) return rule;
    const value = enabled ?? !rule.enabled;
    if (value === rule.enabled) return rule;
    changed = true;
    return { ...rule, enabled: value };
  });
  return changed ? next : null;
}

export function reordered(list: Rule[], ids: string[]) {
  const byId = new Map(list.map((r) => [r.id, r]));
  const ordered = ids.map((id) => byId.get(id)).filter((r): r is Rule => !!r);
  // Anything the caller didn't mention keeps its place at the end.
  const rest = list.filter((r) => !ids.includes(r.id));
  const next = [...ordered, ...rest];
  return next.some((r, i) => r.id !== list[i]?.id) ? next : null;
}

export function duplicated(rules: Rule[], id: string, newId: string) {
  const list = [...rules];
  const index = list.findIndex((r) => r.id === id);
  if (index < 0) return null;
  const { builtIn: _builtIn, ...rest } = list[index];
  const copy: Rule = { ...rest, id: newId, name: `${rest.name} (copy)` };
  list.splice(index + 1, 0, copy);
  return list;
}

export function imported(
  rules: Rule[],
  { rules: incoming, ids }: MutationParams<'rulesImport'>,
  statuses: ProjectStatuses[],
) {
  const chosen = incoming.filter((r) => !ids || ids.includes(r.id));
  if (chosen.length === 0) return null;
  const list = [...rules];
  for (const raw of chosen) {
    const rule = resolveStatuses(raw, statuses);
    const index = list.findIndex((r) => r.id === rule.id);
    if (index >= 0) list[index] = { ...rule, builtIn: list[index].builtIn };
    else list.push(rule);
  }
  return list;
}

export function replacedStatus(
  rules: Rule[],
  { from, to, except }: MutationParams<'ruleReplaceStatus'>,
) {
  let changed = false;
  const next = rules.map((rule) => {
    if (rule.id === except) return rule;
    const updated = mapStatuses(rule, (status) =>
      sameStatus(status, from) ? to : null,
    );
    if (!isEqual(updated, rule)) changed = true;
    return updated;
  });
  return changed ? next : null;
}
