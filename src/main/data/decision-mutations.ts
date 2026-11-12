// An epic's decision record (docs/plans/decision-record.md): local only, like
// a project's docs (doc-mutations.ts), and undone by putting the row back
// as it was or taking it away. Nothing reaches Jira.

import type { IssueComment } from '../../shared/data/models';
import { isEqual } from '../../shared/equal';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import {
  decisionSourceProblem,
  decisionText,
  newDecisionId,
  type Decision,
} from '../../shared/decisions';
import { isIssueKey } from '../../shared/issue-key';
import type { DecisionRepository } from '../db/decisions';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

type DecisionMutationName = Extract<MutationName, `decision${string}`>;

export type DecisionMutations = {
  [M in DecisionMutationName]: MutationImpl<MutationParams<M>>;
};

/** "Ship it in v2" as a label's end: short, on one line. */
const short = (text: string) => {
  const line = text.replace(/\s+/g, ' ');
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
};

export function createDecisionMutations(deps: {
  decisions: DecisionRepository;
  /** A stored comment, for a decision made in it. */
  comment: (key: string, id: string) => IssueComment | null;
  newId?: () => string;
  now?: () => number;
}): DecisionMutations {
  const { decisions } = deps;
  const newId = deps.newId ?? newDecisionId;
  const now = deps.now ?? Date.now;

  const textOf = (text: string) => {
    const kept = decisionText(text);
    if (!kept) throw new Error('A decision needs words.');
    return kept;
  };

  // The row a new decision becomes, made once so redo puts back the same one.
  const newDecision = (params: MutationParams<'decisionAdd'>): Decision => {
    const epicKey = params.epicKey.trim().toUpperCase();
    if (!isIssueKey(epicKey))
      throw new Error(`${epicKey} isn't an epic's key.`);
    const source = params.source ?? null;
    const problem = decisionSourceProblem(source);
    if (problem) throw new Error(problem);
    const comment =
      source?.kind === 'comment'
        ? deps.comment(source.issueKey, source.commentId)
        : null;
    const at = now();
    return {
      id: params.id ?? newId(),
      epicKey,
      text: textOf(params.text),
      decidedAt: params.decidedAt ?? comment?.createdAt ?? at,
      decidedBy:
        params.decidedBy !== undefined
          ? params.decidedBy
          : (comment?.author ?? null),
      source: source && { ...source, issueKey: source.issueKey.toUpperCase() },
      createdAt: at,
    };
  };

  const existing = (id: string) => {
    const decision = decisions.get(id);
    if (!decision) throw new Error('That decision no longer exists.');
    return decision;
  };

  const edited = (params: MutationParams<'decisionEdit'>): Decision | null => {
    const before = existing(params.id);
    const after: Decision = {
      ...before,
      ...(params.text !== undefined ? { text: textOf(params.text) } : {}),
      ...(params.decidedAt !== undefined
        ? { decidedAt: params.decidedAt }
        : {}),
      ...(params.decidedBy !== undefined
        ? { decidedBy: params.decidedBy }
        : {}),
    };
    return isEqual(after, before) ? null : after;
  };

  /** Writes `after` (or removes the row), and puts `before` back on undo. */
  const swap = (
    before: Decision | null,
    after: Decision | null,
    words: { label: string; done: string },
  ): UndoPlan => ({
    ...words,
    capture: () => () => {
      if (before) decisions.put(before);
      else if (after) decisions.remove(after.id);
    },
    apply: () => {
      if (after) decisions.put(after);
      else if (before) decisions.remove(before.id);
    },
  });

  return {
    decisionAdd: {
      run: (params) => decisions.put(newDecision(params)),
      undoable: (params) => {
        const decision = newDecision(params);
        return swap(null, decision, {
          label: `Record decision on ${decision.epicKey}`,
          done: `Recorded “${short(decision.text)}” on ${decision.epicKey}`,
        });
      },
    },
    decisionEdit: {
      run: (params) => {
        const after = edited(params);
        if (after) decisions.put(after);
      },
      undoable: (params) => {
        const before = existing(params.id);
        const after = edited(params);
        if (!after) return null;
        return swap(before, after, {
          label: `Edit decision on ${before.epicKey}`,
          done: `Edited “${short(after.text)}”`,
        });
      },
    },
    decisionRemove: {
      run: ({ id }) => {
        if (decisions.get(id)) decisions.remove(id);
      },
      undoable: ({ id }) => {
        const before = decisions.get(id);
        if (!before) return null;
        return swap(before, null, {
          label: `Remove decision from ${before.epicKey}`,
          done: `Removed “${short(before.text)}” from ${before.epicKey}`,
        });
      },
    },
  };
}
