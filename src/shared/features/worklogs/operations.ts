// Worklogs and the Timesheet's drafts: the user's worklogs written through
// the outbox, drafts local only and undoable (docs/plans/activity.md).

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Worklog, WorklogDraft } from '../../data/models';
import type { DayOver } from '../../timesheet';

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
    access: 'jira',
    input: z.object({ key, ...logged }),
    touches: [],
  }),
  /** Changes one of the user's worklogs, through the outbox. */
  worklogEdit: mutation({
    access: 'jira',
    input: z.object({ id, ...logged }),
    touches: [],
  }),
  /**
   * Moves one of the user's worklogs to a new start, or changes how long it
   * runs (a drag on the Timesheet), keeping the rest; through the outbox.
   */
  worklogMove: mutation({
    access: 'jira',
    input: z.object({
      id,
      startedAt: startedAt.optional(),
      seconds: seconds.optional(),
    }),
    touches: [],
  }),
  /** Deletes one of the user's worklogs, through the outbox. */
  worklogDelete: mutation({
    access: 'jira',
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
    access: 'draft',
    input: range,
    touches: [topics.drafts()],
  }),
  /**
   * Logs these drafts as worklogs (through the outbox) and drops them;
   * `change` (one draft) logs it as edited, on its issue when it had none.
   * Drafts naming no issue are left without one. Undoable.
   */
  worklogDraftsAccept: mutation({
    access: 'jira',
    input: z.object({
      ids,
      change: z.object({ key, ...logged }).optional(),
    }),
    // The worklogs' weeks are announced by the outbox.
    touches: [topics.drafts(), topics.timers()],
  }),
  /** Drops these drafts. Local only, undoable. */
  worklogDraftsDiscard: mutation({
    access: 'draft',
    input: z.object({ ids }),
    touches: [topics.drafts()],
  }),
  /**
   * Adds drafts as given (an agent's, for time no activity shows): each on
   * its issue, from its start, its length rounded to the worklog step,
   * with why it's there. Local only, undoable.
   */
  worklogDraftsAdd: mutation({
    access: 'draft',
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
  /**
   * Pins drafts (generating again and Auto-fit leave them as they are) or
   * unpins them (both may change them again). Local only, undoable.
   */
  worklogDraftsPin: mutation({
    access: windowOnly('draft', 'window'),
    input: z.object({ ids, pinned: z.boolean() }),
    touches: [topics.drafts()],
  }),
  /**
   * Moves a draft to a new start (its day with it), or changes how long it
   * runs, its length rounded to the worklog step. Local only, undoable.
   */
  worklogDraftsMove: mutation({
    access: windowOnly('draft', 'window'),
    input: z.object({
      id,
      startedAt: startedAt.optional(),
      seconds: seconds.optional(),
    }),
    touches: [topics.drafts()],
  }),
};

export const WORKLOG_QUERIES = {
  /** The user's worklogs in one week (Monday, YYYY-MM-DD), by start time. */
  worklogs: query({
    worker: true,
    access: 'read',
    input: z.object({ week: day }),
    output: typed<Worklog[]>(),
    reads: ['issues', 'outbox', 'sync_state', 'worklogs'],
    topic: ({ week }) => topics.worklogs(week),
  }),
  /** One of the user's worklogs by id, whatever its week; null when not stored. */
  worklog: query({
    access: 'read',
    input: z.object({ id }),
    output: typed<Worklog | null>(),
    // Its week's topic is the result's `dependsOn`, known once read.
    reads: ['issues', 'outbox', 'worklogs'],
    topic: () => topics.activity(),
  }),
  /** Timesheet drafts from `from` up to `to` (YYYY-MM-DD, `to` not included), by start. */
  worklogDrafts: query({
    // What MCP's tools read too: drafts, suggestions, the user's setup.
    access: 'read',
    input: range,
    output: typed<WorklogDraft[]>(),
    reads: ['timer_entries', 'worklog_drafts'],
    topic: () => topics.drafts(),
  }),
  /** One draft or timer's entry by id, as `worklogDrafts` has it; null when gone. */
  worklogDraft: query({
    access: 'read',
    input: z.object({ id }),
    output: typed<WorklogDraft | null>(),
    reads: ['timer_entries', 'worklog_drafts'],
    topic: () => topics.drafts(),
  }),
  /**
   * Whether the drafts in a range still hold: why not (new signals, logged
   * time changed other than by accepting them), or null.
   */
  worklogDraftsStatus: query({
    access: 'read',
    input: range,
    output: typed<{ stale: string | null }>(),
    reads: ['draft_runs'],
    topic: () => topics.drafts(),
  }),
};

export const WORKLOG_COMMANDS = {
  /**
   * Log time on an issue: a dialog for how long, when, and a comment.
   * Without a key: the issue the window shows (its page, or a panel's).
   */
  'worklogs.log': command({
    // The issue the window shows (its page, or the open panel's).
    keys: 'Mod+Shift+L',
    host: 'window',
    title: 'Log time…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Log time on {key}…',
      keywords: 'worklog timesheet hours',
    },
    input: z.object({ key }).optional(),
  }),
  /** The same dialog over one of the user's worklogs, by id. */
  'worklogs.edit': command({
    host: 'window',
    title: 'Edit worklog…',
    input: z.object({ id }),
  }),
  /** Deletes worklogs (the Timesheet's selection, ⌫). */
  'worklogs.delete': command({
    // View keys of the Timesheet: handled by its calendar while it has focus.
    keys: 'Backspace',
    host: 'main',
    title: 'Delete worklog',
    input: z.object({ ids }),
  }),
  /**
   * Moves a worklog or a draft to a new start, on any day, its length kept
   * (a drag on the Timesheet). Undoable; a worklog's goes through the outbox.
   */
  'worklogs.move': command({
    host: 'main',
    title: 'Move worklog',
    input: z.object({ id, startedAt }),
  }),
  /** Changes how long a worklog or a draft runs (its bottom edge dragged). Undoable. */
  'worklogs.resize': command({
    host: 'main',
    title: 'Resize worklog',
    input: z.object({ id, seconds }),
  }),
  /**
   * Makes timesheet drafts from the activity signals (docs/plans/activity.md
   * › Timesheet generation) for a month (any day of it, or `last`; default
   * this month), shown on the Timesheet's month; or for the days from `from`
   * up to `to` (YYYY-MM-DD, `to` not included: the Timesheet's day or week),
   * leaving the Timesheet on them.
   */
  /**
   * Create drafts: the gaps of the working days filled from activity,
   * around timers' entries (docs/plans/playbooks.md › Timers).
   */
  'timesheet.generate': command({
    // Accounts have no keys of their own (Switch to Account 1…9 can be given
    // one in Settings › Keyboard): ⌘1… may go to tabs.
    // ⇧⌘G is find's previous match, as everywhere.
    keys: 'Mod+Alt+G',
    host: 'window',
    title: 'Create timesheet drafts',
    palette: {
      section: 'calendar',
      keywords: 'worklogs fill month activity auto timers generate drafts',
      entries: [
        { title: 'Create timesheet drafts › This month', params: undefined },
        {
          title: 'Create timesheet drafts › Last month',
          params: { month: 'last' },
        },
      ],
    },
    // A range first: the handler takes `from` whenever it's there.
    input: z
      .union([range, z.object({ month: z.string().optional() })])
      .optional(),
  }),
  /** The selected draft's signals, in a popover from its card. */
  'timesheet.draftSignals': command({
    host: 'window',
    title: 'Show the timesheet draft’s signals',
    palette: { section: 'calendar', keywords: 'why reason commits timesheet' },
    input: noInput,
  }),
  /** The Timesheet's Drafts menu: generate, accept or discard what it shows. */
  'timesheet.draftsMenu': command({
    host: 'window',
    title: 'Timesheet drafts…',
    palette: {
      section: 'calendar',
      keywords: 'timesheet generate accept discard',
    },
    input: noInput,
  }),
  /**
   * Auto-fit Drafts on or off (preference `autoFitDrafts`): a draft moved or
   * resized, its day's other unchanged drafts fill what's left of it.
   */
  'timesheet.toggleAutoFit': command({
    host: 'main',
    title: 'Auto-fit timesheet drafts',
    palette: {
      section: 'calendar',
      title: 'Turn auto-fit timesheet drafts on/off',
      keywords: 'timesheet resize fill gap day pinned',
    },
    input: noInput,
  }),
  /**
   * Opens a draft (or a timer's entry) in the Log time dialog, by id: its
   * issue, time and start, to accept as changed.
   */
  'timesheet.editDraft': command({
    host: 'window',
    title: 'Edit timesheet draft…',
    input: z.object({ id }),
  }),
  /** The Timesheet's selected drafts, accepted (⌥A): `timesheet.acceptDrafts`. */
  'timesheet.acceptDraftsSelected': command({
    keys: 'Alt+A',
    host: 'window',
    title: 'Accept timesheet drafts',
    palette: { section: 'calendar', keywords: 'log worklog timesheet' },
    input: noInput,
  }),
  /**
   * Accepts drafts and timers' entries (docs/plans/playbooks.md › Timers),
   * in two steps: rounds them (a timer up to the worklog step) and checks
   * each day against the working hours; a day it would take past them comes
   * back `over`, nothing logged, unless `overtime` confirms it. `change`
   * (one): logged as edited.
   */
  'timesheet.acceptDrafts': command({
    host: 'main',
    title: 'Accept timesheet drafts',
    input: z.object({
      ids,
      change: z.object({ key, ...logged }).optional(),
      overtime: z.boolean().optional(),
    }),
    output: typed<
      | { state: 'done'; count: number }
      | { state: 'over'; days: DayOver[] }
      | { state: 'nothing' }
    >(),
  }),
  /** Drops drafts, undoable. */
  'timesheet.discardDrafts': command({
    host: 'main',
    title: 'Discard timesheet drafts',
    input: z.object({ ids }),
  }),
  /** The Timesheet's selected drafts, dropped (⌫): `timesheet.discardDrafts`. */
  'timesheet.discardDraftsSelected': command({
    host: 'window',
    title: 'Discard timesheet drafts',
    palette: { section: 'calendar', keysOf: 'worklogs.delete' },
    input: noInput,
  }),
  /**
   * Pins drafts: generating again and Auto-fit Drafts leave them as they
   * are (a move or resize pins too). Undoable.
   */
  'timesheet.pinDrafts': command({
    host: 'main',
    title: 'Pin timesheet drafts',
    input: z.object({ ids }),
  }),
  /** The Timesheet's selected drafts, pinned: `timesheet.pinDrafts`. */
  'timesheet.pinDraftsSelected': command({
    host: 'window',
    title: 'Pin timesheet drafts',
    palette: {
      section: 'calendar',
      keywords: 'timesheet keep lock auto-fit generate',
    },
    input: noInput,
  }),
  /** Unpins drafts: generating again and Auto-fit may change them again. */
  'timesheet.unpinDrafts': command({
    host: 'main',
    title: 'Unpin timesheet drafts',
    input: z.object({ ids }),
  }),
  /** The Timesheet's selected drafts, unpinned: `timesheet.unpinDrafts`. */
  'timesheet.unpinDraftsSelected': command({
    host: 'window',
    title: 'Unpin timesheet drafts',
    palette: {
      section: 'calendar',
      keywords: 'timesheet release unlock auto-fit generate',
    },
    input: noInput,
  }),
  /** Every draft the Timesheet shows (the day, week or month), logged (⇧A). */
  'timesheet.acceptAllDrafts': command({
    keys: 'Alt+Shift+A',
    host: 'window',
    title: 'Accept all timesheet drafts in view',
    palette: { section: 'calendar', keywords: 'log worklogs timesheet' },
    input: noInput,
  }),
  /** Every draft the Timesheet shows, dropped (⇧⌫). */
  'timesheet.discardAllDrafts': command({
    keys: 'Mod+Alt+Shift+Backspace',
    host: 'window',
    title: 'Discard all timesheet drafts in view',
    palette: { section: 'calendar' },
    input: noInput,
  }),
  /** Changes some of the Timesheet's display options. */
  'timesheet.setDisplay': command({
    host: 'main',
    title: 'Timesheet view options',
    input: z.object({
      // One that isn't a boolean reads as the built-in default, as before
      // (`normalizeWeekDisplay`).
      change: z.object({
        stacked: z.boolean().optional().catch(undefined),
        proportional: z.boolean().optional().catch(undefined),
      }),
    }),
  }),
  'timesheet.previous': command({
    keys: 'Alt+ArrowLeft',
    host: 'window',
    title: 'Previous',
    palette: { section: 'calendar' },
    input: noInput,
  }),
  'timesheet.next': command({
    keys: 'Alt+ArrowRight',
    host: 'window',
    title: 'Next',
    palette: { section: 'calendar' },
    input: noInput,
  }),
  'timesheet.today': command({
    keys: 'Mod+Alt+N',
    host: 'window',
    title: 'Today',
    palette: { section: 'calendar' },
    input: noInput,
  }),
  /** Shows one day (the given ISO date, or the current one). */
  'timesheet.showDay': command({
    keys: 'Mod+Alt+E',
    host: 'window',
    title: 'Day',
    palette: { section: 'calendar', title: 'Show day' },
    input: z.object({ date: day.optional() }).optional(),
  }),
  'timesheet.showWeek': command({
    keys: 'Mod+Alt+W',
    host: 'window',
    title: 'Week',
    palette: { section: 'calendar', title: 'Show week' },
    input: noInput,
  }),
  'timesheet.showMonth': command({
    keys: 'Mod+Alt+M',
    host: 'window',
    title: 'Month',
    palette: { section: 'calendar', title: 'Show month' },
    input: noInput,
  }),
};
