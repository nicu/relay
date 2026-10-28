// Condition evaluation: one rule against one subject, with a trace of every
// row (✓/✗ and the value seen). Pure.

import {
  addDays,
  formatDuration,
  isoDate,
  isWorkingDay,
  workingDaysBetween,
  type WorkCalendar,
} from '../../shared/calendar';
import { rolesOf, ROLE_LABELS } from '../../shared/involvement';
import { addressDomain, type MailAddress } from '../../shared/mail';
import { threadSubject } from '../mail/threading';
import { matchesGlob } from '../../shared/rules/glob';
import {
  FIELDS,
  OP_LABELS,
  isEventRule,
  isGroup,
  needsValue,
  type ConditionRow,
  type Conditions,
  type Op,
  type Rule,
  type StatusRef,
  type UserRef,
  WORKDAY,
} from '../../shared/rules/model';
import type { ConditionTrace } from '../../shared/rules/run';
import { valueText } from '../../shared/rules/text';
import type { StoredEvent } from '../db/inbox';
import type {
  DayFacts,
  EnvelopeFacts,
  IssueFacts,
  MessageFacts,
  TextFacts,
  WorkContext,
} from './facts';

export type Subject =
  /** `text`: what the analyzer read in a comment or mention, when it has. */
  | { kind: 'event'; issue: IssueFacts; event: StoredEvent; text?: TextFacts }
  | { kind: 'issue'; issue: IssueFacts }
  | { kind: 'day'; day: DayFacts };

/** A new message, for intake rules (rules/intake.ts); the engine never sees one. */
export type MailSubject = { kind: 'mail'; mail: EnvelopeFacts };

/** An analysed message, for message rules (rules/message.ts). */
export type MessageSubject = { kind: 'message'; message: MessageFacts };

/** Whatever a rule can look at. */
type AnySubject = Subject | MailSubject | MessageSubject;

export interface EvalContext {
  /** The user's account id. */
  me: string;
  now: number;
  /** Working days and a working day's hours (No update for, Logged time). */
  work: WorkContext;
}

/**
 * The kinds of change an event is (`The change is`): its type, and for an
 * assignee change away from the user, `unassigned` too.
 */
export function changeKinds(event: StoredEvent, me: string): string[] {
  return event.type === 'field' &&
    event.field?.toLowerCase() === 'assignee' &&
    !!event.fromId &&
    event.fromId === me &&
    event.toId !== me
    ? ['unassigned', 'field']
    : [event.type];
}

/** A value the engine saw, or undefined when the subject has no such thing. */
type Seen = { text: string; test: (row: ConditionRow) => boolean } | undefined;

const lower = (value: string) => value.trim().toLowerCase();

function inStatuses(
  value: ConditionRow['value'],
  id: string | undefined,
  name: string | undefined,
) {
  return (value as StatusRef[]).some((s) =>
    id && s.id ? s.id === id : lower(s.name) === lower(name ?? ''),
  );
}

function inUsers(
  value: ConditionRow['value'],
  id: string | undefined,
  me: string,
) {
  return (value as UserRef[]).some((u) => (u.id === 'me' ? me : u.id) === id);
}

function inText(
  value: ConditionRow['value'],
  candidates: (string | undefined)[],
) {
  const wanted = (value as string[]).map(lower);
  return candidates.some((c) => c !== undefined && wanted.includes(lower(c)));
}

/** is / isNot over a single-valued fact. */
function oneOf(text: string, hit: (row: ConditionRow) => boolean): Seen {
  return {
    text,
    test: (row) => (row.op === 'isNot' ? !hit(row) : hit(row)),
  };
}

/** has / hasNot / isEmpty / isNotEmpty over a list fact. */
function listFact(items: string[]): Seen {
  return {
    text: items.join(', ') || '—',
    test: (row) => {
      switch (row.op) {
        case 'isEmpty':
          return items.length === 0;
        case 'isNotEmpty':
          return items.length > 0;
        case 'hasNot':
          return !inText(row.value, items);
        default:
          return inText(row.value, items);
      }
    },
  };
}

/** is / isNot / isEmpty / isNotEmpty over an optional person. */
function personFact(id: string | undefined, me: string, label?: string): Seen {
  return {
    text: id ? (id === me ? 'me' : (label ?? id)) : '—',
    test: (row) => {
      switch (row.op) {
        case 'isEmpty':
          return !id;
        case 'isNotEmpty':
          return !!id;
        case 'isNot':
          return !inUsers(row.value, id, me);
        default:
          return inUsers(row.value, id, me);
      }
    },
  };
}

