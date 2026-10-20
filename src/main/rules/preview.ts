// The pure parts of a dry run shown as Inbox (docs/rules.md → Dry run):
// what the stored levels, matches and asks would become, and how the inbox
// they give differs from today's. The service gathers the inputs.

import type { InboxItem } from '../../shared/data/inbox';
import type { Rule } from '../../shared/rules/model';
import { stableAskId, type PreviewChange } from '../../shared/rules/preview';
import type {
  Level,
  RuleOutcome,
  RunResult,
  SubjectResult,
} from '../../shared/rules/run';
import type { BuiltInbox } from '../data/inbox';
import type { StoredEvent } from '../db/inbox';
import type { EventLevel, RuleAsk, RuleMatch } from '../db/rules';

/** A rule's decision for one event. */
export interface Decision {
  level: Level;
  ruleIds: string[];
}

/**
 * The rules a preview runs (the ones asked for, or all, that the engine
 * actually runs: enabled, no problem) and every rule the engine runs.
 */
export function previewScope(rules: Rule[], ruleIds?: string[]) {
  const running = new Set(
    rules.filter((r) => r.enabled && !r.problem).map((r) => r.id),
  );
  const run = ruleIds
    ? new Set(ruleIds.filter((id) => running.has(id)))
    : running;
  return { run, running };
}

const unique = (ids: string[]) => [...new Set(ids)];
const HIDDEN: Decision = { level: 'hidden', ruleIds: [] };
const same = (a: Decision, b: Decision) =>
  a.level === b.level &&
  a.ruleIds.length === b.ruleIds.length &&
  a.ruleIds.every((id) => b.ruleIds.includes(id));

/**
 * Each event's level if the run's decisions were stored.
 *
 * `full` is every running event rule in list order, as a sync decides (so an
 * earlier rule's stop still blocks a run rule); `without` is the same with the
 * run's rules left out (null: no other rule, everything hidden). An event
 * changes only when the run's rules are involved: they decided its stored
 * level, or they make `full` differ from `without`. Otherwise it keeps its
 * stored level. Inbox set by rules that don't run (off, broken, deleted)
 * stays.
 */
export function wouldBeLevels(input: {
  events: StoredEvent[];
  stored: Map<string, EventLevel>;
  full: Map<string, Decision>;
  without: Map<string, Decision> | null;
  run: Set<string>;
  running: Set<string>;
}): Map<string, EventLevel> {
  const { stored, run, running } = input;
  const levels = new Map(stored);
  for (const event of input.events) {
    const now = input.full.get(event.id);
    if (!now) continue;
    const before = stored.get(event.id);
    const base = input.without?.get(event.id) ?? HIDDEN;
    const involved =
      (before?.ruleIds ?? []).some((id) => run.has(id)) || !same(now, base);
    if (!involved) continue;
    const skipped = (before?.ruleIds ?? []).filter((id) => !running.has(id));
    const skippedNeeds = before?.level === 'needs_me' ? skipped : [];
    if (skippedNeeds.length > 0 || now.level === 'needs_me') {
      levels.set(event.id, {
        eventId: event.id,
        level: 'needs_me',
        ruleIds: unique([
          ...skippedNeeds,
          ...(now.level === 'needs_me' ? now.ruleIds : []),
        ]),
      });
    } else {
      // Hidden, or clearing its item: as the run decides.
      levels.set(event.id, {
        eventId: event.id,
        level: now.level,
        ruleIds: unique([
          ...(before?.level === now.level ? skipped : []),
          ...now.ruleIds,
        ]),
      });
    }
  }
  return levels;
}

/**
 * Active matches if the run's state rules held for what they hold now:
 * rules outside the run (other rules, and ones the engine skips) keep theirs;
 * a subject already held keeps its since.
 */
