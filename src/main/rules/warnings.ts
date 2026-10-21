// A rule's heads-up (docs/rules.md › Heads-up): what's worth knowing about
// a draft among the saved rules, from its conditions, its examples and the
// last 30 days. Pure: `rules.check` gathers the inputs.

import {
  addedActions,
  conditionsWithin,
  ruleLevel,
  sameActions,
  sameConditions,
} from '../../shared/rules/agent';
import {
  NOISY_CHANGES,
  type RuleExample,
  type RuleWarning,
} from '../../shared/rules/check';
import {
  conditionRows,
  FIELDS,
  isGroup,
  needsValue,
  ruleBlocks,
  ruleIssueKeys,
  sameStatus,
  type ConditionRow,
  type Rule,
  type StatusRef,
  type UserRef,
} from '../../shared/rules/model';
import { ACTION_LABELS } from '../../shared/rules/text';
import { rowLabel } from './evaluate';
import type { RuleExamination } from './service';

const ref = (rule: Rule) => ({ id: rule.id, name: rule.name });

/** Stops the rules below it (Stop other rules, change rules only). */
export const stops = (rule: Rule) =>
  rule.when.kind === 'change' && rule.options.stopOnMatch;

/** A row still being filled in: it never matches, and says nothing yet. */
const unfinished = (row: ConditionRow) =>
  needsValue(row.op) &&
  (row.value === null || (Array.isArray(row.value) && row.value.length === 0));

/** Two values of one field are the same value. */
function sameValue(row: ConditionRow, a: unknown, b: unknown) {
  switch (FIELDS[row.field].kind) {
    case 'status':
      return sameStatus(a as StatusRef, b as StatusRef);
    case 'user':
      return (a as UserRef).id === (b as UserRef).id;
    default:
      return typeof a === 'string' && typeof b === 'string'
        ? a.trim().toLowerCase() === b.trim().toLowerCase()
        : a === b;
  }
}

const valuesOf = (row: ConditionRow): unknown[] =>
  Array.isArray(row.value) ? row.value : [row.value];

/** Every value `a` names is among `b`'s. */
const within = (row: ConditionRow, a: unknown[], b: unknown[]) =>
  a.every((x) => b.some((y) => sameValue(row, x, y)));

const both = (a: ConditionRow, b: ConditionRow) =>
  `“${rowLabel(a)}” and “${rowLabel(b)}” can’t both hold`;

/** Why two rows that must both hold can't, if they can't. */
function clash(a: ConditionRow, b: ConditionRow): string | undefined {
  if (a.field === 'statusFrom' && b.field === 'statusTo') {
    const [from] = valuesOf(a) as StatusRef[];
    const [to] = valuesOf(b) as StatusRef[];
    if (
      a.op === 'is' &&
      b.op === 'is' &&
      valuesOf(a).length === 1 &&
      valuesOf(b).length === 1 &&
      sameStatus(from, to)
    ) {
      return `a status change can’t move from ${from.name} to ${to.name}`;
    }
    return undefined;
  }
  if (b.field === 'statusFrom' && a.field === 'statusTo') return clash(b, a);
  if (a.field !== b.field) return undefined;
  // Any change matches whatever else the row says.
  if (a.field === 'change' && [a, b].some((r) => valuesOf(r).includes('any')))
    return undefined;
  const ops = [a.op, b.op].sort().join();
  const negate = (x: ConditionRow, y: ConditionRow) =>
    x.op === 'is' && y.op === 'isNot' && within(x, valuesOf(x), valuesOf(y));
  if (ops === 'is,isNot' && (negate(a, b) || negate(b, a))) return both(a, b);
  if (
    a.op === 'is' &&
    b.op === 'is' &&
    !valuesOf(a).some((x) => valuesOf(b).some((y) => sameValue(a, x, y)))
  ) {
    return both(a, b);
  }
  if (ops === 'isEmpty,isNotEmpty') return both(a, b);
  if (ops === 'is,isEmpty' || ops === 'has,isEmpty') return both(a, b);
  if (ops === 'lessThan,moreThan') {
    const more = (a.op === 'moreThan' ? a : b).value;
    const less = (a.op === 'lessThan' ? a : b).value;
    // A working day's length is only known when the rule runs.
    if (typeof more === 'number' && typeof less === 'number' && more >= less)
      return both(a, b);
  }
  return undefined;
}

/** Why no change can satisfy the rule's conditions, from the rows alone. */
function contradiction(rule: Rule): string | undefined {
  for (const block of ruleBlocks(rule)) {
    const { match, conditions } = rule[block];
    if (match === 'any' && conditions.length > 1) continue;
    const rows = conditions.filter(
      (c): c is ConditionRow => !isGroup(c) && !unfinished(c),
    );
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const why = clash(rows[i], rows[j]);
        if (why) return why;
      }
    }
  }
  return undefined;
}

