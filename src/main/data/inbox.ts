// Builds the inbox from stored events and their levels, rule
// matches, Jira asks and local item state. Pure and deterministic: the same
// inputs always give the same list. Rules decide what is in it
// (docs/rules.md); this only arranges what they decided.

import { dayStart, isoDate, workingDaysBetween } from '../../shared/calendar';
import {
  captureItemId,
  captureSummary,
  type Capture,
} from '../../shared/capture';
import {
  eventLevel,
  type ClearedItem,
  type Inbox,
  type InboxCheck,
  type InboxEvent,
  type InboxEventType,
  type InboxGroup,
  type InboxIssue,
  type InboxItem,
  type InboxRule,
  type Snooze,
} from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import { checkText, eventText } from '../../shared/inbox-text';
import type { Rule } from '../../shared/rules/model';
import { STANDUP_SUBJECT } from '../../shared/standup';
import {
  askText,
  dayPlaceholders,
  fillPlaceholders,
  noChangeText,
  type PlaceholderName,
} from '../../shared/rules/text';
import type { ItemState, StoredEvent } from '../db/inbox';
import type { StoredMcpRequest } from '../db/mcp-requests';
import type { ChangeSet } from '../../shared/change-sets/model';
import { changeSetItemId } from '../../shared/change-sets/model';
import { changeSetText } from '../../shared/change-sets/text';
import type { EventLevel, RuleAsk, RuleMatch } from '../db/rules';
import type { WorkContext } from '../rules/facts';

/** Which event a row shows when an issue has several: lower is stronger. */
const STRENGTH: Record<InboxEventType, number> = {
  status: 0,
  mention: 1,
  comment: 2,
  assigned: 3,
  created: 3,
  link: 4,
  field: 5,
};

const GROUP_OF: Record<InboxEventType, InboxGroup> = {
  status: 'status',
  mention: 'comment',
  comment: 'comment',
  assigned: 'assign',
  created: 'assign',
  link: 'link',
  field: 'field',
};

export interface InboxInputs {
  events: StoredEvent[];
  levels: Map<string, EventLevel>;
  states: Map<string, ItemState>;
  /** Issues referenced by events, state-rule matches and asks. */
  issues: Map<string, Issue>;
  rules: Rule[];
  /** State and day rule matches (active ones become items). */
  matches: RuleMatch[];
  /** Jira asks not yet resolved. */
  asks: RuleAsk[];
  /** Seconds logged per ISO day, for the under-logged item's text. */
  logged: Map<string, number>;
  /** Working days and hours: the stale item's days, `{hours}` in reasons. */
  work: WorkContext;
  /** MCP clients' writes waiting for approval (pending ones only). */
  requests?: StoredMcpRequest[];
  /**
   * Captures (docs/plans/capture.md): each is an item until Done; one
   * linked to a stored issue carries it.
   */
  captures?: Capture[];
  /** Change sets waiting for review (pending ones only). */
  changeSets?: ChangeSet[];
  now: number;
}

