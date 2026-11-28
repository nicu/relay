// Worklogs and the Timesheet's drafts: the user's worklogs written through
// the outbox, drafts local only and undoable (docs/plans/activity.md).

import { z } from 'zod';
import { mutation, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Worklog, WorklogDraft } from '../../data/models';

const key = z.string();
const id = z.string();
const ids = z.array(z.string());
/** Epoch ms. */
const startedAt = z.number();
/** Rounded up to the worklog step by main. */
const seconds = z.number();
/** YYYY-MM-DD. */
const day = z.string();
/** From `from` up to `to` (YYYY-MM-DD, `to` not included). */
const range = z.object({ from: day, to: day });
/** A worklog's start, length and comment. */
const logged = {
  startedAt,
  seconds,
  comment: z.string().optional(),
};

export const WORKLOG_MUTATIONS = {
  // Their weeks are announced by the outbox, which knows the rows.
  /** Logs time on an issue (start epoch ms, seconds, comment), through the outbox. */
  worklogAdd: mutation({
    input: z.object({ key, ...logged }),
    touches: [],
  }),
  /** Changes one of the user's worklogs, through the outbox. */
  worklogEdit: mutation({
    input: z.object({ id, ...logged }),
    touches: [],
  }),
  /**
   * Moves one of the user's worklogs to a new start, or changes how long it
   * runs (a drag on the Timesheet), keeping the rest; through the outbox.
   */
  worklogMove: mutation({
    input: z.object({
      id,
      startedAt: startedAt.optional(),
      seconds: seconds.optional(),
    }),
    touches: [],
  }),
  /** Deletes one of the user's worklogs, through the outbox. */
  worklogDelete: mutation({
    input: z.object({ id }),
    touches: [],
  }),
  /**
   * Makes timesheet drafts from the activity signals for the working days
   * from `from` up to `to` (YYYY-MM-DD, `to` not included; days to come left
   * out), replacing the drafts there. Local only, undoable.
   */
  /**
   * Create drafts: the working days' gaps filled from activity, around the
   * drafts the user set and the timers' entries (docs/plans/playbooks.md ›
   * Timers).
   */
  worklogDraftsGenerate: mutation({
    input: range,
    touches: [topics.drafts()],
  }),
  /**
   * Logs these drafts as worklogs (through the outbox) and drops them;
   * `change` (one draft) logs it as edited, on its issue when it had none.
   * Drafts naming no issue are left without one. Undoable.
   */
  worklogDraftsAccept: mutation({
    input: z.object({
      ids,
      change: z.object({ key, ...logged }).optional(),
    }),
    // The worklogs' weeks are announced by the outbox.
    touches: [topics.drafts(), topics.timers()],
  }),
  /** Drops these drafts. Local only, undoable. */
  worklogDraftsDiscard: mutation({
    input: z.object({ ids }),
    touches: [topics.drafts()],
  }),
  /**
   * Adds drafts as given (an agent's, for time no activity shows): each on
   * its issue, from its start, its length rounded to the worklog step,
   * with why it's there. Local only, undoable.
   */
  worklogDraftsAdd: mutation({
    input: z.object({
      drafts: z.array(
        z.object({
          key,
          startedAt,
          seconds,
          reason: z.string().optional(),
        }),
      ),
    }),
    touches: [topics.drafts()],
  }),
};

export const WORKLOG_QUERIES = {
  /** The user's worklogs in one week (Monday, YYYY-MM-DD), by start time. */
  worklogs: query({
    input: z.object({ week: day }),
    output: typed<Worklog[]>(),
    topic: ({ week }) => topics.worklogs(week),
  }),
  /** One of the user's worklogs by id, whatever its week; null when not stored. */
  worklog: query({
    input: z.object({ id }),
    output: typed<Worklog | null>(),
    // Its week's topic is the result's `dependsOn`, known once read.
    topic: () => topics.activity(),
  }),
  /** Timesheet drafts from `from` up to `to` (YYYY-MM-DD, `to` not included), by start. */
  worklogDrafts: query({
    input: range,
    output: typed<WorklogDraft[]>(),
    topic: () => topics.drafts(),
  }),
  /** One draft or timer's entry by id, as `worklogDrafts` has it; null when gone. */
  worklogDraft: query({
    input: z.object({ id }),
    output: typed<WorklogDraft | null>(),
    topic: () => topics.drafts(),
  }),
  /**
   * Whether the drafts in a range still hold: why not (new signals, logged
   * time changed other than by accepting them), or null.
   */
  worklogDraftsStatus: query({
    input: range,
    output: typed<{ stale: string | null }>(),
    topic: () => topics.drafts(),
  }),
};
