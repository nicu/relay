// Condition evaluation: one rule against one subject, with a trace of every
// row (✓/✗ and the value seen). Pure.

import {
  FIELDS,
  OP_LABELS,
  isGroup,
  needsValue,
  type ConditionRow,
  type Rule,
  type StatusRef,
  type UserRef,
} from '../../shared/rules/model';
import type { ConditionTrace } from '../../shared/rules/run';
import { valueText } from '../../shared/rules/text';
import type { StoredEvent } from '../db/inbox';
import type { DayFacts, IssueFacts } from './facts';

export type Subject =
  | { kind: 'event'; issue: IssueFacts; event: StoredEvent }
  | { kind: 'issue'; issue: IssueFacts }
  | { kind: 'day'; day: DayFacts };

export interface EvalContext {
  /** The user's account id. */
  me: string;
  now: number;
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

function compare(amount: number, text: string): Seen {
  return {
    text,
    test: (row) =>
      typeof row.value === 'number' &&
      (row.op === 'moreThan' ? amount > row.value : amount < row.value),
  };
}

function boolFact(value: boolean): Seen {
  return {
    text: value ? 'yes' : 'no',
    test: (row) =>
      row.op === 'isNot' ? value !== row.value : value === row.value,
  };
}

const hoursText = (hours: number) =>
  hours >= 48 ? `${Math.floor(hours / 24)} days` : `${Math.floor(hours)}h`;

function seen(row: ConditionRow, subject: Subject, ctx: EvalContext): Seen {
  const { me, now } = ctx;
  if (subject.kind === 'day') {
    const { day } = subject;
    switch (row.field) {
      case 'loggedTime': {
        const hours = day.loggedSeconds / 3600;
        return compare(hours, `${Math.round(hours * 10) / 10}h`);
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
    case 'change':
      return event
        ? oneOf(event.type, (r) => (r.value as string[]).includes(event.type))
        : undefined;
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
    case 'watching':
      return boolFact(issue.watching);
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
    case 'project':
      return oneOf(issue.projectKey, (r) =>
        inText(r.value, [issue.projectKey]),
      );
    case 'noUpdateFor': {
      const hours = (now - issue.updatedAt) / 3_600_000;
      return compare(hours, hoursText(hours));
    }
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
  subject: Subject,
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

/** Whether the rule's conditions hold for the subject, and why. */
export function evaluate(
  rule: Rule,
  subject: Subject,
  ctx: EvalContext,
): { matched: boolean; trace: ConditionTrace[] } {
  const trace = rule.if.conditions.map((condition): ConditionTrace => {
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
      : rule.if.match === 'all'
        ? trace.every((t) => t.ok)
        : trace.some((t) => t.ok);
  return { matched, trace };
}

/** Does the rule look at events (a `change` rule), or at state? */
export function isEventRule(rule: Rule) {
  return rule.subject === 'issue' && rule.on.some((t) => t.type === 'change');
}