/** more / less than a number; `limit` reads a non-number value (a working day). */
function compare(
  amount: number,
  text: string,
  limit: (value: ConditionRow['value']) => number | null = (v) =>
    typeof v === 'number' ? v : null,
): Seen {
  return {
    text,
    test: (row) => {
      const value = limit(row.value);
      return (
        value !== null &&
        (row.op === 'moreThan' ? amount > value : amount < value)
      );
    },
  };
}

/**
 * is / contains / starts with / ends with / matches over text: any of the
 * row's values against any of the candidates (an address and its name),
 * ignoring case; each negation holds when none of them does.
 * `matches` is a glob, never a regex: mail is text from strangers.
 */
/** A negated text operator and the one it negates. */
const POSITIVE: Partial<Record<Op, Op>> = {
  isNot: 'is',
  notContains: 'contains',
  notStartsWith: 'startsWith',
  notEndsWith: 'endsWith',
  notMatches: 'matches',
};

function textFact(text: string, candidates: string[]): Seen {
  return {
    text: text || '—',
    test: (row) => {
      const values = (row.value as string[]).map(lower).filter(Boolean);
      const op = POSITIVE[row.op] ?? row.op;
      const hit = (candidate: string) =>
        values.some((value) =>
          op === 'contains'
            ? candidate.toLowerCase().includes(value)
            : op === 'startsWith'
              ? candidate.toLowerCase().startsWith(value)
              : op === 'endsWith'
                ? candidate.toLowerCase().endsWith(value)
                : op === 'matches'
                  ? matchesGlob(value, candidate)
                  : lower(candidate) === value,
        );
      const any = candidates.some(hit);
      return op === row.op ? any : !any;
    },
  };
}

const addressText = (people: MailAddress[]) =>
  people
    .map((p) => (p.name ? `${p.name} <${p.address}>` : p.address))
    .join(', ');

const addressCandidates = (people: MailAddress[]) =>
  people.flatMap((p) => (p.name ? [p.address, p.name] : [p.address]));

/** A message's envelope fields (intake rules). */
function mailSeen(row: ConditionRow, mail: EnvelopeFacts): Seen {
  const from = mail.from ? [mail.from] : [];
  switch (row.field) {
    case 'mailFolder':
      return textFact(mail.folder, [mail.folder]);
    case 'mailFrom':
      return textFact(addressText(from), addressCandidates(from));
    case 'mailFromDomain': {
      const domain = mail.from ? addressDomain(mail.from.address) : '';
      return textFact(domain, domain ? [domain] : []);
    }
    case 'mailTo':
      return textFact(addressText(mail.to), addressCandidates(mail.to));
    case 'mailCc':
      return textFact(addressText(mail.cc), addressCandidates(mail.cc));
    // As it came and as the thread shows it (no `Re:`, no `[DEV]`), so a
    // rule may name either: `does not start with Purchase Confirmation`.
    case 'mailSubject':
      return textFact(mail.subject, [
        mail.subject,
        threadSubject(mail.subject),
      ]);
    default:
      return undefined;
  }
}

/** Working days from today to `day`: 0 for today or before. */
function workingDaysTo(day: string, today: string, calendar: WorkCalendar) {
  let count = 0;
  for (
    let d = addDays(today, 1), steps = 0;
    d <= day && steps < 366;
    d = addDays(d, 1), steps++
  ) {
    if (isWorkingDay(d, calendar)) count++;
  }
  return count;
}

/** What the analyzer read in a text: its signals, due day and references. */
function textSeen(row: ConditionRow, text: TextFacts, ctx: EvalContext): Seen {
  const signal = (value: string) =>
    oneOf(value, (r) => (r.value as string[]).includes(value));
  switch (row.field) {
    case 'actionRequired':
      return signal(text.actionRequired);
    case 'urgency':
      return signal(text.urgency);
    case 'tone':
      return signal(text.tone);
    case 'due': {
      const { due } = text;
      const today = isoDate(new Date(ctx.now));
      return {
        text: due ?? '—',
        test: (r) => {
          switch (r.op) {
            case 'isEmpty':
              return !due;
            case 'isNotEmpty':
              return !!due;
            case 'overdue':
              return !!due && due < today;
            default:
              // Within N working days: overdue ones too.
              return (
                !!due &&
                typeof r.value === 'number' &&
                workingDaysTo(due, today, ctx.work.calendar) <= r.value
              );
          }
        },
      };
    }
    case 'references':
      return listFact(text.references);
    default:
      return undefined;
  }
}

