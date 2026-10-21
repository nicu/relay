// What a rule does before anything has matched it (docs/rules.md ›
// Heads-up, Test a change): examples built from its own conditions (what
// the heads-up reads), one change tested against every rule, and each one's
// verdict across the whole list. Pure:
// synthetic facts fed to the engine as a dry run; the service gathers the
// stored issues, events, workdays and statuses.

import {
  addDays,
  dayStart,
  isoDate,
  isWorkingDay,
  type WorkCalendar,
} from '../../shared/calendar';
import type { IssueStatus, StatusCategory } from '../../shared/data/models';
import type { ProjectStatuses } from '../../shared/data/rules';
import { checkText, eventActor, eventText } from '../../shared/inbox-text';
import type {
  RuleExample,
  TestChange,
  Verdict,
} from '../../shared/rules/check';
import {
  CATEGORY_LABELS,
  DEFAULT_OPTIONS,
  FIELDS,
  isDayRule,
  isEventRule,
  isGroup,
  ruleBlocks,
  type ChangeKind,
  type Condition,
  type ConditionRow,
  type Rule,
  type StatusRef,
  type UserRef,
  WORKDAY,
} from '../../shared/rules/model';
import type { RuleOutcome } from '../../shared/rules/run';
import type { NotifyFor } from '../../shared/settings';
import type { StoredEvent } from '../db/inbox';
import { runRules } from './engine';
import { evaluate, rowLabel, type Subject } from './evaluate';
import type { DayFacts, IssueFacts, WorkContext } from './facts';

/** At most this many examples (docs/rules.md › Heads-up). */
const MAX_EXAMPLES = 6;

/** The made-up issue, when no stored one fits. */
const EXAMPLE_KEY = 'ABC-1';
const EXAMPLE_TITLE = 'Example issue';
/** A person from nobody's activity. */
const SOMEONE: { id: string; name: string } = {
  id: 'someone-else',
  name: 'Someone else',
};
/** Statuses when none are stored. */
const FALLBACK_STATUSES: IssueStatus[] = [
  { id: '', name: 'To Do', category: 'new' },
  { id: '', name: 'In Progress', category: 'indeterminate' },
  { id: '', name: 'In Review', category: 'indeterminate' },
  { id: '', name: 'Done', category: 'done' },
];
const KINDS: Exclude<ChangeKind, 'any'>[] = [
  'status',
  'comment',
  'mention',
  'assigned',
  'created',
  'unassigned',
  'link',
  'field',
];
/** The link a made-up linked move reads, and a near miss's other one. */
const BLOCKED_BY = 'is blocked by';
const OTHER_LINKS = ['relates to', 'blocks', 'is duplicated by'];
/** Values a near miss may take when the rule names others. */
const OTHER_VALUES: Partial<Record<ConditionRow['field'], string[]>> = {
  field: ['Priority', 'Labels', 'Sprint', 'Fix versions'],
  priority: ['Medium', 'High', 'Low', 'Highest', 'Lowest'],
  issueType: ['Story', 'Task', 'Bug', 'Sub-task', 'Epic'],
  label: ['example'],
  fixVersion: ['1.0'],
  component: ['Core'],
  epic: ['Example epic'],
};
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/i;

/** What every verdict needs: the list as it would run, and who's asking. */
export interface VerdictContext {
  /** Every rule in list order, the draft in its place. */
  rules: Rule[];
  /** The rule being edited or previewed, when there is one. */
  draftId?: string;
  me: string;
  now: number;
  work: WorkContext;
  notifyFor: NotifyFor;
}

/** What the examples are built from: local data only. */
export interface ExampleContext extends VerdictContext {
  /** The draft as it runs (in `rules`). */
  draft: Rule;
  /** Stored issues, any order. */
  issues: IssueFacts[];
  /** Stored events: people from an issue's activity. */
  events: StoredEvent[];
  /** Stored workdays, newest first. */
  days: DayFacts[];
  statuses: ProjectStatuses[];
}

// ── Verdicts ──────────────────────────────────────────────────────────────

/** A rule that runs over this kind of subject, as the engine would. */
function runsOn(rule: Rule, subject: Subject) {
  if (!rule.enabled || rule.problem) return false;
  if (subject.kind === 'event') return isEventRule(rule);
  if (subject.kind === 'day') return isDayRule(rule);
  return rule.when.kind === 'state' || rule.when.kind === 'summary';
}

/** Stops the rules below it: Stop other rules, on change rules. */
const stops = (rule: Rule) => isEventRule(rule) && rule.options.stopOnMatch;

/** One condition, labelled as the editor's row reads. */
export function conditionLabel(condition: Condition) {
  if (!isGroup(condition)) return rowLabel(condition);
  const joiner = condition.match === 'all' ? ' and ' : ' or ';
  return `${condition.match === 'all' ? 'All' : 'Any'} of (${condition.conditions.map(rowLabel).join(joiner)})`;
}

/** A one-condition rule over a state or a day: tests a condition alone. */
function probe(kind: 'state' | 'day', condition: Condition): Rule {
  return {
    id: '',
    name: '',
    enabled: true,
    when: { kind },
    event: { match: 'all', conditions: [] },
    if: { match: 'all', conditions: [condition] },
    then: [],
    options: DEFAULT_OPTIONS,
  };
}

