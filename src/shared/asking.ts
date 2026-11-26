// Whether a change waits for the user's OK (docs/security.md › Access):
// it follows the change, not the tool's name. One pure decision for an MCP
// client, the Assistant and a plugin alike.

import { EFFECT_ASKS, type Effect } from './access';

/** More targets than this in one call ask, whatever the change. */
export const MANY_TARGETS = 3;

/** A change as asking sees it. */
export interface ChangeToAsk {
  /** What it does (`shared/access.ts`). */
  effect: Effect;
  /** How many things it touches at once (issues, items); one by default. */
  targets?: number;
  /**
   * It only touches what this run made itself and Jira hasn't got yet (a
   * comment or worklog it added, still in the outbox).
   */
  ownedByRun?: boolean;
}

/**
 * Whether a change waits in the review while "Ask before changes" is on:
 * - off: nothing asks;
 * - many targets at once ask, whatever the change;
 * - what the run made itself and Jira hasn't got yet it may change or
 *   remove without asking;
 * - otherwise by its effect (`EFFECT_ASKS`): what exists in Jira, the
 *   user's setup, an action outside Relay ask; reads, drafts and Relay's
 *   own state don't.
 */
export function shouldAsk(change: ChangeToAsk, askBeforeChanges: boolean) {
  if (!askBeforeChanges) return false;
  if ((change.targets ?? 1) > MANY_TARGETS) return true;
  if (change.ownedByRun) return false;
  return EFFECT_ASKS[change.effect];
}

/**
 * What each run (an MCP client, the Assistant) made itself, by `kind:id`
 * (`comment:10042`, `worklog:2001`): asked of by `shouldAsk`'s
 * `ownedByRun`, together with whether Jira has it yet.
 */
export function createRunMade() {
  const made = new Map<string, Set<string>>();
  /** A change waiting in the review: what it makes once approved, and whose. */
  const awaited = new Map<
    string,
    { run: string; thing: () => string | undefined }
  >();
  const add = (run: string, thing: string) => {
    const things = made.get(run) ?? new Set<string>();
    things.add(thing);
    made.set(run, things);
  };
  return {
    add,
    has: (run: string, thing: string) => !!made.get(run)?.has(thing),
    /** A request `id` that will make something once the user approves it. */
    expect(id: string, run: string, thing: () => string | undefined) {
      awaited.set(id, { run, thing });
    },
    /** The user approved request `id`: what it made is its run's. */
    approved(id: string) {
      const waiting = awaited.get(id);
      awaited.delete(id);
      const thing = waiting?.thing();
      if (waiting && thing) add(waiting.run, thing);
    },
  };
}

export type RunMade = ReturnType<typeof createRunMade>;
