// Writes what a run decided: levels, matches, item state, asks and its log,
// in one transaction. The engine only says what; this is where it lands.

import { eventActor, eventText } from '../../shared/inbox-text';
import type { RunResult } from '../../shared/rules/run';
import { transaction, type Database } from '../db/database';
import { emptyState, type InboxRepository, type ItemState } from '../db/inbox';
import type { RuleAsk, RulesRepository } from '../db/rules';
import type { AssistantRequest, Effect, PendingNotification } from './effects';
import type { EventSubject } from './gather';

/**
 * An ask id without the run time state-rule ask ids carry, so the same ask
 * from another run compares equal.
 */
const stableAskId = (id: string) => id.replace(/:\d{13}(?=(:\d+)?$)/, '');

/**
 * The run's asks not stored yet. An id already stored (even resolved) isn't
 * new, nor is one an open ask already makes (state-rule ask ids carry the run
 * time, so they're compared without it).
 */
function newAsks(rules: RulesRepository, fresh: RuleAsk[]): RuleAsk[] {
  if (fresh.length === 0) return [];
  const open = new Set(rules.openAsks().map((a) => stableAskId(a.id)));
  const added = new Map<string, RuleAsk>();
  for (const ask of fresh) {
    const key = stableAskId(ask.id);
    if (open.has(key) || added.has(key) || rules.ask(ask.id)) continue;
    added.set(key, ask);
  }
  return [...added.values()];
}

/** The item's state, kept in `states` so a run's later effects build on it. */
function stateOf(states: Map<string, ItemState>, itemId: string) {
  const state = states.get(itemId) ?? emptyState(itemId);
  states.set(itemId, state);
  return state;
}

export interface ApplyDeps {
  db: Database;
  rules: RulesRepository;
  inbox: InboxRepository;
}

/** Writes a run's effects and log; returns the notifications and drafts it wants. */
export function applyEffects(
  { db, rules, inbox }: ApplyDeps,
  result: RunResult,
  effects: Effect[],
) {
  const at = result.at;
  const pending: PendingNotification[] = [];
  const drafts: AssistantRequest[] = [];
  transaction(db, () => {
    const levels = effects.flatMap((e) =>
      e.kind === 'level'
        ? [{ eventId: e.eventId, level: e.level, ruleIds: e.ruleIds }]
        : [],
    );
    if (levels.length > 0) rules.setLevels(levels, at);
    // Only the items the run snoozes or marks read.
    const states = inbox.states(
      effects.flatMap((e) =>
        e.kind === 'snooze' || e.kind === 'markRead' ? [e.itemId] : [],
      ),
    );
    const runId = rules.logRun(result);
    const hits = [];
    const asks: RuleAsk[] = [];
    for (const effect of effects) {
      switch (effect.kind) {
        case 'holds':
          rules.syncMatches(effect.ruleId, effect.subjects, at);
          break;
        case 'summary':
          rules.syncSummary(effect.ruleId, effect.slot, effect.keys, at);
          break;
        case 'standup':
          rules.holdStandup(effect.ruleId, effect.date, at);
          break;
        case 'notify':
          pending.push({
            title: effect.title,
            body: effect.body,
            issueKey: effect.issueKey,
            eventId: effect.eventId,
            ruleId: effect.ruleId,
          });
          break;
        case 'snooze': {
          const state = stateOf(states, effect.itemId);
          state.snoozedAt = at;
          state.snoozeUntil = effect.until;
          state.snoozeCondition = null;
          inbox.saveState(state);
          break;
        }
        case 'markRead': {
          const state = stateOf(states, effect.itemId);
          state.readThrough = Math.max(state.readThrough ?? 0, effect.through);
          inbox.saveState(state);
          break;
        }
        case 'ask':
          asks.push(effect.ask);
          break;
        case 'assistant':
          drafts.push(effect.request);
          break;
        case 'hit':
          hits.push({
            ruleId: effect.ruleId,
            subject: effect.subject,
            eventId: effect.eventId ?? null,
            at,
          });
          break;
      }
    }
    if (hits.length > 0) rules.addHits(hits, runId);
    // A state rule asks again when its match was lost (Clear data, an ask
    // kept without its check): an open ask for it stands.
    for (const ask of newAsks(rules, asks)) rules.addAsk(ask);
  });
  return { pending, drafts };
}

/**
 * Notify for Inbox items: a new event that reaches Inbox notifies, as its
 * Inbox row reads, unless a rule's Notify already does.
 */
export function inboxNotifications(
  effects: Effect[],
  events: EventSubject[],
  pending: PendingNotification[],
) {
  const notified = new Set(pending.map((n) => n.eventId));
  return effects.flatMap((effect): PendingNotification[] => {
    if (effect.kind !== 'level' || effect.level !== 'needs_me') return [];
    if (notified.has(effect.eventId)) return [];
    const subject = events.find((s) => s.event.id === effect.eventId);
    if (!subject) return [];
    const { event, issue } = subject;
    return [
      {
        title: `${issue.key} ${issue.summary}`,
        body: `${eventActor(event)} ${eventText(event, issue.issueType)}`,
        issueKey: issue.key,
        eventId: event.id,
        ruleId: effect.ruleIds[0] ?? '',
      },
    ];
  });
}