type Ctx = Pick<VerdictContext, 'me' | 'now' | 'work'>;

function holds(condition: Condition, subject: Subject, ctx: Ctx) {
  const kind = subject.kind === 'day' ? 'day' : 'state';
  return evaluate(probe(kind, condition), subject, ctx);
}

/** The draft's first condition that fails, in block order. */
function firstFailing(draft: Rule, subject: Subject, ctx: VerdictContext) {
  for (const block of ruleBlocks(draft)) {
    for (const condition of draft[block].conditions) {
      if (!holds(condition, subject, ctx).matched) {
        return conditionLabel(condition);
      }
    }
  }
  return undefined;
}

/** A state as the conditions read it: "Status category: In progress · Assignee: me". */
function stateText(issue: IssueFacts, rows: ConditionRow[], ctx: Ctx) {
  const subject: Subject = { kind: 'issue', issue };
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (seen.has(row.field)) continue;
    const text =
      row.field === 'statusCategory'
        ? CATEGORY_LABELS[issue.status.category]
        : (holds(row, subject, ctx).trace[0]?.seen ?? '—');
    seen.set(row.field, `${FIELDS[row.field].label}: ${text}`);
  }
  return seen.size > 0 ? [...seen.values()].join(' · ') : issue.status.name;
}

function dayText(day: DayFacts) {
  const logged = checkText({
    rule: 'underLogged',
    day: day.day,
    seconds: day.loggedSeconds,
  });
  return day.workingDay ? logged : `${logged} · not a working day`;
}

/** How Inbox words a change: "Misi Reman changed status: A → B". */
export const changeText = (event: StoredEvent, issue: IssueFacts) =>
  `${eventActor(event)} ${eventText(event, issue.issueType)}`;

const rowsOf = (rule: Rule) =>
  rule.if.conditions.flatMap((c) => (isGroup(c) ? c.conditions : [c]));

/**
 * Every rule's verdict on one subject, as a dry run with the draft in its
 * place: the level, the rule that set it, Notify, what other rules did.
 */
export function verdictOf(subject: Subject, ctx: VerdictContext): Verdict {
  const { draftId, me, now } = ctx;
  // On one issue, a summary rule does what a state rule does: it matches
  // the issue or not, and its actions say what that issue adds.
  const rules = ctx.rules.map(
    (r): Rule =>
      r.when.kind === 'summary' ? { ...r, when: { kind: 'state' } } : r,
  );
  const byId = new Map(rules.map((r) => [r.id, r]));
  const { result, effects } = runRules({
    trigger: subject.kind === 'event' ? 'change' : 'sync',
    source: 'editor',
    dryRun: true,
    keepEffects: true,
    now,
    me,
    work: ctx.work,
    rules,
    events:
      subject.kind === 'event'
        ? [{ event: subject.event, issue: subject.issue }]
        : [],
    issues: subject.kind === 'issue' ? [subject.issue] : [],
    days: subject.kind === 'day' ? [subject.day] : [],
    holding: new Map(),
  });
  const ran = result.subjects[0]?.rules ?? [];
  const last = ran.at(-1);
  const stopper =
    last && byId.get(last.ruleId) && stops(byId.get(last.ruleId)!)
      ? last
      : undefined;

  // Every rule that runs, in list order, until one stops the rest.
  const outcomes: RuleOutcome[] = [];
  for (const rule of rules) {
    if (!runsOn(rule, subject)) continue;
    const matched = ran.find((o) => o.ruleId === rule.id);
    if (matched) outcomes.push(matched);
    else {
      outcomes.push({
        ruleId: rule.id,
        ruleName: rule.name,
        matched: false,
        conditions: evaluate(rule, subject, ctx).trace,
        actions: [],
      });
    }
    if (stopper && rule.id === stopper.ruleId) break;
  }

  const levelEffect = effects.find((e) => e.kind === 'level');
  const level = levelEffect?.kind === 'level' ? levelEffect.level : undefined;
  const sendsToInbox = (o: RuleOutcome) =>
    o.actions.some((a) => a.do === 'needs_me' && a.status !== 'skipped');
  const inboxRules =
    levelEffect?.kind === 'level'
      ? levelEffect.level === 'needs_me'
        ? levelEffect.ruleIds
        : []
      : ran.filter(sendsToInbox).map((o) => o.ruleId);
  const levelRuleId =
    levelEffect?.kind === 'level'
      ? levelEffect.level === 'hidden'
        ? ran.find((o) => o.actions.some((a) => a.do === 'hide'))?.ruleId
        : levelEffect.ruleIds[0]
      : undefined;
  const levelRule = levelRuleId ? byId.get(levelRuleId) : undefined;

  const draft = draftId ? byId.get(draftId) : undefined;
  const matched = draft
    ? evaluate(draft, subject, ctx).matched
    : ran.length > 0;
  const name = (id: string) => `“${byId.get(id)?.name ?? id}”`;
  const notes: string[] = [];
  for (const id of inboxRules) {
    if (id === draftId) continue;
    notes.push(
      `${draft && matched ? 'Also reaches' : 'Reaches'} Inbox via ${name(id)}`,
    );
  }
  if (stopper && stopper.ruleId !== draftId) {
    const draftIndex = rules.findIndex((r) => r.id === draftId);
    const stopIndex = rules.findIndex((r) => r.id === stopper.ruleId);
    if (!draft) notes.push(`${name(stopper.ruleId)} stops the rules below`);
    else if (draftIndex > stopIndex) {
      notes.push(
        sendsToInbox(stopper)
          ? `${name(stopper.ruleId)} stops it first`
          : `Hidden first: ${name(stopper.ruleId)} stops it`,
      );
    }
  }

  const notifies =
    ctx.notifyFor !== 'off' &&
    (effects.some((e) => e.kind === 'notify') ||
      (ctx.notifyFor === 'inbox' &&
        subject.kind === 'event' &&
        level === 'needs_me'));

  const base = {
    matched,
    ...(draft && !matched
      ? { decidedBy: firstFailing(draft, subject, ctx) }
      : {}),
    ...(level ? { level } : {}),
    ...(levelRule
      ? { levelRule: { id: levelRule.id, name: levelRule.name } }
      : {}),
    notifies,
    notes,
    outcomes,
  };
  return { ...subjectText(subject, draft, ctx), ...base };
}