/** Inbox as built from storage; the `inbox` query adds its `unread` count. */
export interface BuiltInbox extends Omit<Inbox, 'unread'> {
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

/**
 * The rule as an item's "Here because": its Inbox reason, else its name; a
 * state or day rule's reason with its subject's placeholders filled ("Under
 * {hours} logged" → "Under 8h logged").
 */
function inboxRule(
  rule: Rule | undefined,
  values?: Partial<Record<PlaceholderName, string>>,
): InboxRule | undefined {
  if (!rule) return undefined;
  const needs = rule.then.find((a) => a.do === 'needs_me');
  const reason =
    needs?.do === 'needs_me' && needs.reason ? needs.reason : rule.name;
  return {
    id: rule.id,
    name: rule.name,
    reason: values
      ? fillPlaceholders(reason, values).trim() || rule.name
      : reason,
  };
}

/**
 * The existing rules an import or save would replace, by name (built-ins
 * flagged), read from the stored call's rules.
 */
function replacing(
  request: StoredMcpRequest,
  rules: Rule[],
): { replaces?: string[] } {
  const { call } = request;
  if (!('mutation' in call) || call.mutation !== 'rulesImport') return {};
  const incoming = (call.params as { rules?: { id?: unknown }[] }).rules ?? [];
  const ids = new Set(incoming.map((rule) => rule.id));
  const replaces = rules
    .filter((rule) => ids.has(rule.id))
    .map((rule) => (rule.builtIn ? `${rule.name} (built-in)` : rule.name));
  return replaces.length ? { replaces } : {};
}

/** Stored events grouped by issue, with their levels. */
function eventsByIssue(
  events: StoredEvent[],
  levels: Map<string, EventLevel>,
): Map<string, InboxEvent[]> {
  const byIssue = new Map<string, InboxEvent[]>();
  for (const stored of events) {
    const event: InboxEvent = {
      ...stored,
      ...eventLevel(levels.get(stored.id)),
    };
    const list = byIssue.get(event.issueKey);
    if (list) list.push(event);
    else byIssue.set(event.issueKey, [event]);
  }
  return byIssue;
}

/**
 * One issue's item as its events give it: the events since the last one a
 * rule made clear it (the built-in: the user's own change) and since it was
 * cleared, oldest first, and the Inbox ones among them.
 */
function issueThread(
  list: InboxEvent[],
  state: ItemState | undefined,
): { shown: InboxEvent[]; needs: InboxEvent[] } {
  let clearedLast = 0;
  for (const e of list) if (e.clears) clearedLast = Math.max(clearedLast, e.at);
  const floor = Math.max(clearedLast, state?.clearedThrough ?? 0);
  const shown = list
    .filter((e) => e.at > floor && !e.clears)
    .sort((a, b) => a.at - b.at);
  return { shown, needs: shown.filter((e) => e.level === 'needs_me') };
}

/**
 * Events that must outlive the keep window: those of issue items still in
 * Inbox, live or snoozed. Inbox is not time-boxed, so an item only
 * leaves when cleared (through its signature) or the user acts on the issue;
 * pruning must never decide that. A snoozed item also keeps every event since
 * it was snoozed, which its wake condition reads.
 */
export function openItemEvents(
  input: Pick<InboxInputs, 'events' | 'levels' | 'states'>,
): Set<string> {
  const keep = new Set<string>();
  for (const [key, list] of eventsByIssue(input.events, input.levels)) {
    const state = input.states.get(`issue:${key}`);
    const { shown, needs } = issueThread(list, state);
    if (needs.length === 0) continue;
    const signature = needs[needs.length - 1].at;
    if ((state?.clearedThrough ?? -Infinity) >= signature) continue;
    for (const e of shown) keep.add(e.id);
    const snoozedAt = state?.snoozedAt;
    if (snoozedAt) for (const e of list) if (e.at > snoozedAt) keep.add(e.id);
  }
  return keep;
}

/** An ask's line: how its review ended, else what it asks. */
function askLine(ask: RuleAsk) {
  const { review, action } = ask;
  if (review?.noChange) {
    return noChangeText(
      action.do === 'assistant' ? action.skillName : '',
      ask.issueKey || undefined,
    );
  }
  if (review?.error) {
    return `${action.do === 'assistant' ? action.skillName || 'Draft' : 'Draft'} failed`;
  }
  if (review?.note && action.do === 'assistant') {
    return `${action.skillName || 'Answer'} ready`;
  }
  return askText(action);
}

export function buildInbox(input: InboxInputs): BuiltInbox {
  const { events, levels, states, issues, now } = input;
  const items: InboxItem[] = [];
  const snoozed: InboxItem[] = [];
  const signatures = new Map<string, number>();
  const labels = new Map<string, { label: string; text: string }>();
  const rulesById = new Map(input.rules.map((rule) => [rule.id, rule]));
  const ruleNames = Object.fromEntries(
    input.rules.map((rule) => [rule.id, rule.name]),
  );

  const place = (item: InboxItem, signature: number, all: InboxEvent[]) => {
    // A pending request or change set always shows: nothing but a
    // decision clears it.
    const state =
      item.request || item.changeSet ? undefined : states.get(item.id);
    signatures.set(item.id, signature);
    labels.set(item.id, {
      label:
        item.request?.clientLabel ??
        item.changeSet?.source.label ??
        item.issue?.key ??
        (item.capture ? 'Capture' : undefined) ??
        (item.ask?.review
          ? 'Assistant'
          : item.check?.rule === 'summary'
            ? 'Summary'
            : 'Worklog'),
      text: item.headline
        ? `${item.headline.actor?.name ?? ''} ${eventText(item.headline, item.issue?.type)}`.trim()
        : item.check
          ? checkText(item.check)
          : (item.request?.summary ??
            item.capture?.title ??
            (item.changeSet && changeSetText(item.changeSet)) ??
            item.ask?.text ??
            item.rule?.reason ??
            ''),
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
    // Hidden events never count as unread.
    const firstUnread = item.events.findIndex(
      (e) => e.level === 'needs_me' && e.at > readThrough,
    );
    const unreadFrom =
      item.events.length === 0
        ? Number(!unread)
        : firstUnread === -1
          ? item.events.length
          : firstUnread;
    const placed = { ...item, unread, unreadFrom, readThrough };
    if (snooze) snoozed.push({ ...placed, snooze });
    else items.push(placed);
  };

  // Event items: one per issue with a Inbox event since the user last
  // acted on it. Hidden events ride along for the activity view.
  for (const [key, list] of eventsByIssue(events, levels)) {
    const issue = issues.get(key);
    if (!issue) continue;
    const { shown, needs } = issueThread(list, states.get(`issue:${key}`));
    if (needs.length === 0) continue;
    const headline = [...needs].sort(
      (a, b) => STRENGTH[a.type] - STRENGTH[b.type] || b.at - a.at,
    )[0];
    place(
      {
        id: `issue:${key}`,
        group: GROUP_OF[headline.type],
        issue: toIssue(issue),
        headline,
        events: shown,
        rule: inboxRule(rulesById.get(headline.ruleIds?.[0] ?? '')),
        at: headline.at,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      needs[needs.length - 1].at,
      list,
    );
  }

  // State and day rules: one item per rule and subject while it holds. A
  // summary rule: one item per rule, its last slot's issues.
  for (const match of input.matches) {
    if (!match.active) continue;
    const rule = rulesById.get(match.ruleId);
    // A standup rule's slot: the day's standup notes (docs/plans/standup.md).
    if (match.subject.startsWith(STANDUP_SUBJECT)) {
      if (!rule?.enabled || !rule.then.some((a) => a.do === 'standup')) {
        continue;
      }
      place(
        {
          id: `rule:${rule.id}:${match.subject}`,
          group: 'check',
          events: [],
          check: {
            rule: 'standup',
            day: match.subject.slice(STANDUP_SUBJECT.length),
          },
          rule: inboxRule(rule),
          at: match.since,
          unread: false,
          unreadFrom: 0,
          readThrough: 0,
        },
        match.since,
        [],
      );
      continue;
    }
    if (!rule?.enabled || !rule.then.some((a) => a.do === 'needs_me')) {
      continue;
    }
    const kind = rule.when.kind;
    if (kind === 'change' || (kind === 'summary') !== !!match.keys) continue;
    const issue = kind === 'state' ? issues.get(match.subject) : undefined;
    if (kind === 'state' && !issue) continue;
    let check: InboxCheck | undefined;
    if (match.keys) {
      check = { rule: 'summary', keys: match.keys };
    } else if (
      (rule.builtIn === 'stale' || rule.builtIn === 'quiet') &&
      issue
    ) {
      // No update for N working days: how many, whichever built-in says so.
      check = {
        rule: 'stale',
        days: Math.floor(
          workingDaysBetween(issue.updatedAt, now, input.work.calendar),
        ),
      };
    } else if (rule.builtIn === 'underLogged') {
      check = {
        rule: 'underLogged',
        day: match.subject,
        seconds: input.logged.get(match.subject) ?? 0,
      };
    }
    place(
      {
        id: `rule:${rule.id}:${match.subject}`,
        group: 'check',
        issue: issue ? toIssue(issue) : undefined,
        events: [],
        check,
        rule: inboxRule(
          rule,
          kind === 'day'
            ? dayPlaceholders(
                rule,
                match.subject,
                input.logged.get(match.subject) ?? 0,
                input.work.hoursPerDay,
              )
            : kind === 'state' && issue
              ? {
                  key: issue.key,
                  title: issue.summary,
                  status: issue.status.name,
                }
              : {
                  count: String(match.keys?.length ?? 0),
                  keys: (match.keys ?? []).join(', '),
                },
        ),
        at: match.since,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      match.since,
      [],
    );
  }

  // Jira changes a rule wants, and Assistant drafts it asked for, waiting
  // for the user. A general conversation's draft has no issue.
  for (const ask of input.asks) {
    if (ask.resolvedAt !== null) continue;
    const issue = issues.get(ask.issueKey);
    const { review } = ask;
    if (!issue && !review) continue;
    place(
      {
        id: ask.id,
        group: 'ask',
        ...(issue ? { issue: toIssue(issue) } : {}),
        events: [],
        rule: inboxRule(rulesById.get(ask.ruleId)),
        ask: {
          id: ask.id,
          text: askLine(ask),
          target:
            ask.action.do === 'transition' ? ask.action.to?.name : undefined,
          ...(review
            ? {
                review: {
                  conversationId: review.conversationId,
                  ...(ask.issueKey ? { issueKey: ask.issueKey } : {}),
                  ...(review.title ? { title: review.title } : {}),
                  ...(review.error ? { error: review.error } : {}),
                },
              }
            : {}),
        },
        at: ask.createdAt,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      ask.createdAt,
      [],
    );
  }

  // MCP clients' writes waiting for the user ("Asks first").
  for (const request of input.requests ?? []) {
    if (request.status !== 'pending') continue;
    place(
      {
        id: `request:${request.id}`,
        group: 'ask',
        events: [],
        request: {
          id: request.id,
          clientLabel: request.clientLabel,
          tool: request.tool,
          summary: request.summary,
          args: request.args,
          ...replacing(request, input.rules),
        },
        at: request.createdAt,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      request.createdAt,
      [],
    );
  }

  // Fragments the user sent to Relay, until Done (docs/plans/capture.md).
  for (const capture of input.captures ?? []) {
    const issue = capture.issueKey ? issues.get(capture.issueKey) : undefined;
    place(
      {
        id: captureItemId(capture.id),
        group: 'capture',
        ...(issue ? { issue: toIssue(issue) } : {}),
        events: [],
        capture: captureSummary(capture),
        at: capture.createdAt,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      capture.createdAt,
      [],
    );
  }

  // Change sets proposed for review (docs/plans/change-sets.md).
  for (const set of input.changeSets ?? []) {
    if (set.status !== 'pending') continue;
    const issue = set.source.issueKey
      ? issues.get(set.source.issueKey)
      : undefined;
    place(
      {
        id: changeSetItemId(set.id),
        group: 'ask',
        ...(issue ? { issue: toIssue(issue) } : {}),
        events: [],
        changeSet: set,
        at: set.createdAt,
        unread: false,
        unreadFrom: 0,
        readThrough: 0,
      },
      set.createdAt,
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
      type: s.clearedLabel ? issues.get(s.clearedLabel)?.type : undefined,
      text: s.clearedText ?? '',
      how: s.clearedHow as ClearedItem['how'],
      at: s.clearedAt as number,
    }))
    .sort((a, b) => b.at - a.at);

  return { ruleNames, items, snoozed, clearedToday, signatures, labels };
}
