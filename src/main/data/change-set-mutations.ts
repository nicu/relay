// Change sets' writes (docs/plans/change-sets.md). Applying one runs each
// operation as its own mutation (the outbox for Jira, drafts held locally)
// and marks the set applied with how each went; recorded, it is one undo
// step made of the operations' own plans, which also puts the set back
// waiting, its review open again. Dismissing is local only and undoable. `changes.apply`
// (data/change-sets.ts) resolves operations to the calls applied here.

import type {
  ChangeSet,
  ChangeSetOutcome,
} from '../../shared/change-sets/model';
import { changesCount } from '../../shared/change-sets/text';
import type {
  ChangeSetCall,
  MutationParams,
} from '../../shared/data/mutations';
import type { ChangeSetRepository } from '../db/change-sets';
import type { MutationImpl, Mutations } from './mutations';
import { combinePlans, type UndoPlan } from './undo';
import { errorMessage } from '../../shared/errors';

export type ChangeSetMutations = {
  changeSetDismiss: MutationImpl<MutationParams<'changeSetDismiss'>>;
  changeSetApply: MutationImpl<MutationParams<'changeSetApply'>>;
};

export function createChangeSetMutations(deps: {
  changeSets: ChangeSetRepository;
  /** The composed mutations (late-bound: they include these). */
  mutations: () => Mutations;
  now?: () => number;
}): ChangeSetMutations {
  const { changeSets } = deps;
  const now = deps.now ?? Date.now;

  /** The set if it still waits; otherwise a sentence the UI can show. */
  const waiting = (id: string) => {
    const set = changeSets.get(id);
    if (!set) throw new Error('These changes no longer exist.');
    if (set.status !== 'pending') {
      throw new Error(`These changes were already ${set.status}.`);
    }
    return set;
  };

  const impl = (call: ChangeSetCall) =>
    deps.mutations()[call.mutation] as MutationImpl<unknown>;

  /**
   * A draft made by an operation: not undoable on its own (a new issue
   * never is), so here its undo discards it and its redo makes it again.
   */
  const draftPlan = (call: ChangeSetCall): UndoPlan | null => {
    if (call.mutation !== 'issueCreate' || !call.draftKey) return null;
    const key = call.draftKey;
    return {
      label: `Make draft ${key}`,
      done: `Made draft ${key}`,
      capture: () => () =>
        deps.mutations().issueDraftDiscard.run({ keys: [key] }),
      apply: () => impl(call).run(call.params),
    };
  };

  /** The outcome so far: what resolving refused. */
  const startOutcome = (
    refused: MutationParams<'changeSetApply'>['refused'],
  ): ChangeSetOutcome => ({
    applied: [],
    unchanged: [],
    refused: [...refused],
    created: {},
  });

  const done = (call: ChangeSetCall, outcome: ChangeSetOutcome) => {
    // A capture's op makes a write per file: it's applied once.
    if (!outcome.applied.includes(call.opId)) outcome.applied.push(call.opId);
    if (call.draftKey) outcome.created[call.opId] = call.draftKey;
  };

  /**
   * The set decided with its outcome, or, when nothing of it was written,
   * left waiting with it (so its operations can be fixed and tried again).
   */
  const settle = (set: ChangeSet, outcome: ChangeSetOutcome) => {
    if (outcome.applied.length + outcome.unchanged.length === 0) {
      changeSets.restore({ ...set, outcome });
      return;
    }
    changeSets.decide(set.id, 'applied', now(), outcome);
  };

  /** Not recorded (MCP, automation): each call runs; one that throws is refused. */
  const run = ({ id, calls, refused }: MutationParams<'changeSetApply'>) => {
    const set = waiting(id);
    const outcome = startOutcome(refused);
    for (const call of calls) {
      try {
        impl(call).run(call.params);
        done(call, outcome);
      } catch (error) {
        outcome.refused.push({ opId: call.opId, error: errorMessage(error) });
      }
    }
    settle(set, outcome);
  };

  /**
   * Recorded: each call's own plan, combined, and the set decided in the
   * same step. A call with no plan of its own runs now, as a selection's
   * change does. With no plan at all, nothing here has run: `run` does it.
   */
  const undoable = ({
    id,
    calls,
    refused,
  }: MutationParams<'changeSetApply'>): UndoPlan | null => {
    const set = waiting(id);
    // Planning writes nothing, so a set with no plan can still just run.
    const planned = calls.map((call) => {
      try {
        const mutation = impl(call);
        const plan = mutation.undoable
          ? mutation.undoable(call.params)
          : draftPlan(call);
        return { call, plan, direct: !mutation.undoable && !plan };
      } catch (error) {
        return { call, plan: null, direct: false, error: errorMessage(error) };
      }
    });
    const plans = planned.flatMap(({ plan }) => (plan ? [plan] : []));
    if (plans.length === 0) return null;
    const outcome = startOutcome(refused);
    for (const { call, plan, direct, error } of planned) {
      if (error !== undefined) {
        outcome.refused.push({ opId: call.opId, error });
      } else if (plan) done(call, outcome);
      else if (!direct) outcome.unchanged.push(call.opId);
      else {
        try {
          impl(call).run(call.params);
          done(call, outcome);
        } catch (failed) {
          outcome.refused.push({
            opId: call.opId,
            error: errorMessage(failed),
          });
        }
      }
    }
    const what = `${changesCount(plans.length)} from ${set.source.label}`;
    const combined = combinePlans(plans, {
      label: `Apply ${what}`,
      done: `Applied ${what}`,
    });
    return {
      ...combined,
      // Always the set's name, even for one operation.
      label: `Apply ${what}`,
      done: `Applied ${what}`,
      capture: () => {
        const before = changeSets.get(id);
        const revert = combined.capture();
        return () => {
          revert();
          // The set waits again, so its review comes back with the undo.
          if (before) changeSets.restore(before);
        };
      },
      apply: () => {
        combined.apply();
        settle(set, outcome);
      },
      // Back where it was decided: its review opens again.
      afterUndo: { id: 'changes.review', params: { id } },
    };
  };

  return {
    changeSetApply: { run, undoable },
    changeSetDismiss: {
      run: ({ id }) => {
        waiting(id);
        changeSets.decide(id, 'dismissed', now());
      },
      undoable: ({ id }): UndoPlan => {
        const set = waiting(id);
        return {
          label: `Dismiss ${set.source.label}’s changes`,
          done: `Dismissed ${set.source.label}’s changes`,
          capture: () => {
            const before = changeSets.get(id);
            return () => {
              if (before) changeSets.restore(before);
            };
          },
          apply: () => {
            changeSets.decide(id, 'dismissed', now());
          },
          afterUndo: { id: 'changes.review', params: { id } },
        };
      },
    },
  };
}