/**
 * A subject as a preview row names it: a change as Inbox words it, a state
 * by the fields the rule reads, a workday by its logged time.
 */
export function subjectText(
  subject: Subject,
  rule: Rule | undefined,
  ctx: Ctx,
): Pick<Verdict, 'text' | 'issueKey' | 'issueTitle' | 'day'> {
  switch (subject.kind) {
    case 'event':
      return {
        text: changeText(subject.event, subject.issue),
        issueKey: subject.issue.key,
        issueTitle: subject.issue.summary,
      };
    case 'issue':
      return {
        text: stateText(subject.issue, rule ? rowsOf(rule) : [], ctx),
        issueKey: subject.issue.key,
        issueTitle: subject.issue.summary,
      };
    case 'day':
      return { text: dayText(subject.day), day: subject.day.day };
  }
}

// ── Synthetic facts ───────────────────────────────────────────────────────

/** An example's facts while they're being built. */
interface Draft {
  issue: IssueFacts;
  event: StoredEvent;
  day: DayFacts;
  madeUp: boolean;
  /** A change row chose the kind: other rows don't change it. */
  kindForced: boolean;
  /** Event fields a row set (statusFrom, statusTo). */
  forced: Set<string>;
  dayTouched: boolean;
}

const lower = (text: string) => text.trim().toLowerCase();
const clone = <T>(value: T): T => structuredClone(value);
const sameRef = (a: StatusRef, b: { id: string; name: string }) =>
  a.id && b.id ? a.id === b.id : lower(a.name) === lower(b.name);

/** What examples are made from: the stored issues, people and statuses. */
type Stored = Pick<
  ExampleContext,
  'me' | 'now' | 'work' | 'issues' | 'events' | 'statuses'
>;

/** The pieces examples are made from, over the stored data. */
function materials(ctx: Stored) {
  const { me, now } = ctx;
  const issues = [...ctx.issues].sort((a, b) => b.updatedAt - a.updatedAt);
  const allStatuses = (() => {
    const seen = new Map<string, IssueStatus>();
    for (const project of ctx.statuses) {
      for (const status of project.statuses) {
        if (!seen.has(lower(status.name))) seen.set(lower(status.name), status);
      }
    }
    return seen.size > 0 ? [...seen.values()] : FALLBACK_STATUSES;
  })();
  /** An issue's workflow: its project's stored statuses, else every one known. */
  const workflow = (projectKey: string) => {
    const own = ctx.statuses.find((p) => p.projectKey === projectKey);
    return own && own.statuses.length > 0 ? own.statuses : allStatuses;
  };
  const resolve = (ref: StatusRef, projectKey: string): IssueStatus =>
    [...workflow(projectKey), ...allStatuses].find((s) => sameRef(ref, s)) ?? {
      id: ref.id,
      name: ref.name,
      category: 'indeterminate',
    };
  const otherStatus = (
    projectKey: string,
    avoid: StatusRef[],
  ): IssueStatus | undefined =>
    [...workflow(projectKey), ...allStatuses, ...FALLBACK_STATUSES].find(
      (s) => !avoid.some((ref) => sameRef(ref, s)),
    );
  /** Someone else, from the issue's activity first. */
  const someoneElse = (issueKey: string, avoid: string[] = []) => {
    const ok = (e: StoredEvent) =>
      !!e.actor && !e.self && e.actor.id !== me && !avoid.includes(e.actor.id);
    const newest = [...ctx.events].sort((a, b) => b.at - a.at);
    const found =
      newest.find((e) => e.issueKey === issueKey && ok(e)) ?? newest.find(ok);
    if (found?.actor) return { id: found.actor.id, name: found.actor.name };
    return avoid.includes(SOMEONE.id)
      ? { id: `${SOMEONE.id}-2`, name: SOMEONE.name }
      : SOMEONE;
  };
  const madeUpIssue = (key = EXAMPLE_KEY): IssueFacts => {
    const projectKey = key.split('-')[0];
    return {
      key,
      summary: EXAMPLE_TITLE,
      projectKey,
      status:
        workflow(projectKey).find((s) => s.category === 'indeterminate') ??
        FALLBACK_STATUSES[1],
      issueType: 'Story',
      assigneeId: me,
      watching: false,
      labels: [],
      fixVersions: [],
      components: [],
      updatedAt: now - 3_600_000,
      testInstructions: 'filled',
    };
  };
  const madeUpDay = (): DayFacts => {
    let day = addDays(isoDate(new Date(now)), -1);
    for (let step = 0; step < 60; step++) {
      if (isWorkingDay(day, ctx.work.calendar)) break;
      day = addDays(day, -1);
    }
    return { day, loggedSeconds: 0, workingDay: true, workingDaysAgo: 1 };
  };
  return {
    me,
    issues,
    workflow,
    resolve,
    otherStatus,
    someoneElse,
    madeUpIssue,
    madeUpDay,
  };
}
type Materials = ReturnType<typeof materials>;

