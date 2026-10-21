// Rules from words (docs/rules.md › From the Assistant and MCP): the pure
// parts of the rule tools, shared by main's commands and the Assistant.
// A spoken status matched against the stored ones, a rule built from an
// agent's description through the factory, and the comparisons `rules.check`
// makes. Nothing here reads storage or runs a rule.

import type { ProjectStatuses } from '../data/rules';
import type { StatusMatch, RuleSpec, RuleDraftResult } from './check';
import { blankRule, defaultAction } from './factory';
import {
  DEFAULT_OPTIONS,
  ME,
  isGroup,
  type Action,
  type ChangeKind,
  type Condition,
  type ConditionRow,
  type Conditions,
  type Rule,
  type StatusRef,
} from './model';
import { ruleSentence, userName } from './text';

// ── Statuses ──────────────────────────────────────────────────────────────

/** A status name as compared: lower case, letters and digits only. */
export const statusKey = (name: string) =>
  name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const words = (name: string) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function editDistance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** How close a spoken name is to a status name: 1 the same, 0 unrelated. */
export function statusScore(query: string, name: string) {
  const q = statusKey(query);
  const n = statusKey(name);
  if (!q || !n) return 0;
  if (q === n) return 1;
  const [short, long] = q.length <= n.length ? [q, n] : [n, q];
  const contains = long.includes(short)
    ? 0.6 + 0.3 * (short.length / long.length)
    : 0;
  const qWords = new Set(words(query));
  const nWords = new Set(words(name));
  const shared = [...qWords].filter((w) => nWords.has(w)).length;
  const overlap = (0.7 * shared) / new Set([...qWords, ...nWords]).size || 0;
  const similar = 0.8 * (1 - editDistance(q, n) / Math.max(q.length, n.length));
  return Math.round(Math.max(contains, overlap, similar) * 100) / 100;
}

/** Below this a status isn't offered as a candidate. */
const MIN_SCORE = 0.4;
/** At most this many matches. */
const MAX_MATCHES = 8;

/**
 * The stored statuses a spoken name may mean, best first. One name across
 * several statuses (team-managed projects) is one match saved by name, as
 * the status picker saves it; one status keeps its id. `project` keeps to
 * that project's statuses.
 */
export function findStatuses(
  projects: readonly ProjectStatuses[],
  query: string,
  project?: string,
): StatusMatch[] {
  const only = project?.trim().toUpperCase();
  const byName = new Map<
    string,
    {
      name: string;
      ids: Set<string>;
      projects: string[];
      category: StatusMatch['category'];
    }
  >();
  for (const entry of projects) {
    if (only && entry.projectKey.toUpperCase() !== only) continue;
    for (const status of entry.statuses) {
      const key = status.name.toLowerCase();
      const found = byName.get(key) ?? {
        name: status.name,
        ids: new Set<string>(),
        projects: [],
        category: status.category,
      };
      found.ids.add(status.id);
      if (!found.projects.includes(entry.projectKey))
        found.projects.push(entry.projectKey);
      byName.set(key, found);
    }
  }
  return [...byName.values()]
    .map((found) => ({
      status: {
        id: found.ids.size === 1 ? [...found.ids][0] : '',
        name: found.name,
        ...(found.projects.length === 1
          ? { projectKey: found.projects[0] }
          : {}),
      },
      projects: found.projects,
      category: found.category,
      score: statusScore(query, found.name),
    }))
    .filter((match) => match.score >= MIN_SCORE)
    .sort(
      (a, b) => b.score - a.score || a.status.name.localeCompare(b.status.name),
    )
    .slice(0, MAX_MATCHES);
}

/** The one status a name means: a single exact match, else none. */
export function resolvedStatus(matches: StatusMatch[]): StatusRef | null {
  const exact = matches.filter((m) => m.score === 1);
  return exact.length === 1 ? exact[0].status : null;
}

// ── A rule from a description ─────────────────────────────────────────────

/** Statuses found for a spoken name (`rules.findStatus`). */
export type StatusFinder = (query: string, project?: string) => StatusMatch[];

const sentenceCase = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const names = (refs: StatusRef[]) => refs.map((s) => s.name).join(' or ');

/** "moves to Ready to test", "comments", "Story points changes". */
function changePhrase(
  change: ChangeKind,
  from: StatusRef[],
  to: StatusRef[],
  field?: string,
) {
  switch (change) {
    case 'status':
      if (from.length && to.length)
        return `moves from ${names(from)} to ${names(to)}`;
      if (to.length) return `moves to ${names(to)}`;
      if (from.length) return `moves from ${names(from)}`;
      return 'status changes';
    case 'comment':
      return 'comments';
    case 'mention':
      return 'mentions';
    case 'assigned':
      return 'assigned to me';
    case 'created':
      return 'created for me';
    case 'link':
      return 'linked issue moves';
    case 'field':
      return `${field || 'field'} changes`;
    case 'any':
      return 'any change';
  }
}

