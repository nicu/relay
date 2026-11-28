// Timers (docs/plans/playbooks.md › Timers): local only, undoable. One entry
// per issue per day; starting again resumes it.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, oneOf, typed } from '../../operations';
import { topics } from '../../data/topics';
import { TIMER_ORIGIN_NAMES, type TimerSource } from '../../timers';

const SOURCES: Record<TimerSource, true> = {
  manual: true,
  playbook: true,
  agent: true,
  mcp: true,
  rule: true,
};

const key = z.string();
/** Epoch ms. */
const at = z.number();
/** Who started it; one the app doesn't know is left to the default, as before. */
const source = oneOf(SOURCES).optional().catch(undefined);
/** Where it was started from; one the app doesn't know is dropped, as before. */
const from = oneOf(TIMER_ORIGIN_NAMES).optional().catch(undefined);

export const TIMER_COMMANDS = {
  /**
   * Starts a timer on an issue (now, or at `startedAt`, epoch ms). An issue
   * already timed keeps its running timer: `started` false.
   */
  'timers.start': command({
    effect: 'local',
    host: 'main',
    title: 'Start timer',
    palette: { appliesTo: 'issue', title: 'Start timer on {key}' },
    input: z.object({
      key,
      startedAt: at.optional(),
      source,
      /** A window's default: `window`. */
      from,
    }),
    output: typed<{ id: string; started: boolean }>(),
  }),
  /** Stop Other Timers: the issue's timer runs (started if it wasn't), every other one stops. */
  'timers.switch': command({
    effect: 'local',
    host: 'main',
    title: 'Stop other timers',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Stop other timers, keep {key} running',
    },
    input: z.object({ key, source, from }),
    output: typed<{ id: string }>(),
  }),
  /**
   * Stops running timers: these entries, and the running entries of `key`
   * or `keys`; at `at` (epoch ms) or now.
   */
  'timers.stop': command({
    effect: 'local',
    host: 'main',
    title: 'Stop timer',
    palette: { appliesTo: 'issue', title: 'Stop timer on {key}' },
    input: z.object({
      key: key.optional(),
      keys: z.array(key).optional(),
      ids: z.array(z.string()).optional(),
      at: at.optional(),
    }),
    output: typed<{ stopped: number }>(),
  }),
  /** Stops every running timer. */
  'timers.stopAll': command({
    effect: 'local',
    host: 'main',
    title: 'Stop all timers',
    palette: { section: 'timers' },
    input: noInput,
    output: typed<{ stopped: number }>(),
  }),
  /**
   * Sets a timer entry's start or the time it holds (a drag, the dialog);
   * a running one runs on from there.
   */
  'timers.adjust': command({
    host: 'main',
    title: 'Adjust timer',
    input: z.object({
      id: z.string(),
      startedAt: at.optional(),
      seconds: z.number().optional(),
    }),
  }),
  /** Opens the dialog to add time you forgot to time, on the issue asked for or shown. */
  'timers.addTime': command({
    host: 'window',
    title: 'Add timer time…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Add timer time on {key}…',
    },
    input: z.object({ key }).optional(),
  }),
  /**
   * Opens the Timesheet on the day of the issue's timer (today's), its
   * range kept, with the timer's entry selected.
   */
  'timers.show': command({
    host: 'window',
    title: 'Show timer in Timesheet',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Show the timer of {key} in Timesheet',
    },
    input: z.object({ key }).optional(),
  }),
  /** Takes an issue off the sidebar's Timers until it runs again (×). */
  'timers.hide': command({
    host: 'main',
    title: 'Remove from timers',
    input: z.object({ key }),
  }),
  /** Adds time the user forgot to time, to the issue's entry for that day. */
  'timers.add': command({
    host: 'main',
    title: 'Add timer time',
    input: z.object({ key, startedAt: at, seconds: z.number() }),
    output: typed<{ id: string }>(),
  }),
};

const touched = [topics.timers(), topics.drafts()];

export const TIMER_MUTATIONS = {
  /**
   * Starts an issue's timer: its entry for today runs again from `at` (now),
   * or a new one starts. `id` is the caller's for a new entry (made once,
   * so redo puts back the same row). `stopOthers`: the others stop (Switch).
   */
  timerStart: mutation({
    access: 'local',
    input: z.object({
      id: z.string().optional(),
      key,
      /** Epoch ms; default now. */
      at: at.optional(),
      source,
      /** Where it was started from (the sidebar, an issue's header…). */
      from,
      stopOthers: z.boolean().optional(),
    }),
    touches: touched,
  }),
  /** Stops running entries: what ran since they started is added to them. */
  timerStop: mutation({
    access: 'local',
    input: z.object({ ids: z.array(z.string()), at: at.optional() }),
    touches: touched,
  }),
  /**
   * Sets an entry's start or the time it holds (a drag, the dialog). A
   * running one keeps running from the time it now holds.
   */
  timerAdjust: mutation({
    access: 'local',
    input: z.object({
      id: z.string(),
      startedAt: at.optional(),
      seconds: z.number().optional(),
    }),
    touches: touched,
  }),
  /** Drops entries and the time they hold. */
  timerDiscard: mutation({
    access: windowOnly('local', 'window'),
    input: z.object({ ids: z.array(z.string()) }),
    touches: touched,
  }),
  /** Takes an issue's entry for today off the sidebar (×), until it runs again. */
  timerHide: mutation({
    access: windowOnly('local', 'window'),
    input: z.object({ key }),
    touches: [topics.timers()],
  }),
  /**
   * Time the user forgot to time: added to the issue's entry for that day
   * (its start the earlier one), or a new entry.
   */
  timerAdd: mutation({
    access: 'local',
    input: z.object({
      id: z.string().optional(),
      key,
      startedAt: at,
      seconds: z.number(),
    }),
    touches: touched,
  }),
};
