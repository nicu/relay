// One run of the rules, from anywhere: gathers its subjects, runs the engine,
// applies what it decided and announces it. A dry run stops after deciding.

import type { RunResult, RunSource, RunTrigger } from '../../shared/rules/run';
import type { Preferences } from '../../shared/settings';
import type { StoredEvent } from '../db/inbox';
import { applyEffects, inboxNotifications, type ApplyDeps } from './apply';
import type { AssistantRequest, Effect, PendingNotification } from './effects';
import { runRules } from './engine';
import {
  subjectsOf,
  type EventSubject,
  type Gather,
  type Snapshot,
} from './gather';

export interface RunRequest {
  trigger: RunTrigger;
  source: RunSource;
  dryRun: boolean;
  events?: StoredEvent[];
  issueKeys?: string[];
  only?: string[];
  snap?: Snapshot;
  /** Applies effects but shows no notifications (a re-sync after Clear data). */
  quiet?: boolean;
  /**
   * Events reaching Inbox notify (Notify for: Inbox items); not on a first
   * sync, where every waiting item is new to the app, not to the user.
   */
  notifyInbox?: boolean;
  /** Ask the Assistant is skipped with this reason (a first sync). */
  noDrafts?: string;
}

export interface RunnerDeps extends ApplyDeps {
  /** The user's account id, when connected. */
  me: () => string | null;
  preferences: () => Pick<Preferences, 'notifyFor'>;
  /** Shows a batch of notifications (one per run at most). */
  notify: (batch: PendingNotification[]) => void;
  now: () => number;
}

export function createRunner(deps: RunnerDeps, gather: Gather) {
  const { rules: repo, inbox, now } = deps;
  const { snapshot, work } = gather;
  /** Starts Ask the Assistant runs (features/rules: `assistant.runRecipe`). */
  let startDrafts: (requests: AssistantRequest[]) => void = () => undefined;

  /** Shows what a run wants shown, and starts its drafts. */
  const announce = (
    request: RunRequest,
    effects: Effect[],
    events: EventSubject[],
    pending: PendingNotification[],
    drafts: AssistantRequest[],
  ) => {
    // Queued once the run is stored; each lands in its conversation.
    if (drafts.length > 0) startDrafts(drafts);
    if (request.notifyInbox && deps.preferences().notifyFor === 'inbox') {
      pending.push(...inboxNotifications(effects, events, pending));
    }
    if (pending.length > 0 && !request.quiet) deps.notify(pending);
  };

  const run = (input: RunRequest): RunResult | null => {
    const me = deps.me();
    if (!me) return null;
    const { facts } = input.snap ?? snapshot();
    const involved = gather.involvedKeys();
    const events = subjectsOf(input.events ?? [], facts);
    const keys = input.issueKeys ? new Set(input.issueKeys) : null;
    const issues = [...facts.values()].filter(
      (i) => involved.has(i.key) && (!keys || keys.has(i.key)),
    );
    const { result, effects } = runRules({
      trigger: input.trigger,
      source: input.source,
      dryRun: input.dryRun,
      now: now(),
      me,
      work: work(),
      rules: repo.list(),
      only: input.only,
      events,
      issues,
      days: keys ? [] : gather.dayInputs().days,
      holding: gather.holding(),
      noDrafts: input.noDrafts,
    });
    if (input.dryRun) return result;
    // A run over part of the issues doesn't know what else still holds.
    const applied = keys
      ? effects.filter((e) => e.kind !== 'holds' && e.kind !== 'summary')
      : effects;
    const { pending, drafts } = applyEffects(deps, result, applied);
    announce(input, applied, events, pending, drafts);
    return result;
  };

  /**
   * State and day rules re-checked after an edit, without side effects:
   * what holds now shows in Inbox, and counts as already holding, so an
   * edit never notifies. Summary rules wait for their slot.
   */
  const recheckState = () => {
    const me = deps.me();
    if (!me) return;
    const facts = gather.scope(inbox.events());
    const { days } = gather.dayInputs();
    // Applied, so `holds` comes back, but only `holds` is used.
    const { effects } = runRules({
      trigger: 'sync',
      source: 'editor',
      dryRun: false,
      now: now(),
      me,
      work: work(),
      rules: repo.list(),
      events: [],
      issues: [...facts.values()],
      days,
      holding: gather.holding(),
    });
    // Rules turned off, deleted or no longer state or day rules hold for
    // nothing; a summary's item stays until its next slot.
    const ran = new Set(
      repo
        .list()
        .filter((r) => r.enabled && r.when.kind === 'summary')
        .map((r) => r.id),
    );
    for (const effect of effects) {
      if (effect.kind !== 'holds') continue;
      ran.add(effect.ruleId);
      repo.syncMatches(effect.ruleId, effect.subjects, now());
    }
    for (const match of repo.matches()) {
      if (match.active && !ran.has(match.ruleId)) {
        repo.syncMatches(match.ruleId, [], now());
      }
    }
  };

  return {
    run,
    recheckState,
    /** Who starts Ask the Assistant runs (features/rules). */
    onDrafts(start: (requests: AssistantRequest[]) => void) {
      startDrafts = start;
    },
  };
}