/** Event kinds the rule's other rows can read. */
function wantedKinds(draft: Rule): ChangeKind[] {
  const fields = new Set(
    ruleBlocks(draft).flatMap((b) =>
      draft[b].conditions.flatMap((c) =>
        (isGroup(c) ? c.conditions : [c]).map((r) => r.field),
      ),
    ),
  );
  const kinds: ChangeKind[] = [];
  if (fields.has('linkRelation')) kinds.push('link');
  if (fields.has('statusFrom') || fields.has('statusTo')) {
    kinds.push('status', 'link');
  }
  if (fields.has('field')) kinds.push('field');
  if (fields.has('assignedTo')) kinds.push('assigned', 'created', 'field');
  return kinds;
}

/** A fresh event of this kind on the draft's issue, with plausible values. */
function setKind(d: Draft, kind: Exclude<ChangeKind, 'any'>, m: Materials) {
  const { issue } = d;
  const event: StoredEvent = {
    id: d.event.id,
    issueKey: issue.key,
    type: kind === 'unassigned' ? 'field' : kind,
    at: d.event.at,
    ...(d.event.actor ? { actor: d.event.actor } : {}),
    ...(d.event.self ? { self: true } : {}),
  };
  if (kind === 'status' || kind === 'link') {
    const to =
      kind === 'status'
        ? issue.status
        : (m.workflow(issue.projectKey)[0] ?? FALLBACK_STATUSES[0]);
    const from = m.otherStatus(issue.projectKey, [to]) ?? FALLBACK_STATUSES[0];
    Object.assign(event, {
      from: from.name,
      fromId: from.id || undefined,
      to: to.name,
      toId: to.id || undefined,
    });
    if (kind === 'link') {
      event.linkedKey =
        m.issues.find((i) => i.key !== issue.key)?.key ??
        (issue.key === 'ABC-2' ? 'ABC-3' : 'ABC-2');
      event.linkType = 'Blocks';
      event.linkRelation = BLOCKED_BY;
    }
  } else if (kind === 'unassigned') {
    // The user's assignee change away to nobody.
    Object.assign(event, {
      field: 'assignee',
      fieldId: 'assignee',
      from: 'me',
      fromId: m.me,
    });
  } else if (kind === 'field') {
    Object.assign(event, { field: 'Priority', from: 'Medium', to: 'High' });
  }
  d.event = event;
  d.forced.clear();
}

const setStatus = (
  d: Draft,
  side: 'from' | 'to',
  status: { id: string; name: string },
) => {
  d.event[side] = status.name;
  d.event[side === 'from' ? 'fromId' : 'toId'] = status.id || undefined;
  d.forced.add(side);
};

/** Swaps the draft onto another issue (the event moves with it). */
function moveTo(d: Draft, issue: IssueFacts, madeUp: boolean) {
  d.issue = clone(issue);
  d.madeUp = madeUp;
  d.event.issueKey = issue.key;
}

/** A user list's account ids ("me" as `me`). */
const idsOf = (users: UserRef[], me: string) =>
  users.map((u) => (u.id === 'me' ? me : u.id));

/**
 * A number just past (`want`) or right at (`!want`) a more / less than; `v`
 * is the row's value as a number (a working day's hours for `WORKDAY`).
 */
function amount(row: ConditionRow, want: boolean, v = row.value as number) {
  if (!want) return v;
  return row.op === 'moreThan' ? v + 1 : v > 1 ? v - 1 : v / 2;
}

/** The moment `days` working days before `now`: `workingDaysBetween`'s inverse. */
function workingDaysBefore(now: number, days: number, calendar: WorkCalendar) {
  let remaining = days;
  let end = now;
  let day = isoDate(new Date(now));
  for (let step = 0; step < 3650 && remaining > 0; step++) {
    const start = dayStart(day);
    const full = dayStart(addDays(day, 1)) - start;
    if (isWorkingDay(day, calendar)) {
      const covered = (end - start) / full;
      if (remaining <= covered) return end - remaining * full;
      remaining -= covered;
    }
    end = start;
    day = addDays(day, -1);
  }
  return end;
}

/**
 * Changes the draft's facts so the row holds (`want`) or fails. A row that
 * already does is left alone, so real data stays real.
 */
