// Builds the Needs me inbox from stored events, local item state, issues and
// worklogs. Pure and deterministic: the same inputs always give the same list.

import {
  addDays,
  dayStart,
  isoDate,
  parseIsoDate,
} from '../../shared/calendar';
import type {
  ClearedItem,
  Inbox,
  InboxCheck,
  InboxEvent,
  InboxEventType,
  InboxGroup,
  InboxIssue,
  InboxItem,
  Snooze,
} from '../../shared/data/inbox';
import type { Issue, Worklog } from '../../shared/data/models';
import { checkText, eventText } from '../../shared/inbox-text';
import { statusKind } from '../../shared/workflow';
import type { ItemState, StoredEvent } from '../db/inbox';
import { isEmptyField } from '../jira/adf';

const DAY = 24 * 60 * 60 * 1000;
/** Rules, until they are editable in settings. */
export const RULES = {
  staleDays: 3,
  minDailySeconds: 6 * 3600,
  /** Past working days checked for missing time. */
  loggedDaysBack: 5,
};

/** Which event a row shows when an issue has several: lower is stronger. */
const STRENGTH: Record<InboxEventType, number> = {
  status: 0,
  mention: 1,
  comment: 2,
  assigned: 3,
  created: 3,
  link: 4,
};

const GROUP_OF: Record<InboxEventType, InboxGroup> = {
  status: 'status',
  mention: 'comment',
  comment: 'comment',
  assigned: 'assign',
  created: 'assign',
  link: 'link',
};

export interface InboxInputs {
  events: StoredEvent[];
  states: Map<string, ItemState>;
  issues: Map<string, Issue>;
  /** Assigned issues with raw payloads, for the checks. */
  assigned: { issue: Issue; raw: unknown }[];
  /** Worklogs of the weeks covering the checked days, and which days are synced. */
  worklogs: Worklog[];
  syncedDays: Set<string>;
  testStepsField: string | null;
  now: number;
}

export interface BuiltInbox extends Inbox {
  /** Each live or snoozed item's signature: its newest event time, or the check's. */
  signatures: Map<string, number>;
  /** Row label and text, for the "Cleared today" log. */
  labels: Map<string, { label: string; text: string }>;
}

const toIssue = (issue: Issue): InboxIssue => ({
  key: issue.key,
  summary: issue.summary,
  status: issue.status,
  type: issue.type,
  epic: issue.epic,
});

function snoozeActive(
  state: ItemState | undefined,
  events: InboxEvent[],
  now: number,
): Snooze | undefined {
  if (!state?.snoozedAt) return undefined;
  const { snoozedAt, snoozeUntil, snoozeCondition } = state;
  if (snoozeUntil !== null && now >= snoozeUntil) return undefined;
  if (snoozeCondition) {
    const after = events.filter((e) => e.at > snoozedAt);
    const met =
      snoozeCondition.kind === 'anyChange'
        ? after.length > 0
        : snoozeCondition.kind === 'statusChange'
          ? after.some((e) => e.type === 'status')
          : after.some(
              (e) =>
                (e.type === 'comment' || e.type === 'mention') &&
                e.actor?.id === snoozeCondition.actor.id,
            );
    if (met) return undefined;
  }
  return {
    at: snoozedAt,
    until: snoozeUntil ?? undefined,
    condition: snoozeCondition ?? undefined,
  };
}

/** The user's working days before today, newest first. */
function pastWorkingDays(now: number, count: number) {
  const days: string[] = [];
  for (
    let day = addDays(isoDate(new Date(now)), -1);
    days.length < count;
    day = addDays(day, -1)
  ) {
    const weekday = parseIsoDate(day).getDay();
    if (weekday !== 0 && weekday !== 6) days.push(day);
  }
  return days;
}

