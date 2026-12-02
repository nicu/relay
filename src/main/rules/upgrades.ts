// Built-in rules over time: what's missing goes back, and stored ones come
// up to later defaults (docs/rules.md › Built-in rules). Pure over the list.

import {
  ASSIGNED_OR_REPORTED,
  builtInRule,
  BUILT_IN_RULES,
  MY_ISSUES,
  SHIPPED_BEFORE,
} from '../../shared/rules/builtins';
import type { Rule } from '../../shared/rules/model';
import { isEqual } from '../../shared/equal';

/**
 * Built-ins can't be deleted: the list with any missing put back, each after
 * the built-in it follows in the shipped list (a new one lands among its
 * kin), else at the end; and one the app no longer ships (Bounce-back) taken
 * out. Null when nothing changes.
 */
export function withBuiltIns(rules: Rule[]): Rule[] | null {
  const shipped = new Set(BUILT_IN_RULES.map((rule) => rule.builtIn));
  const list = rules.filter(
    (rule) => !rule.builtIn || shipped.has(rule.builtIn),
  );
  const retired = list.length !== rules.length;
  const have = new Set(list.map((rule) => rule.builtIn).filter(Boolean));
  if (BUILT_IN_RULES.every((rule) => have.has(rule.builtIn)))
    return retired ? list : null;
  for (const [index, rule] of BUILT_IN_RULES.entries()) {
    if (have.has(rule.builtIn)) continue;
    const before = BUILT_IN_RULES.slice(0, index)
      .reverse()
      .map((r) => list.findIndex((saved) => saved.builtIn === r.builtIn))
      .find((at) => at >= 0);
    list.splice(before === undefined ? list.length : before + 1, 0, rule);
    have.add(rule.builtIn);
  }
  return list;
}

/**
 * "Include issues I'm watching" became My role: status changes, comments and
 * linked moves count on assigned or reported issues.
 */
function upgradeRoles(list: Rule[]) {
  let changed = false;
  for (const [i, rule] of list.entries()) {
    // As shipped then: Linked issue moved's own event, before Blocker moved.
    const shipped =
      SHIPPED_BEFORE.find((r) => r.builtIn === rule.builtIn) ??
      builtInRule(rule.builtIn ?? '');
    if (
      shipped &&
      ['status', 'comment', 'link'].includes(shipped.builtIn ?? '') &&
      isEqual(rule.event, shipped.event) &&
      rule.if.conditions.length === 0
    ) {
      list[i] = { ...rule, if: ASSIGNED_OR_REPORTED };
      changed = true;
    }
  }
  return changed;
}

/**
 * Blocker moved (was Linked issue moved), no update for 3 working days and a
 * workday under its hours (were 3 days and 6h): a built-in whose conditions
 * are still as shipped takes the new ones, and its name and reason when those
 * are too. Edited conditions are left alone.
 */
function upgradeWorkdays(list: Rule[]) {
  let changed = false;
  for (const [i, rule] of list.entries()) {
    const old = SHIPPED_BEFORE.find((r) => r.builtIn === rule.builtIn);
    const shipped = builtInRule(rule.builtIn ?? '');
    if (!old || !shipped) continue;
    if (!isEqual(rule.event, old.event) || !isEqual(rule.if, old.if)) continue;
    const oldReason = old.then.find((a) => a.do === 'needs_me');
    const newReason = shipped.then.find((a) => a.do === 'needs_me');
    list[i] = {
      ...rule,
      name: rule.name === old.name ? shipped.name : rule.name,
      event: shipped.event,
      if: shipped.if,
      then: rule.then.map((action) =>
        action.do === 'needs_me' &&
        oldReason?.do === 'needs_me' &&
        newReason?.do === 'needs_me' &&
        action.reason === oldReason.reason
          ? { ...action, reason: newReason.reason }
          : action,
      ),
    };
    changed = true;
  }
  return changed;
}

/**
 * Assignee or reporter became assignee, reporter or contributor: a built-in
 * whose If is still exactly that takes the new scope, so an issue passed on
 * to test still reaches Inbox.
 */
function upgradeContributor(list: Rule[]) {
  let changed = false;
  for (const [i, rule] of list.entries()) {
    const shipped = builtInRule(rule.builtIn ?? '');
    if (!shipped || !isEqual(shipped.if, MY_ISSUES)) continue;
    if (!isEqual(rule.if, ASSIGNED_OR_REPORTED)) continue;
    list[i] = { ...rule, if: MY_ISSUES };
    changed = true;
  }
  return changed;
}

/** The upgrades of the list's rules, in order, each once. */
const LIST_UPGRADES: [string, (list: Rule[]) => boolean][] = [
  ['roles', upgradeRoles],
  ['workdays', upgradeWorkdays],
  ['contributor', upgradeContributor],
];

/**
 * Brings the list up to later defaults: each upgrade not in `applied` runs
 * and joins it. Only a rule whose conditions are still as shipped changes;
 * edited conditions are the user's. A rename, its actions or turning it off
 * don't count as edits here. Null when no rule changed.
 */
export function upgradedList(
  rules: Rule[],
  applied: Set<string>,
): Rule[] | null {
  const list = [...rules];
  let changed = false;
  for (const [name, upgrade] of LIST_UPGRADES) {
    if (applied.has(name)) continue;
    if (upgrade(list)) changed = true;
    applied.add(name);
  }
  return changed ? list : null;
}