/** Inbox's "Here because", when the description gives none. */
function defaultReason(change: ChangeKind, to: StatusRef[], field?: string) {
  switch (change) {
    case 'status':
      return to.length ? `Moved to ${names(to)}` : 'Status changed';
    case 'comment':
      return 'New comment';
    case 'mention':
      return 'Mentioned you';
    case 'assigned':
      return 'Assigned to you';
    case 'created':
      return 'Created for you';
    case 'link':
      return 'Linked issue moved';
    case 'field':
      return `${field || 'A field'} changed`;
    case 'any':
      return 'Changed';
  }
}

/** A Notify action's title for the change. */
function notifyTitle(change: ChangeKind, to: StatusRef[], field?: string) {
  switch (change) {
    case 'status':
      return to.length ? '{key} moved to {status.to}' : '{key} changed status';
    case 'comment':
      return '{actor} commented on {key}';
    case 'mention':
      return '{actor} mentioned you on {key}';
    case 'assigned':
      return '{key} assigned to you';
    case 'created':
      return '{key} created for you';
    case 'link':
      return '{key}: a linked issue moved';
    case 'field':
      return `{key}: ${field || 'a field'} changed`;
    case 'any':
      return '{key} changed';
  }
}

/** The rule as one line of text. */
export const sentenceText = (rule: Rule) =>
  ruleSentence(rule)
    .map((token) => token.text)
    .join(' ');

/**
 * An On change issue rule from an agent's description, through the factory.
 * Status names resolve with `find` (an exact, single match; per project when
 * the spec names one); any that don't come back `unresolved` with their
 * candidates, and no rule. Throws a sentence for a spec that can't be a rule.
 */
export function ruleFromSpec(
  spec: RuleSpec,
  find: StatusFinder,
): RuleDraftResult {
  const issues = [
    ...new Set((spec.issues ?? []).map((k) => k.trim().toUpperCase())),
  ].filter(Boolean);
  const projects = [
    ...new Set((spec.projects ?? []).map((p) => p.trim().toUpperCase())),
  ].filter(Boolean);
  // Statuses of the one project the rule is about, else of every project.
  const projectOfIssues = [
    ...new Set(issues.map((k) => k.slice(0, k.lastIndexOf('-')))),
  ];
  const scope =
    projects.length === 1
      ? projects[0]
      : projects.length === 0 && projectOfIssues.length === 1
        ? projectOfIssues[0]
        : undefined;

  const unresolved: RuleDraftResult['unresolved'] = [];
  const resolve = (values: (string | StatusRef)[] | undefined) => {
    const refs: StatusRef[] = [];
    for (const value of values ?? []) {
      if (typeof value !== 'string') {
        refs.push(value);
        continue;
      }
      let matches = find(value, scope);
      // Not in that project's statuses (yet): any project's.
      if (scope && !resolvedStatus(matches)) {
        const anywhere = find(value);
        if (resolvedStatus(anywhere)) matches = anywhere;
      }
      const status = resolvedStatus(matches);
      if (status) refs.push(status);
      else unresolved.push({ value, candidates: matches });
    }
    return refs;
  };
  const from = resolve(spec.statusFrom);
  const to = resolve(spec.statusTo);
  if (unresolved.length) return { unresolved };

  if (
    spec.ends &&
    'after' in spec.ends &&
    spec.ends.after === 'done' &&
    issues.length === 0
  ) {
    throw new Error(
      'Ends once the issue is done needs specific issues: give `issues`, or another end.',
    );
  }

  const field = spec.field?.trim() || undefined;
  const event: ConditionRow[] = [
    { field: 'change', op: 'is', value: [spec.change] },
  ];
  if (from.length) event.push({ field: 'statusFrom', op: 'is', value: from });
  if (to.length) event.push({ field: 'statusTo', op: 'is', value: to });
  if (field) event.push({ field: 'field', op: 'is', value: [field] });
  const by = spec.by ?? 'others';
  if (by === 'others')
    event.push({ field: 'changedBy', op: 'isNot', value: [ME] });
  else if (by === 'me')
    event.push({ field: 'changedBy', op: 'is', value: [ME] });
  else if (by !== 'anyone')
    event.push({ field: 'changedBy', op: 'is', value: [by] });

  const where: ConditionRow[] = [];
  if (issues.length) where.push({ field: 'issue', op: 'is', value: issues });
  if (projects.length)
    where.push({ field: 'project', op: 'is', value: projects });
  if (spec.role?.length)
    where.push({ field: 'role', op: 'is', value: [...new Set(spec.role)] });

  const then: Action[] = [];
  const { level } = spec.then;
  if (level === 'needs_me') {
    then.push({
      do: 'needs_me',
      reason: spec.then.reason?.trim() || defaultReason(spec.change, to, field),
    });
  } else {
    then.push(defaultAction(level));
  }
  if (spec.then.notify) {
    then.push({
      do: 'notify',
      title: notifyTitle(spec.change, to, field),
      body: '{title}',
    });
  }

  const phrase = changePhrase(spec.change, from, to, field);
  const who =
    typeof by === 'object'
      ? ` by ${userName(by)}`
      : by === 'me'
        ? ' by me'
        : '';
  const keys = issues.join(', ');
  const what = issues.length
    ? spec.change === 'status' && (from.length || to.length)
      ? `${keys} ${phrase}${who}`
      : `${sentenceCase(phrase)}${who} on ${keys}`
    : `${sentenceCase(spec.change === 'status' && (from.length || to.length) ? `status ${phrase}` : phrase)}${who}`;
  const name =
    spec.name?.trim() ||
    (level === 'hide'
      ? `Hide ${what.charAt(0).toLowerCase()}${what.slice(1)}`
      : level === 'clear'
        ? `Clear on ${what.charAt(0).toLowerCase()}${what.slice(1)}`
        : what);

  const rule: Rule = {
    ...blankRule(),
    name,
    event: { match: 'all', conditions: event },
    if: { match: 'all', conditions: where },
    then,
    // Inbox wins over Hide: without Stop the rules below would still show it
    // (as Rule from an event's draft).
    options: { ...DEFAULT_OPTIONS, stopOnMatch: level === 'hide' },
    ...(spec.ends ? { ends: spec.ends } : {}),
  };
  return { rule, sentence: sentenceText(rule), unresolved: [] };
}