/** An analysed message: its envelope, its text and its thread's links. */
function messageSeen(
  row: ConditionRow,
  message: MessageFacts,
  ctx: EvalContext,
): Seen {
  if (row.field === 'linkedIssue') return listFact(message.linkedIssues);
  return FIELDS[row.field].scope === 'mail'
    ? mailSeen(row, message.mail)
    : textSeen(row, message.text, ctx);
}

function boolFact(value: boolean): Seen {
  return {
    text: value ? 'yes' : 'no',
    test: (row) =>
      row.op === 'isNot' ? value !== row.value : value === row.value,
  };
}

/** "2.5 working days", "less than a working day". */
function idleText(days: number) {
  const rounded = Math.floor(days * 10) / 10;
  if (rounded < 1) return 'less than a working day';
  return `${rounded} working ${rounded === 1 ? 'day' : 'days'}`;
}

function seen(row: ConditionRow, subject: AnySubject, ctx: EvalContext): Seen {
  const { me, now, work } = ctx;
  if (subject.kind === 'mail') return mailSeen(row, subject.mail);
  if (subject.kind === 'message') return messageSeen(row, subject.message, ctx);
  if (subject.kind === 'day') {
    const { day } = subject;
    switch (row.field) {
      case 'loggedTime': {
        const hours = day.loggedSeconds / 3600;
        return compare(hours, formatDuration(day.loggedSeconds), (v) =>
          v === WORKDAY ? work.hoursPerDay : typeof v === 'number' ? v : null,
        );
      }
      case 'workingDay':
        return boolFact(day.workingDay);
      case 'workingDaysAgo':
        return compare(day.workingDaysAgo, String(day.workingDaysAgo));
      default:
        return undefined;
    }
  }
  const issue = subject.issue;
  const event = subject.kind === 'event' ? subject.event : undefined;
  switch (row.field) {
    case 'change': {
      if (!event) return undefined;
      const kinds = changeKinds(event, me);
      return oneOf(kinds[0], (r) => {
        const wanted = r.value as string[];
        return wanted.includes('any') || kinds.some((k) => wanted.includes(k));
      });
    }
    case 'linkRelation':
      // The link as the user's issue reads it ("is blocked by").
      return event?.type === 'link'
        ? oneOf(event.linkRelation ?? '—', (r) =>
            inText(r.value, [event.linkRelation]),
          )
        : undefined;
    case 'field':
      // Which field an "Other field change" changed ("Sprint", "Labels").
      return event?.type === 'field'
        ? oneOf(event.field ?? '—', (r) => inText(r.value, [event.field]))
        : undefined;
    case 'assignedTo': {
      // Whom the event made the assignee: the user, for assigned / created
      // events; anyone, for other assignee changes.
      if (event?.type === 'assigned' || event?.type === 'created') {
        return personFact(me, me);
      }
      if (event?.type === 'field' && event.field === 'assignee') {
        return personFact(event.toId, me, event.to);
      }
      return undefined;
    }
    case 'statusFrom':
    case 'statusTo': {
      if (!event || (event.type !== 'status' && event.type !== 'link')) {
        return undefined;
      }
      const from = row.field === 'statusFrom';
      const id = from ? event.fromId : event.toId;
      const name = from ? event.from : event.to;
      return oneOf(name ?? '—', (r) => inStatuses(r.value, id, name));
    }
    case 'changedBy':
      return event
        ? personFact(event.self ? me : event.actor?.id, me, event.actor?.name)
        : undefined;
    case 'status':
      return oneOf(issue.status.name, (r) =>
        inStatuses(r.value, issue.status.id, issue.status.name),
      );
    case 'statusCategory':
      return oneOf(issue.status.category, (r) =>
        (r.value as string[]).includes(issue.status.category),
      );
    case 'assignee':
      return personFact(issue.assigneeId, me);
    case 'reporter':
      return personFact(issue.reporterId, me);
    case 'role': {
      // Any of the chosen roles (is), or none of them (is not).
      const roles = rolesOf(issue, me);
      return oneOf(roles.map((r) => ROLE_LABELS[r]).join(', ') || '—', (r) =>
        roles.some((role) => (r.value as string[]).includes(role)),
      );
    }
    case 'label':
      return listFact(issue.labels);
    case 'fixVersion':
      return listFact(issue.fixVersions);
    case 'component':
      return listFact(issue.components);
    case 'epic': {
      const fact = listFact(
        [issue.epicKey, issue.epicSummary].filter((v): v is string => !!v),
      )!;
      return {
        text: issue.epicSummary || issue.epicKey || '—',
        test: (r) =>
          r.op === 'is' || r.op === 'isNot'
            ? fact.test({ ...r, op: r.op === 'is' ? 'has' : 'hasNot' })
            : fact.test(r),
      };
    }
    case 'priority':
      return oneOf(issue.priority ?? '—', (r) =>
        inText(r.value, [issue.priority]),
      );
    case 'issueType':
      return oneOf(issue.issueType, (r) => inText(r.value, [issue.issueType]));
    case 'issue':
      return oneOf(issue.key, (r) => inText(r.value, [issue.key]));
    case 'project':
      return oneOf(issue.projectKey, (r) =>
        inText(r.value, [issue.projectKey]),
      );
    case 'noUpdateDays': {
      // Only time on working days counts: a weekend or a day off isn't idle.
      const days = workingDaysBetween(issue.updatedAt, now, work.calendar);
      return compare(days, idleText(days));
    }
    case 'actionRequired':
    case 'urgency':
    case 'tone':
    case 'due':
    case 'references':
      // A comment's or mention's text, once analysed; other changes have none.
      return subject.kind === 'event' && subject.text
        ? textSeen(row, subject.text, ctx)
        : undefined;
    case 'testInstructions':
      if (issue.testInstructions === 'unknown') return undefined;
      return {
        text: issue.testInstructions === 'filled' ? 'filled' : 'not filled',
        test: (r) =>
          r.op === 'isEmpty'
            ? issue.testInstructions === 'unfilled'
            : issue.testInstructions === 'filled',
      };
    default:
      return undefined;
  }
}

