// An epic's decision record (local only, undoable;
// docs/plans/decision-record.md): what was decided, when, by whom, and where.

import { z } from 'zod';
import { mutation, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Decision } from '../../decisions';
import type { DecisionSearchMatch } from '../../search-page';

/** Epoch ms. */
const decidedAt = z.number();
/** Who decided: someone named, or unknown (null). */
const decidedBy = z
  .object({
    id: z.string(),
    name: z.string(),
    avatarUrl: z.string().optional(),
  })
  .nullable();
/**
 * Where it was made: a comment on an issue, or an issue; none: null. Its
 * key and comment id are checked by main (`decisionSourceProblem`).
 */
const source = z
  .discriminatedUnion('kind', [
    z.object({
      kind: z.literal('comment'),
      issueKey: z.string(),
      commentId: z.string(),
    }),
    z.object({ kind: z.literal('issue'), issueKey: z.string() }),
  ])
  .nullable();

export const DECISION_MUTATIONS = {
  /**
   * Records a decision on an epic. `id` is the caller's (made once, so redo
   * puts back the same row). From a comment, who and when default to its
   * author and time; else when defaults to now.
   */
  decisionAdd: mutation({
    input: z.object({
      id: z.string().optional(),
      epicKey: z.string(),
      text: z.string(),
      /** Epoch ms. */
      decidedAt: decidedAt.optional(),
      decidedBy: decidedBy.optional(),
      source: source.optional(),
    }),
    touches: [topics.decisions()],
  }),
  /** Changes a decision's text, date or who decided; what's left out stays. */
  decisionEdit: mutation({
    input: z.object({
      id: z.string(),
      text: z.string().optional(),
      decidedAt: decidedAt.optional(),
      decidedBy: decidedBy.optional(),
    }),
    touches: [topics.decisions()],
  }),
};

export const DECISION_QUERIES = {
  /**
   * An epic's decision record, newest first (docs/plans/decision-record.md):
   * its rail's Decisions and MCP's `list_decisions`. Local only.
   */
  decisions: query({
    input: z.object({ epicKey: z.string() }),
    output: typed<Decision[]>(),
    topic: () => topics.decisions(),
  }),
  /** The Search page's Decisions: decision records holding the words of `text`, best first. */
  searchDecisions: query({
    input: z.object({
      text: z.string(),
      /** Clamped by main. */
      limit: z.number().optional(),
    }),
    output: typed<DecisionSearchMatch[]>(),
    topic: () => topics.decisions(),
  }),
};