/** Why the rule can never match, if it can't. */
function neverMatches(
  draft: Rule,
  examples: RuleExample[],
): string | undefined {
  const rows = conditionRows(draft);
  if (rows.length === 0 || rows.some(unfinished)) return undefined;
  const why = contradiction(draft);
  if (why) return why;
  // The match example couldn't be built: its conditions fight each other.
  const match = examples.find((e) => e.kind === 'match');
  if (match && !match.matched) {
    return match.decidedBy
      ? `“${match.decidedBy}” can’t hold with the rest`
      : 'its conditions can’t all hold at once';
  }
  return undefined;
}

/**
 * The heads-up for `draft` among `saved` (the draft's own saved version
 * left out), in the order they read: what's wrong first, then what's worth
 * knowing. Empty when there's nothing to say.
 */
export function ruleWarnings(input: {
  draft: Rule;
  /** Every saved rule but the one the draft edits. */
  others: Rule[];
  /** Null when not connected: only what the conditions alone say. */
  examination: RuleExamination | null;
}): RuleWarning[] {
  const { draft, others, examination } = input;
  const examples = examination?.examples ?? [];
  const running = others.filter((r) => r.enabled && !r.problem);
  const warnings: RuleWarning[] = [];

  const keys = ruleIssueKeys(draft).map((k) => k.toUpperCase());
  const unknownIssues = examination
    ? keys.filter((k) => !examination.known.has(k))
    : [];
  const issueWarnings: RuleWarning[] = unknownIssues.length
    ? [{ kind: 'unknownIssues', issues: unknownIssues }]
    : [];

  const never = neverMatches(draft, examples);
  if (never) return [{ kind: 'neverMatches', reason: never }, ...issueWarnings];

  const matchedBy = (example: RuleExample, id: string) =>
    example.outcomes.some((o) => o.ruleId === id && o.matched);
  const draftMatches = examples.filter((e) => e.matched);
  const taken = new Set<string>();

  // Duplicates: the same actions, matching the same changes. The draft's
  // examples show where the saved rule differs on the draft's conditions;
  // its own conditions must all be the draft's, or its examples (each one
  // flipping one of them) would differ.
  for (const other of running) {
    if (!sameActions(draft, other)) continue;
    const same =
      sameConditions(draft, other) ||
      (examples.length > 0 &&
        conditionsWithin(other, draft) &&
        examples.every((e) => matchedBy(e, other.id) === e.matched));
    if (same) {
      warnings.push({ kind: 'duplicate', rule: ref(other) });
      taken.add(other.id);
    }
  }

  // Extends: a rule for specific issues, the same but for its keys.
  const agentKeys = ruleIssueKeys(draft);
  if (agentKeys.length > 0) {
    for (const other of others) {
      if (taken.has(other.id)) continue;
      const theirs = ruleIssueKeys(other);
      if (theirs.length === 0) continue;
      if (!sameConditions(draft, other, true) || !sameActions(draft, other))
        continue;
      const missing = agentKeys.filter((k) => !theirs.includes(k));
      warnings.push(
        missing.length > 0
          ? { kind: 'extends', rule: ref(other), issues: missing, theirs }
          : { kind: 'duplicate', rule: ref(other) },
      );
      taken.add(other.id);
    }
  }

  // Covered: a saved rule already gives every change the draft matches
  // the draft's level; the draft would only add its other actions.
  const level = ruleLevel(draft);
  if (level && draftMatches.length > 0) {
    for (const other of running) {
      if (taken.has(other.id)) continue;
      if (ruleLevel(other) !== level) continue;
      if (!draftMatches.every((e) => matchedBy(e, other.id))) continue;
      warnings.push({
        kind: 'covered',
        rule: ref(other),
        adds: addedActions(draft, other).map((kind) => ACTION_LABELS[kind]),
      });
      taken.add(other.id);
    }
  }

  // Blocked: a rule above the draft that hides or clears with Stop matched
  // a change the draft would match, so the draft never sees it.
  const byId = new Map(others.map((r) => [r.id, r]));
  for (const example of examples) {
    if (example.kind !== 'match') continue;
    for (const outcome of example.outcomes) {
      if (outcome.ruleId === draft.id) break;
      const other = byId.get(outcome.ruleId);
      if (!other || !outcome.matched || !stops(other)) continue;
      const otherLevel = ruleLevel(other);
      if (otherLevel !== 'hidden' && otherLevel !== 'clears') continue;
      if (taken.has(other.id)) continue;
      warnings.push({ kind: 'blocked', rule: ref(other) });
      taken.add(other.id);
    }
  }

  // Hiding or clearing: Inbox wins over it, unless it stops the rules
  // below first.
  if (examination && (level === 'hidden' || level === 'clears')) {
    for (const other of examination.inboxAlso) {
      if (taken.has(other.id)) continue;
      const rule = { id: other.id, name: other.name };
      warnings.push(
        stops(draft) && !other.above
          ? { kind: 'shadows', rule }
          : { kind: 'noEffect', rule, above: other.above },
      );
      taken.add(other.id);
    }
  }

  warnings.push(...issueWarnings);
  if (examination && examination.sentToInbox > NOISY_CHANGES) {
    warnings.push({ kind: 'noisy', count: examination.sentToInbox });
  }
  return warnings;
}