// ── Comparing rules ───────────────────────────────────────────────────────

/** A value compared regardless of order and case; statuses by id, else name. */
function valueKey(row: ConditionRow): string {
  const { value } = row;
  if (!Array.isArray(value)) return JSON.stringify(value);
  return JSON.stringify(
    value
      .map((v) => {
        if (typeof v === 'string') return v.toLowerCase();
        // A status or a person: by id, else by name.
        const ref = v as { id: string; name?: string };
        return ref.id ? `#${ref.id}` : (ref.name ?? '').toLowerCase();
      })
      .sort(),
  );
}

const rowKey = (row: ConditionRow) => `${row.field}|${row.op}|${valueKey(row)}`;

const conditionKey = (condition: Condition): string =>
  isGroup(condition)
    ? `(${condition.match}:${condition.conditions.map(rowKey).sort().join(',')})`
    : rowKey(condition);

function blockKey(block: Conditions, skipIssue: boolean) {
  const keys = block.conditions
    .filter((c) => !(skipIssue && !isGroup(c) && c.field === 'issue'))
    .map(conditionKey)
    .sort();
  // One condition reads the same under All and Any.
  return `${keys.length > 1 ? block.match : 'all'}[${keys.join(';')}]`;
}

/** The keys a rule's _Issue is_ names (its On issues where row), upper case. */
export function ruleIssueKeys(rule: Rule): string[] {
  const row = rule.if.conditions.find(
    (c): c is ConditionRow =>
      !isGroup(c) && c.field === 'issue' && c.op === 'is',
  );
  return Array.isArray(row?.value)
    ? (row.value as string[]).map((k) => k.toUpperCase())
    : [];
}

/** Same triggers, subject and conditions; `ignoreIssues` leaves out Issue is. */
export function sameConditions(a: Rule, b: Rule, ignoreIssues = false) {
  const triggers = (r: Rule) =>
    r.on
      .map((t) => JSON.stringify(t))
      .sort()
      .join();
  return (
    a.subject === b.subject &&
    triggers(a) === triggers(b) &&
    blockKey(a.event, false) === blockKey(b.event, false) &&
    blockKey(a.if, ignoreIssues) === blockKey(b.if, ignoreIssues)
  );
}

/** Every condition row of `inner` is one of `outer`'s (top-level, any order). */
export function conditionsWithin(inner: Rule, outer: Rule) {
  const keys = (r: Rule) =>
    new Set([...r.event.conditions, ...r.if.conditions].map(conditionKey));
  const have = keys(outer);
  return [...keys(inner)].every((key) => have.has(key));
}

/** An action as compared: its kind, plus a Jira action's target. */
function actionKey(action: Action) {
  switch (action.do) {
    case 'needs_me':
    case 'notify':
      // The reason and the wording don't change what the rule does.
      return action.do;
    default: {
      const { askFirst: _askFirst, ...rest } = action as Action & {
        askFirst?: boolean;
      };
      return JSON.stringify(rest);
    }
  }
}

/** The same actions, ignoring order, reasons and notification wording. */
export function sameActions(a: Rule, b: Rule) {
  const keys = (r: Rule) => r.then.map(actionKey).sort().join('|');
  return keys(a) === keys(b) && a.options.stopOnMatch === b.options.stopOnMatch;
}

/** The level a rule's actions set, as an event's level. */
export function ruleLevel(rule: Rule) {
  for (const action of rule.then) {
    if (action.do === 'needs_me') return 'needs_me' as const;
    if (action.do === 'clear') return 'clears' as const;
    if (action.do === 'hide') return 'hidden' as const;
  }
  return undefined;
}

/** The kinds of action `rule` has that `other` lacks (besides the level). */
export function addedActions(rule: Rule, other: Rule): Action['do'][] {
  const level = new Set<Action['do']>(['needs_me', 'hide', 'clear']);
  const theirs = new Set(other.then.map((a) => a.do));
  return [
    ...new Set(
      rule.then.map((a) => a.do).filter((k) => !level.has(k) && !theirs.has(k)),
    ),
  ];
}