function force(
  row: ConditionRow,
  want: boolean,
  d: Draft,
  m: Materials,
  ctx: ExampleContext,
) {
  const { me } = ctx;
  const subject: Subject = isDayRule(ctx.draft)
    ? { kind: 'day', day: d.day }
    : { kind: 'event', issue: d.issue, event: d.event };
  if (holds(row, subject, ctx).matched === want) return;
  const positive = row.op === 'is' || row.op === 'has';
  /** The value should be among the row's (else outside them). */
  const wantIn = positive ? want : !want;
  const wantEmpty = row.op === 'isEmpty' ? want : !want;
  const list = Array.isArray(row.value) ? row.value : [];
  const { issue } = d;

  switch (row.field) {
    case 'change': {
      const kinds = list as ChangeKind[];
      if (kinds.includes('any')) return; // every kind is in; none is out
      // An unassignment is a field change too: never out of `field`.
      const candidates = wantIn
        ? KINDS.filter((k) => kinds.includes(k))
        : KINDS.filter(
            (k) =>
              !kinds.includes(k) &&
              !(k === 'unassigned' && kinds.includes('field')),
          );
      const preferred = wantedKinds(ctx.draft);
      const kind =
        candidates.find((k) => preferred.includes(k)) ?? candidates[0];
      if (!kind) return;
      setKind(d, kind, m);
      d.kindForced = true;
      return;
    }
    case 'linkRelation': {
      if (d.event.type !== 'link') {
        if (d.kindForced) return;
        setKind(d, 'link', m);
      }
      const relations = list as string[];
      const relation = wantIn
        ? relations[0]
        : [BLOCKED_BY, ...OTHER_LINKS].find(
            (r) => !relations.some((x) => lower(x) === lower(r)),
          );
      if (relation) d.event.linkRelation = relation;
      return;
    }
    case 'statusFrom':
    case 'statusTo': {
      if (d.event.type !== 'status' && d.event.type !== 'link') {
        if (d.kindForced) return;
        setKind(d, 'status', m);
      }
      const refs = list as StatusRef[];
      // An unfinished row (no status picked yet) sets nothing.
      const status = wantIn
        ? refs[0] && m.resolve(refs[0], issue.projectKey)
        : m.otherStatus(issue.projectKey, refs);
      if (status)
        setStatus(d, row.field === 'statusFrom' ? 'from' : 'to', status);
      return;
    }
    case 'changedBy': {
      const users = list as UserRef[];
      if (!wantIn) {
        d.event.self = false;
        d.event.actor = m.someoneElse(issue.key, idsOf(users, me));
        return;
      }
      const user = users[0];
      if (!user) return;
      if (user.id === 'me') {
        d.event.self = true;
        delete d.event.actor;
      } else {
        d.event.self = false;
        d.event.actor = { id: user.id, name: userNameOf(user) };
      }
      return;
    }
    case 'assignedTo': {
      // To me: an Assigned to me change; to anyone else: an assignee field change.
      const users = list as UserRef[];
      const user = wantIn ? users[0] : undefined;
      if (wantIn && !user) return;
      const person =
        user?.id === 'me'
          ? null
          : user
            ? { id: user.id, name: userNameOf(user) }
            : m.someoneElse(issue.key, idsOf(users, me));
      if (!person) {
        if (!d.kindForced) return setKind(d, 'assigned', m);
        if (d.event.type === 'field') {
          Object.assign(d.event, {
            field: 'assignee',
            fieldId: 'assignee',
            from: '',
            to: 'you',
            toId: me,
          });
        }
        return;
      }
      if (d.event.type !== 'field') {
        if (d.kindForced) return;
        setKind(d, 'field', m);
      }
      Object.assign(d.event, {
        field: 'assignee',
        fieldId: 'assignee',
        from: '',
        to: person.name,
        toId: person.id,
      });
      return;
    }
    case 'field': {
      if (d.event.type !== 'field') {
        if (d.kindForced) return;
        setKind(d, 'field', m);
      }
      const names = list as string[];
      const name = wantIn
        ? names[0]
        : OTHER_VALUES.field!.find(
            (v) => !names.some((n) => lower(n) === lower(v)),
          );
      if (name) {
        // Another field's values aren't known: "changed Sprint: — → —".
        if (lower(name) !== lower(d.event.field ?? '')) {
          delete d.event.from;
          delete d.event.to;
        }
        d.event.field = name;
        delete d.event.fieldId;
      }
      return;
    }
    case 'project': {
      const keys = list as string[];
      const key = wantIn
        ? keys[0]
        : ([...m.issues.map((i) => i.projectKey), 'ABC', 'XYZ'].find(
            (k) => !keys.some((v) => lower(v) === lower(k)),
          ) ?? 'XYZ');
      if (!key) return;
      if (!d.madeUp) {
        const real = m.issues.find((i) => lower(i.projectKey) === lower(key));
        if (real) return moveTo(d, real, false);
      }
      d.issue.projectKey = key;
      if (d.madeUp) {
        d.issue.key = `${key}-1`;
        d.event.issueKey = d.issue.key;
      }
      return;
    }
    case 'issue': {
      const keys = list as string[];
      const inList = (key: string) => keys.some((k) => lower(k) === lower(key));
      if (wantIn) {
        const key = keys[0];
        if (!key) return;
        const real = m.issues.find((i) => lower(i.key) === lower(key));
        if (real) return moveTo(d, real, false);
        return moveTo(d, m.madeUpIssue(key.toUpperCase()), true);
      }
      const real = m.issues.find((i) => !inList(i.key));
      if (real) return moveTo(d, real, false);
      return moveTo(
        d,
        m.madeUpIssue(inList(EXAMPLE_KEY) ? 'ABC-2' : EXAMPLE_KEY),
        true,
      );
    }
    case 'status': {
      const refs = list as StatusRef[];
      const status = wantIn
        ? refs[0] && m.resolve(refs[0], issue.projectKey)
        : m.otherStatus(issue.projectKey, refs);
      if (status) issue.status = status;
      return;
    }
    case 'statusCategory': {
      const cats = list as StatusCategory[];
      const all: StatusCategory[] = ['new', 'indeterminate', 'done'];
      const category = wantIn ? cats[0] : all.find((c) => !cats.includes(c));
      if (!category) return;
      issue.status = [
        ...m.workflow(issue.projectKey),
        ...FALLBACK_STATUSES,
      ].find((s) => s.category === category) ?? {
        id: '',
        name: CATEGORY_LABELS[category],
        category,
      };
      return;
    }
    case 'role': {
      const roles = list as string[];
      // `is`: any of the roles; `is not`: none of them.
      const any = row.op === 'is' ? want : !want;
      const other = m.someoneElse(issue.key).id;
      if (any) {
        if (roles[0] === 'assignee') issue.assigneeId = me;
        else if (roles[0] === 'reporter') issue.reporterId = me;
        else if (roles[0] === 'watcher') issue.watching = true;
        return;
      }
      if (roles.includes('assignee') && issue.assigneeId === me) {
        issue.assigneeId = other;
      }
      if (roles.includes('reporter') && issue.reporterId === me) {
        issue.reporterId = other;
      }
      if (roles.includes('watcher')) issue.watching = false;
      return;
    }
    case 'assignee':
    case 'reporter': {
      const key = row.field === 'assignee' ? 'assigneeId' : 'reporterId';
      if (row.op === 'isEmpty' || row.op === 'isNotEmpty') {
        issue[key] = wantEmpty ? undefined : (issue[key] ?? me);
        return;
      }
      const users = list as UserRef[];
      if (wantIn) {
        const user = users[0];
        if (user) issue[key] = user.id === 'me' ? me : user.id;
        return;
      }
      const ids = idsOf(users, me);
      issue[key] = ids.includes(me) ? m.someoneElse(issue.key, ids).id : me;
      return;
    }
    case 'label':
    case 'fixVersion':
    case 'component': {
      const key =
        row.field === 'label'
          ? 'labels'
          : row.field === 'fixVersion'
            ? 'fixVersions'
            : 'components';
      const values = list as string[];
      if (row.op === 'isEmpty' || row.op === 'isNotEmpty') {
        issue[key] = wantEmpty
          ? []
          : issue[key].length > 0
            ? issue[key]
            : OTHER_VALUES[row.field]!.slice(0, 1);
        return;
      }
      issue[key] = wantIn
        ? [...issue[key], values[0]].filter(Boolean)
        : issue[key].filter((v) => !values.some((x) => lower(x) === lower(v)));
      return;
    }
    case 'epic': {
      const values = list as string[];
      const set = (value: string | undefined) => {
        issue.epicKey = value && ISSUE_KEY.test(value) ? value : undefined;
        issue.epicSummary = value && !ISSUE_KEY.test(value) ? value : undefined;
      };
      if (row.op === 'isEmpty' || row.op === 'isNotEmpty') {
        if (wantEmpty) set(undefined);
        else if (!issue.epicKey && !issue.epicSummary) set('Example epic');
        return;
      }
      set(wantIn ? values[0] : undefined);
      return;
    }
    case 'priority':
    case 'issueType': {
      const values = list as string[];
      const value = wantIn
        ? values[0]
        : OTHER_VALUES[row.field]!.find(
            (v) => !values.some((x) => lower(x) === lower(v)),
          );
      if (!value) return;
      if (row.field === 'priority') issue.priority = value;
      else issue.issueType = value;
      return;
    }
    case 'noUpdateDays':
      if (typeof row.value !== 'number') return;
      issue.updatedAt = workingDaysBefore(
        ctx.now,
        amount(row, want),
        ctx.work.calendar,
      );
      return;
    case 'testInstructions':
      issue.testInstructions = wantEmpty ? 'unfilled' : 'filled';
      return;
    case 'loggedTime': {
      const hours =
        row.value === WORKDAY ? ctx.work.hoursPerDay : (row.value as number);
      if (typeof hours !== 'number') return;
      d.day.loggedSeconds = Math.round(amount(row, want, hours) * 3600);
      d.dayTouched = true;
      return;
    }
    case 'workingDay': {
      const value = row.value === true;
      d.day.workingDay =
        row.op === 'isNot' ? (want ? !value : value) : want ? value : !value;
      d.dayTouched = true;
      return;
    }
    case 'workingDaysAgo':
      if (typeof row.value !== 'number') return;
      d.day.workingDaysAgo = Math.max(0, Math.round(amount(row, want)));
      d.dayTouched = true;
      return;
  }
}