export function rowLabel(row: ConditionRow) {
  const value = valueText(row);
  return `${FIELDS[row.field].label} ${OP_LABELS[row.op]}${value ? ` ${value}` : ''}`;
}

function traceRow(
  row: ConditionRow,
  subject: AnySubject,
  ctx: EvalContext,
): ConditionTrace {
  const fact = seen(row, subject, ctx);
  // A row with no value to compare against never matches (an unfinished row).
  const incomplete =
    needsValue(row.op) &&
    (row.value === null ||
      (Array.isArray(row.value) && row.value.length === 0));
  const ok = !!fact && !incomplete && fact.test(row);
  return { label: rowLabel(row), ok, seen: fact?.text ?? '—' };
}

/** One block's conditions against the subject: whether they hold, and why. */
function evaluateBlock(
  block: Conditions,
  subject: AnySubject,
  ctx: EvalContext,
): { matched: boolean; trace: ConditionTrace[] } {
  const trace = block.conditions.map((condition): ConditionTrace => {
    if (!isGroup(condition)) return traceRow(condition, subject, ctx);
    const rows = condition.conditions.map((row) => traceRow(row, subject, ctx));
    const ok =
      rows.length > 0 &&
      (condition.match === 'all'
        ? rows.every((r) => r.ok)
        : rows.some((r) => r.ok));
    return {
      label: `${condition.match === 'all' ? 'All' : 'Any'} of`,
      ok,
      seen: '',
      rows,
    };
  });
  const matched =
    trace.length === 0
      ? false
      : block.match === 'all'
        ? trace.every((t) => t.ok)
        : trace.some((t) => t.ok);
  return { matched, trace };
}

/**
 * Whether the rule's conditions hold for the subject, and why. An event rule
 * needs What happened to match, and On issues where too when it has rows;
 * its trace is those two blocks. Any other rule is its one If block.
 */
export function evaluate(
  rule: Rule,
  subject: AnySubject,
  ctx: EvalContext,
): { matched: boolean; trace: ConditionTrace[] } {
  if (!isEventRule(rule)) return evaluateBlock(rule.if, subject, ctx);
  const event = evaluateBlock(rule.event, subject, ctx);
  const trace: ConditionTrace[] = [
    { label: 'What happened', ok: event.matched, seen: '', rows: event.trace },
  ];
  if (rule.if.conditions.length === 0) {
    return { matched: event.matched, trace };
  }
  const issue = evaluateBlock(rule.if, subject, ctx);
  trace.push({
    label: 'On issues where',
    ok: issue.matched,
    seen: '',
    rows: issue.trace,
  });
  return { matched: event.matched && issue.matched, trace };
}

export { isEventRule };