export function wouldBeMatches(
  active: RuleMatch[],
  holds: { ruleId: string; subjects: string[] }[],
  run: Set<string>,
  now: number,
): RuleMatch[] {
  const since = new Map(
    active.map((m) => [`${m.ruleId}\u0000${m.subject}`, m.since]),
  );
  const kept = active.filter((m) => !run.has(m.ruleId));
  const fresh = holds
    .filter((h) => run.has(h.ruleId))
    .flatMap((h) =>
      h.subjects.map((subject) => ({
        ruleId: h.ruleId,
        subject,
        since: since.get(`${h.ruleId}\u0000${subject}`) ?? now,
        active: true,
      })),
    );
  return [...kept, ...fresh];
}

/**
 * The run's asks not stored yet. An id already stored (even resolved) isn't
 * new, nor is one an open ask already makes (state-rule ask ids carry the run
 * time, so they're compared without it).
 */
export function newAsks(all: RuleAsk[], fresh: RuleAsk[]): RuleAsk[] {
  const known = new Set(all.map((a) => a.id));
  const open = new Set(
    all.filter((a) => a.resolvedAt === null).map((a) => stableAskId(a.id)),
  );
  const added = new Map<string, RuleAsk>();
  for (const ask of fresh) {
    const key = stableAskId(ask.id);
    if (known.has(ask.id) || open.has(key) || added.has(key)) continue;
    added.set(key, ask);
  }
  return [...added.values()];
}

export interface PreviewDiffEntry {
  item: InboxItem;
  change: PreviewChange;
}

/**
 * What would change in Inbox: items that would enter (asks apart) and
 * items that would leave. Snoozed items count as present on both sides.
 */
export function diffInboxes(
  today: Pick<BuiltInbox, 'items' | 'snoozed'>,
  would: Pick<BuiltInbox, 'items' | 'snoozed'>,
): PreviewDiffEntry[] {
  const present = (inbox: Pick<BuiltInbox, 'items' | 'snoozed'>) =>
    new Set([...inbox.items, ...inbox.snoozed].map((item) => item.id));
  const before = present(today);
  const after = present(would);
  const entries: PreviewDiffEntry[] = [];
  for (const item of would.items) {
    if (before.has(item.id)) continue;
    entries.push({ item, change: item.group === 'ask' ? 'asks' : 'enters' });
  }
  for (const item of today.items) {
    if (!after.has(item.id)) entries.push({ item, change: 'leaves' });
  }
  return entries;
}

const PAST_EVENT = 'Already happened, no notification';
const NOT_FROM_PREVIEW = 'Applying a dry run doesn’t do this';
const PAST_DRAFT = 'Already happened; only a new change drafts';

/**
 * Actions as applying the preview would treat them: past events never
 * notify or draft again, and nothing is notified, drafted, snoozed or
 * marked read.
 */
export function markPreviewActions(outcome: RuleOutcome, pastEvent: boolean) {
  for (const action of outcome.actions) {
    if (action.status === 'skipped') continue;
    if (action.do === 'notify') {
      action.status = 'skipped';
      action.reason = pastEvent ? PAST_EVENT : NOT_FROM_PREVIEW;
    } else if (action.do === 'assistant') {
      // Only a new match drafts (the dry run's "Would draft" lists them).
      action.status = 'skipped';
      action.reason = pastEvent ? PAST_DRAFT : NOT_FROM_PREVIEW;
    } else if (action.do === 'snooze' || action.do === 'mark_read') {
      action.status = 'skipped';
      action.reason = NOT_FROM_PREVIEW;
    }
  }
}

/**
 * The run's result over just these subjects, as applying would treat their
 * actions (marked in place), with the summary counted again.
 */
export function previewResult(
  result: RunResult,
  subjects: SubjectResult[],
): RunResult {
  for (const s of subjects) {
    for (const outcome of s.rules) markPreviewActions(outcome, !!s.eventId);
  }
  const outcomes = subjects.flatMap((s) => s.rules);
  const actions = outcomes.flatMap((o) => o.actions);
  const done = actions.filter((a) => a.status !== 'skipped').length;
  return {
    ...result,
    subjects,
    summary: {
      subjects: subjects.length,
      matched: outcomes.filter((o) => o.matched).length,
      actions: done,
      skipped: actions.length - done,
    },
  };
}