const userNameOf = (user: UserRef) =>
  user.id === 'me' ? 'me' : (user as { name: string }).name;

/** A changed day's date, so its weekday and count agree as `dayFacts` counts them. */
function placeDay(day: DayFacts, now: number, calendar: WorkCalendar) {
  let date = addDays(isoDate(new Date(now)), -1);
  let ago = 0;
  /** The nearest day of the right kind, when none has that count. */
  let nearest: { date: string; ago: number } | null = null;
  for (let step = 0; step < 120; step++, date = addDays(date, -1)) {
    const working = isWorkingDay(date, calendar);
    if (working) ago++;
    if (working !== day.workingDay) continue;
    if (ago === day.workingDaysAgo) {
      day.day = date;
      return;
    }
    nearest ??= { date, ago };
  }
  if (nearest) {
    day.day = nearest.date;
    day.workingDaysAgo = nearest.ago;
  }
}

/** Row-level wants for a condition: a group holds or fails as one. */
function rowWants(condition: Condition, want: boolean) {
  if (!isGroup(condition)) return [{ row: condition, want }];
  const rows = condition.conditions;
  if (condition.match === 'all') {
    return rows.map((row, i) => ({ row, want: want || i > 0 }));
  }
  return want
    ? rows.slice(0, 1).map((row) => ({ row, want: true }))
    : rows.map((row) => ({ row, want: false }));
}

