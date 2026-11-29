// An epic's decision record (local only, undoable;
// docs/plans/decision-record.md): what was decided, when, by whom, and where.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, query, typed } from '../../operations';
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
    access: 'local',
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
    access: 'local',
    input: z.object({
      id: z.string(),
      text: z.string().optional(),
      decidedAt: decidedAt.optional(),
      decidedBy: decidedBy.optional(),
    }),
    touches: [topics.decisions()],
  }),
  decisionRemove: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({ id: z.string() }),
    touches: [topics.decisions()],
  }),
};

export const DECISION_QUERIES = {
  /**
   * An epic's decision record, newest first (docs/plans/decision-record.md):
   * its rail's Decisions and MCP's `list_decisions`. Local only.
   */
  decisions: query({
    worker: true,
    access: 'read',
    input: z.object({ epicKey: z.string() }),
    output: typed<Decision[]>(),
    reads: ['decisions'],
    topic: () => topics.decisions(),
  }),
  /** The Search page's Decisions: decision records holding the words of `text`, best first. */
  searchDecisions: query({
    worker: true,
    access: 'read',
    input: z.object({
      text: z.string(),
      /** Clamped by main. */
      limit: z.number().optional(),
    }),
    output: typed<DecisionSearchMatch[]>(),
    reads: ['decisions'],
    topic: () => topics.decisions(),
  }),
};

export const DECISION_COMMANDS = {
  /**
   * Records a decision on an epic: its text, when (epoch ms; default the
   * source comment's time, else now), who (default the comment's author)
   * and where it was made. From a window, an undo step. Returns its id.
   */
  'decisions.add': command({
    host: 'main',
    title: 'Record decision',
    input: z.object({
      epicKey: z.string(),
      text: z.string(),
      decidedAt: decidedAt.optional(),
      decidedBy: decidedBy.optional(),
      source: source.optional(),
    }),
    output: typed<{ id: string }>(),
  }),
  /** Changes a decision's text, date or who decided (an undo step from a window). */
  'decisions.change': command({
    host: 'main',
    title: 'Edit decision',
    input: z.object({
      id: z.string(),
      text: z.string().optional(),
      decidedAt: decidedAt.optional(),
      decidedBy: decidedBy.optional(),
    }),
  }),
  /** Removes a decision (an undo step from a window). */
  'decisions.delete': command({
    host: 'main',
    title: 'Remove decision',
    input: z.object({ id: z.string() }),
  }),
  /**
   * Opens the decision dialog prefilled from an issue (its epic, or itself
   * when it's one) and, with `commentId`, that comment: `text` (else the
   * selection, else the comment's words), its author and time. Saving runs
   * `decisions.add`.
   */
  'decisions.record': command({
    host: 'window',
    title: 'Record as decision…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Record a decision from {key}…',
      keywords: 'decision record why decided agreed log adr',
    },
    input: z.object({
      key: z.string(),
      commentId: z.string().optional(),
      text: z.string().optional(),
    }),
  }),
  /** Opens one of an epic's decisions in the decision dialog; saving runs `decisions.change`. */
  'decisions.edit': command({
    host: 'window',
    title: 'Edit decision…',
    input: z.object({ epicKey: z.string(), id: z.string() }),
  }),
};
