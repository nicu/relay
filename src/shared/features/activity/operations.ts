// The user's activity (docs/plans/activity.md): own Jira events, worklogs
// and commits, and what's read from them (Worked on, Standup, the handover,
// Triage's suggestions); refreshing it, and every list, from Git and Jira.

import { z } from 'zod';
import { command, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Issue } from '../../data/models';
import type { Activity } from '../../activity';
import type { Handover } from '../../handover';
import type { Standup } from '../../standup';
import type { TriageSuggestions } from '../../triage/suggest';
import type { WorkedOn } from '../../worked-on';

/** A refresh's: by hand it reads now; `ifStale` only what is older. */
const refresh = z.object({ ifStale: z.boolean().optional() }).optional();
/** YYYY-MM-DD. */
const day = z.string();

export const ACTIVITY_COMMANDS = {
  /**
   * Reads every list and the projects from Jira again (Refresh all). The
   * refreshes share one shape: by hand they read now; `ifStale` (not asked
   * by hand) only what is older than Sync every.
   */
  'sync.refreshAll': command({
    host: 'main',
    title: 'Refresh all from Jira',
    palette: {
      section: 'app',
      title: 'Refresh all lists and projects from Jira',
      keywords: 'fetch sync reload all',
    },
    input: refresh,
  }),
  /**
   * Scans the linked repositories for the user's commits and reads their own
   * Jira activity (docs/plans/activity.md); with `ifStale` (a page shown),
   * only what is older than a couple of minutes.
   */
  'activity.refresh': command({
    host: 'main',
    title: 'Refresh activity',
    palette: {
      section: 'app',
      // By hand: past the cache, as the pages' own reads aren't.
      title: 'Refresh activity from Git and Jira',
      keywords: 'scan commits repositories heatmap',
    },
    input: refresh,
  }),
};

export const ACTIVITY_QUERIES = {
  /**
   * The user's activity from `from` up to `to` (YYYY-MM-DD, `to` not
   * included): own Jira events, worklogs and commits (docs/plans/activity.md).
   */
  activity: query({
    input: z.object({ from: day, to: day }),
    output: typed<Activity>(),
    topic: () => topics.activity(),
  }),
  /**
   * The issues the user worked on this week, this month and last month:
   * logged work on, moved, commented on, edited or was assigned (the filter
   * bar's Worked on, docs/epic-page.md › Filters).
   */
  workedOn: query({
    input: z.object({}),
    output: typed<WorkedOn>(),
    topic: () => topics.activity(),
  }),
  /**
   * Standup notes for a day (YYYY-MM-DD): the last working day's work, what
   * goes on today, what blocks the user (docs/plans/standup.md).
   */
  standup: query({
    input: z.object({ date: day }),
    output: typed<Standup>(),
    topic: () => topics.standup(),
  }),
  /** The standup's issues as stored, each once (Blockers', Yesterday's, Today's). */
  standupIssues: query({
    input: z.object({ date: day }),
    output: typed<Issue[]>(),
    topic: () => topics.standup(),
  }),
  /**
   * What the stored record says about picking up each issue
   * (docs/plans/triage-suggestions.md): its epic, assignee and issues with
   * the same words, each with its evidence; dismissed values left out.
   */
  triageSuggestions: query({
    input: z.object({
      /** Not checked: main keeps the strings of whatever it's given (`keysOf`). */
      keys: typed<string[]>(),
    }),
    output: typed<TriageSuggestions>(),
    topic: () => topics.list('triage'),
  }),
  /**
   * The handover before the user's own day off (shared/handover.ts): on the
   * last working day before one, which of their open issues others wait on
   * and why, and a comment for each. `date` defaults to today.
   */
  handover: query({
    input: z.object({ date: day.optional() }).optional(),
    output: typed<Handover>(),
    topic: () => topics.handover(),
  }),
};