/** Change rows first (they pick the kind), then the issue's own, then the rest. */
const ORDER: Partial<Record<ConditionRow['field'], number>> = {
  change: 0,
  project: 1,
  issue: 2,
};

interface Variant {
  kind: 'match' | 'miss';
  /** What each condition should do. */
  wants: Map<Condition, boolean>;
  /** The condition this example is about, and whether it should hold. */
  focus?: { condition: Condition; want: boolean };
  /** Said when no single condition decides ("none of …"). */
  decidedBy?: string;
}

/** The examples' plan: one match, a near miss per condition, Any's rows alone. */
function variants(draft: Rule): Variant[] {
  const blocks = ruleBlocks(draft)
    .map((b) => draft[b])
    .filter((b) => b.conditions.length > 0);
  const defaults = new Map<Condition, boolean>();
  for (const block of blocks) {
    block.conditions.forEach((c, i) =>
      defaults.set(c, block.match === 'all' || i === 0),
    );
  }
  const list: Variant[] = [{ kind: 'match', wants: defaults }];
  for (const block of blocks) {
    const { conditions } = block;
    if (block.match === 'all') {
      for (const condition of conditions) {
        const wants = new Map(defaults).set(condition, false);
        list.push({ kind: 'miss', wants, focus: { condition, want: false } });
      }
      continue;
    }
    for (const [i, condition] of conditions.entries()) {
      if (i === 0) continue;
      const wants = new Map(defaults);
      for (const c of conditions) wants.set(c, c === condition);
      list.push({ kind: 'match', wants, focus: { condition, want: true } });
    }
    const wants = new Map(defaults);
    for (const c of conditions) wants.set(c, false);
    list.push({
      kind: 'miss',
      wants,
      decidedBy: `None of: ${conditions.map(conditionLabel).join('; ')}`,
    });
  }
  // Under Any, the first match is its first row alone.
  const first = blocks.find(
    (b) => b.match === 'any' && b.conditions.length > 1,
  );
  if (first) list[0].focus = { condition: first.conditions[0], want: true };
  return list;
}

/** Conditions that read only the issue: what picks a real issue. */
const issueOnly = (condition: Condition) =>
  (isGroup(condition) ? condition.conditions : [condition]).every(
    (r) => FIELDS[r.field].scope === 'issue',
  );

/**
 * Examples of what the draft does: one change (or state, or workday) that
 * matches, one near miss per condition, and under Any each row alone and
 * none; real issues, statuses and people where the store has them.
 */