export function buildInbox(input: InboxInputs): BuiltInbox {
  const { events, states, issues, now } = input;
  const items: InboxItem[] = [];
  const snoozed: InboxItem[] = [];
  const signatures = new Map<string, number>();
  const labels = new Map<string, { label: string; text: string }>();

  const place = (item: InboxItem, signature: number, all: InboxEvent[]) => {
    const state = states.get(item.id);
    signatures.set(item.id, signature);
    labels.set(item.id, {
      label: item.issue?.key ?? 'Worklog',
      text: item.headline
        ? `${item.headline.actor?.name ?? ''} ${eventText(item.headline, item.issue?.type)}`.trim()
        : item.check
          ? checkText(item.check)
          : '',
    });
    if (
      state?.clearedThrough !== null &&
      state?.clearedThrough !== undefined &&
      state.clearedThrough >= signature
    ) {
      return;
    }
    const snooze = snoozeActive(state, all, now);
    const readThrough = state?.readThrough ?? 0;
    const unread = signature > readThrough;
    const firstUnread = item.events.findIndex((e) => e.at > readThrough);
    const unreadFrom = item.check
      ? Number(!unread)
      : firstUnread === -1
        ? item.events.length
        : firstUnread;
    const placed = { ...item, unread, unreadFrom, readThrough };
    if (snooze) snoozed.push({ ...placed, snooze });
    else items.push(placed);
  };

  // Event items: one per issue.
  const byIssue = new Map<string, StoredEvent[]>();
  for (const event of events) {
    byIssue.set(event.issueKey, [
      ...(byIssue.get(event.issueKey) ?? []),
      event,
    ]);
  }
  for (const [key, list] of byIssue) {
    const issue = issues.get(key);
    if (!issue) continue;
    // Only what happened since the user last acted on it, or cleared it.
    const ownLast = Math.max(
      0,
      ...list.filter((e) => e.type === 'self').map((e) => e.at),
    );
    const floor = Math.max(
      ownLast,
      states.get(`issue:${key}`)?.clearedThrough ?? 0,
    );
    const others = list
      .filter((e): e is InboxEvent => e.type !== 'self' && e.at > floor)
      .sort((a, b) => a.at - b.at);
    if (others.length === 0) continue;
    const headline = [...others].sort(
      (a, b) => STRENGTH[a.type] - STRENGTH[b.type] || b.at - a.at,
    )[0];
    place(
      {
        id: `issue:${key}`,
        group: GROUP_OF[headline.type],
        issue: toIssue(issue),
        headline,
        events: others,
        at: headline.at,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      others[others.length - 1].at,
      others,
    );
  }

  // Checks on assigned issues.
  for (const { issue, raw } of input.assigned) {
    const kind = statusKind(issue.status);
    const check = (
      rule: InboxCheck['rule'],
      details: Omit<InboxCheck, 'rule'>,
    ) =>
      place(
        {
          id: `check:${rule}:${issue.key}`,
          group: 'check',
          issue: toIssue(issue),
          events: [],
          check: { rule, ...details },
          // Quiet since, or last changed: a new time means the check arose
          // again, so it comes back unread even after being cleared.
          at: issue.updatedAt,
          unread: false,
          unreadFrom: 0,
          readThrough: 0,
        },
        issue.updatedAt,
        [],
      );
    const quietDays = Math.floor((now - issue.updatedAt) / DAY);
    if (
      issue.status.category === 'indeterminate' &&
      quietDays >= RULES.staleDays
    ) {
      check('stale', { days: quietDays });
    }
    if (input.testStepsField && kind === 'inReview') {
      const fields = (raw as { fields?: Record<string, unknown> }).fields ?? {};
      if (isEmptyField(fields[input.testStepsField])) {
        check('noTestSteps', { status: issue.status.name });
      }
    }
  }

  // Working days with too little time logged (only days whose week is synced).
  for (const day of pastWorkingDays(now, RULES.loggedDaysBack)) {
    if (!input.syncedDays.has(day)) continue;
    const from = dayStart(day);
    const seconds = input.worklogs
      .filter((w) => w.startedAt >= from && w.startedAt < from + DAY)
      .reduce((sum, w) => sum + w.seconds, 0);
    if (seconds >= RULES.minDailySeconds) continue;
    // End of that working day: a real time, so read and unread compare as
    // for event items, and stable, so the day stays read or cleared.
    const at = from + 18 * 3600 * 1000;
    place(
      {
        id: `check:underLogged:${day}`,
        group: 'check',
        events: [],
        check: { rule: 'underLogged', day, seconds },
        at,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      at,
      [],
    );
  }

  items.sort((a, b) => b.at - a.at);
  snoozed.sort(
    (a, b) => (a.snooze?.until ?? Infinity) - (b.snooze?.until ?? Infinity),
  );

  const midnight = dayStart(isoDate(new Date(now)));
  const clearedToday: ClearedItem[] = [...states.values()]
    .filter(
      (s) => s.clearedAt !== null && s.clearedAt >= midnight && s.clearedHow,
    )
    .map((s) => ({
      id: s.itemId,
      label: s.clearedLabel ?? '',
      text: s.clearedText ?? '',
      how: s.clearedHow as ClearedItem['how'],
      at: s.clearedAt as number,
    }))
    .sort((a, b) => b.at - a.at);

  return { items, snoozed, clearedToday, signatures, labels };
}
