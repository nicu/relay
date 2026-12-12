// Stored changes decided again (docs/rules.md › Saving: stored changes):
// what differs from the stored levels, and what that moves in Inbox. Writes
// levels only: never notifies, drafts or re-runs side effects.

import type { SaveImpact } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import type { Level } from '../../shared/rules/run';
import { buildInbox, type BuiltInbox, type InboxInputs } from '../data/inbox';
import type { StoredEvent } from '../db/inbox';
import type { EventLevel, RulesRepository } from '../db/rules';
import { classifyEvents } from './engine';
import { subjectsOf, type Gather, type Snapshot } from './gather';

const NO_IMPACT: SaveImpact = {
  comesIn: 0,
  leaves: 0,
  comesInKeys: [],
  leavesKeys: [],
};

/** The decisions that differ from what `stored` says of each event. */
const changedLevels = (
  decided: Map<string, { level: Level; ruleIds: string[] }>,
  stored: (eventId: string) => Level | undefined,
): EventLevel[] =>
  [...decided]
    .filter(([id, d]) => stored(id) !== d.level)
    .map(([eventId, d]) => ({ eventId, ...d }));

/** Issues with an issue item in Inbox, live or snoozed. */
const itemKeys = (built: BuiltInbox) =>
  new Set(
    [...built.items, ...built.snoozed].flatMap((item) =>
      item.id.startsWith('issue:') && item.issue ? [item.issue.key] : [],
    ),
  );

/**
 * What the changes move in Inbox. Done and Not mine hold: an item's events
 * up to its clearing never show again, whatever their level.
 */
function inboxImpact(inputs: InboxInputs, changes: EventLevel[]): SaveImpact {
  const after = new Map(inputs.levels);
  for (const change of changes) after.set(change.eventId, change);
  const before = itemKeys(buildInbox(inputs));
  const later = itemKeys(buildInbox({ ...inputs, levels: after }));
  const comesInKeys = [...later].filter((key) => !before.has(key));
  const leavesKeys = [...before].filter((key) => !later.has(key));
  return {
    comesIn: comesInKeys.length,
    leaves: leavesKeys.length,
    comesInKeys,
    leavesKeys,
  };
}

export interface ResortDeps {
  rules: RulesRepository;
  /** The user's account id, when connected. */
  me: () => string | null;
  now: () => number;
}

export function createResort(deps: ResortDeps, gather: Gather) {
  const { rules: repo, now } = deps;
  const { snapshot, work } = gather;

  /** The stored events' levels under `rules`, without side effects. */
  const classify = (
    rules: Rule[],
    me: string,
    events: StoredEvent[],
    snap: Snapshot,
  ) =>
    classifyEvents({
      rules,
      me,
      now: now(),
      work: work(),
      events: subjectsOf(events, snap.facts),
    });

  /** Events stored before rules existed (or missed): decided silently. */
  const backfill = (given?: Snapshot) => {
    const me = deps.me();
    if (!me) return;
    // Usually every event has its level: then no snapshot is built.
    const undecided = repo.undecided();
    if (undecided.size === 0) return;
    const snap = given ?? snapshot();
    const unknown = snap.all.filter((e) => undecided.has(e.id));
    if (unknown.length === 0) return;
    const decided = classify(repo.list(), me, unknown, snap);
    // Events whose issue isn't stored are hidden, so they aren't retried.
    repo.setLevels(
      unknown.map((e) => ({
        eventId: e.id,
        ...(decided.get(e.id) ?? { level: 'hidden' as const, ruleIds: [] }),
      })),
      now(),
    );
  };

  /** The user's own stored events decided again (the ownChange upgrade). */
  const redecideOwn = (me: string) => {
    const snap = snapshot();
    const own = snap.all.filter((e) => e.self);
    const decided = classify(repo.list(), me, own, snap);
    const current = repo.levels();
    const changes = changedLevels(decided, (id) => current.get(id)?.level);
    if (changes.length > 0) repo.setLevels(changes, now());
  };

  /**
   * Every stored change (the keep window, and every event of an item still
   * in Inbox) decided again with `rules` (absent: as saved), compared with
   * its stored level: what a rule now sends to Inbox comes in; what no rule
   * sends there any more (turned off, edited, deleted, or hidden or cleared
   * by one) leaves. `impact` is what that moves in Inbox; nothing moves until
   * the user applies it. `skip`: issues left as they are (unticked in
   * Re-check Inbox): their events keep their levels.
   */
  const resortPlan = (
    rules: Rule[] = repo.list(),
    skip: readonly string[] = [],
  ): { changes: EventLevel[]; impact: SaveImpact } => {
    const me = deps.me();
    if (!me) return { changes: [], impact: NO_IMPACT };
    const current = repo.levels();
    const snap = snapshot();
    const skipped = new Set(
      snap.all.filter((e) => skip.includes(e.issueKey)).map((e) => e.id),
    );
    const changes = changedLevels(
      classify(rules, me, snap.all, snap),
      (id) => current.get(id)?.level ?? 'hidden',
    ).filter((change) => !skipped.has(change.eventId));
    if (changes.length === 0) return { changes, impact: NO_IMPACT };
    return { changes, impact: inboxImpact(gather.inboxInputs(), changes) };
  };

  const resort = (skip?: readonly string[]) => {
    const { changes } = resortPlan(undefined, skip);
    if (changes.length > 0) repo.setLevels(changes, now());
  };

  return { backfill, redecideOwn, resortPlan, resort };
}