export function ruleExamples(ctx: ExampleContext): RuleExample[] {
  const { draft, now } = ctx;
  const m = materials(ctx);
  const dayRule = isDayRule(draft);
  const eventRule = isEventRule(draft);

  /** The most recently updated stored subject the variant's issue rows fit. */
  const pick = (variant: Variant, strict: boolean) => {
    const fits = (subject: Subject) =>
      [...variant.wants].every(
        ([c, want]) =>
          (dayRule ? false : !issueOnly(c)) ||
          holds(c, subject, ctx).matched === want,
      );
    if (dayRule) {
      const day = ctx.days.find((day) =>
        [...variant.wants].every(
          ([c, want]) => holds(c, { kind: 'day', day }, ctx).matched === want,
        ),
      );
      return day ? { day, madeUp: false } : null;
    }
    const issue = m.issues.find((issue) => fits({ kind: 'issue', issue }));
    if (issue) return { issue, madeUp: false };
    if (strict) return null;
    // The rule's own issues, stored, before a made-up one.
    for (const c of draft.if.conditions) {
      for (const row of isGroup(c) ? c.conditions : [c]) {
        if (row.field !== 'issue' || row.op !== 'is') continue;
        const own = m.issues.find((i) =>
          (row.value as string[]).some((k) => lower(k) === lower(i.key)),
        );
        if (own) return { issue: own, madeUp: false };
      }
    }
    return null;
  };

  let matchBase: Draft | null = null;
  const build = (variant: Variant): Draft => {
    const flipsIssue =
      variant.focus && !dayRule && issueOnly(variant.focus.condition);
    const found =
      !matchBase || flipsIssue || dayRule ? pick(variant, !!matchBase) : null;
    let d: Draft;
    if (found || !matchBase) {
      const someone = m.someoneElse(found?.issue?.key ?? EXAMPLE_KEY);
      const issue = found?.issue ? clone(found.issue) : m.madeUpIssue();
      d = {
        issue,
        event: {
          id: 'example',
          issueKey: issue.key,
          type: 'status',
          at: now,
          actor: someone,
        },
        day: found?.day ? clone(found.day) : m.madeUpDay(),
        madeUp: !found,
        kindForced: false,
        forced: new Set(),
        dayTouched: false,
      };
      if (eventRule) {
        const preferred = wantedKinds(draft).find(
          (k): k is Exclude<ChangeKind, 'any'> => k !== 'any',
        );
        setKind(d, preferred ?? 'status', m);
      }
    } else {
      d = clone(matchBase);
      d.forced = new Set();
    }
    const rows = [...variant.wants]
      .flatMap(([c, want]) => rowWants(c, want))
      .sort((a, b) => (ORDER[a.row.field] ?? 3) - (ORDER[b.row.field] ?? 3));
    for (const { row, want } of rows) force(row, want, d, m, ctx);
    // A status change moves somewhere else.
    if (
      (d.event.type === 'status' || d.event.type === 'link') &&
      d.event.from === d.event.to
    ) {
      const side = d.forced.has('from') ? 'to' : 'from';
      if (!d.forced.has(side)) {
        const fixed = {
          id: d.event[`${side}Id`] ?? '',
          name: d.event[side] ?? '',
        };
        const other = m.otherStatus(d.issue.projectKey, [fixed]);
        if (other) setStatus(d, side, other);
      }
    }
    if (d.dayTouched) placeDay(d.day, now, ctx.work.calendar);
    return d;
  };

  const examples: RuleExample[] = [];
  for (const variant of variants(draft)) {
    if (examples.length >= MAX_EXAMPLES) break;
    const d = build(variant);
    const subject: Subject = dayRule
      ? { kind: 'day', day: d.day }
      : eventRule
        ? { kind: 'event', issue: d.issue, event: d.event }
        : { kind: 'issue', issue: d.issue };
    if (!matchBase) matchBase = d;
    // A condition that can't be made to fail (Any change) has no near miss.
    if (
      variant.focus &&
      holds(variant.focus.condition, subject, ctx).matched !==
        variant.focus.want
    ) {
      continue;
    }
    const verdict = verdictOf(subject, ctx);
    const decidedBy = variant.focus
      ? conditionLabel(variant.focus.condition)
      : (variant.decidedBy ?? verdict.decidedBy);
    examples.push({
      ...verdict,
      ...(decidedBy ? { decidedBy } : {}),
      madeUp: d.madeUp,
      kind: variant.kind,
    });
  }
  return examples;
}

// ── Test a change ─────────────────────────────────────────────────────────

/**
 * One change to test, as an event on the issue (a stored one, or the
 * made-up example): who made it, the statuses, the field, whom it went to.
 */
export function testSubject(change: TestChange, ctx: Stored): Subject {
  const m = materials(ctx);
  const stored = change.issueKey
    ? m.issues.find((i) => lower(i.key) === lower(change.issueKey!))
    : undefined;
  const issue = stored
    ? clone(stored)
    : m.madeUpIssue(
        change.issueKey && ISSUE_KEY.test(change.issueKey)
          ? change.issueKey.toUpperCase()
          : EXAMPLE_KEY,
      );
  const by = change.by;
  const actor =
    by && by.id !== 'me'
      ? { id: by.id, name: userNameOf(by) }
      : m.someoneElse(issue.key);
  const event: StoredEvent = {
    id: 'test',
    issueKey: issue.key,
    type: change.kind === 'unassigned' ? 'field' : change.kind,
    at: ctx.now,
    ...(by?.id === 'me' ? { self: true } : { actor }),
  };
  const status = (ref: StatusRef | undefined, fallback: IssueStatus) =>
    ref ? m.resolve(ref, issue.projectKey) : fallback;
  switch (change.kind) {
    case 'status':
    case 'link': {
      const to = status(change.statusTo, issue.status);
      const from = status(
        change.statusFrom,
        m.otherStatus(issue.projectKey, [to]) ?? FALLBACK_STATUSES[0],
      );
      Object.assign(event, {
        from: from.name,
        fromId: from.id || undefined,
        to: to.name,
        toId: to.id || undefined,
      });
      if (change.kind === 'link') {
        event.linkedKey =
          m.issues.find((i) => i.key !== issue.key)?.key ?? 'ABC-2';
        if (change.linkRelation) event.linkRelation = change.linkRelation;
      }
      break;
    }
    case 'unassigned':
      // Away from the user: to someone else (`assignee`), else to nobody.
      Object.assign(event, {
        field: 'assignee',
        fieldId: 'assignee',
        from: 'me',
        fromId: ctx.me,
        ...(change.assignee && change.assignee.id !== 'me'
          ? { to: userNameOf(change.assignee), toId: change.assignee.id }
          : {}),
      });
      break;
    case 'field':
      Object.assign(event, {
        field: change.field || 'Priority',
        from: '',
        to: '',
      });
      break;
    case 'assigned':
      // Assigned to someone else is an assignee field change.
      if (change.assignee && change.assignee.id !== 'me') {
        Object.assign(event, {
          type: 'field',
          field: 'assignee',
          fieldId: 'assignee',
          from: '',
          to: userNameOf(change.assignee),
          toId: change.assignee.id,
        });
      }
      break;
  }
  return { kind: 'event', issue, event };
}
