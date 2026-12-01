// The user's activity (docs/plans/activity.md): own Jira events, worklogs
// and commits, and what's read from them (Worked on, Standup, the handover,
// Triage's suggestions); refreshing it, and every list, from Git and Jira.

import { z } from 'zod';
import { command, noInput, oneOf, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Issue } from '../../data/models';
import type { Activity, ActivityView } from '../../activity';
import type { Handover } from '../../handover';
import type { Standup } from '../../standup';
import type { TriageSuggestions } from '../../triage/suggest';
import type { WorkedOn } from '../../worked-on';

/** A refresh's: by hand it reads now; `ifStale` only what is older. */
const refresh = z.object({ ifStale: z.boolean().optional() }).optional();
/** YYYY-MM-DD. */
const day = z.string();
/** A day (YYYY-MM-DD): today by default. */
const onDay = z.object({ date: day.optional() }).optional();

const VIEWS: Record<ActivityView, true> = { activity: true, standup: true };

export const ACTIVITY_COMMANDS = {
  /**
   * Reads every list and the projects from Jira again (Refresh all). The
   * refreshes share one shape: by hand they read now; `ifStale` (not asked
   * by hand) only what is older than Sync every.
   */
  'sync.refreshAll': command({
    effect: 'read',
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
    effect: 'read',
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
  /** A commit (a linked repository's, by name) on its remote's site; its sha copied without one. */
  'activity.openCommit': command({
    host: 'main',
    title: 'Open commit in browser',
    input: z.object({ repo: z.string(), sha: z.string() }),
  }),
  /** A branch on its remote's site; its name copied without one. */
  'activity.openBranch': command({
    host: 'main',
    title: 'Open branch in browser',
    input: z.object({ repo: z.string(), branch: z.string() }),
  }),
  /**
   * My work's Standup view at a day (today by default): the day's standup
   * notes (docs/plans/standup.md).
   */
  'standup.show': command({
    host: 'window',
    title: 'Show standup',
    palette: {
      section: 'calendar',
      keywords: 'standup daily notes yesterday today blockers activity',
    },
    input: onDay,
  }),
  /** My work's view: the user's issues, or the day's standup (its header's switch). */
  'activity.setView': command({
    host: 'window',
    title: 'Activity view',
    palette: {
      section: 'view',
      keywords: 'activity standup daily notes yesterday today signals',
      entries: [
        { title: 'Activity view › Activity', params: { view: 'activity' } },
        { title: 'Activity view › Standup', params: { view: 'standup' } },
      ],
    },
    input: z.object({ view: oneOf(VIEWS) }),
  }),
  /** The selected standup issue's signals, in a menu from its reason bar. */
  'standup.signals': command({
    host: 'window',
    title: 'Show the issue’s signals',
    palette: { section: 'calendar', keywords: 'standup why commits activity' },
    input: noInput,
  }),
  /**
   * Copies a day's standup notes (today by default) as Markdown and says
   * so; returns the text.
   */
  'standup.copy': command({
    keys: 'Mod+Shift+S',
    host: 'main',
    title: 'Copy standup notes',
    palette: {
      section: 'calendar',
      keywords: 'standup daily notes yesterday today blockers clipboard',
    },
    input: onDay,
    output: typed<{ text: string }>(),
  }),
};

export const ACTIVITY_QUERIES = {
  /**
   * The user's activity from `from` up to `to` (YYYY-MM-DD, `to` not
   * included): own Jira events, worklogs and commits (docs/plans/activity.md).
   */
  activity: query({
    access: 'read',
    input: z.object({ from: day, to: day }),
    output: typed<Activity>(),
    // And the linked repositories (preferences, in `settings`): a scan reads them.
    reads: [
      'activity_events',
      'git_commits',
      'inbox_events',
      'issues',
      'settings',
      'sync_state',
      'worklogs',
    ],
    topic: () => topics.activity(),
  }),
  /**
   * The issues the user worked on this week, this month and last month:
   * logged work on, moved, commented on, edited or was assigned (the filter
   * bar's Worked on, docs/epic-page.md › Filters).
   */
  workedOn: query({
    access: 'read',
    input: z.object({}),
    output: typed<WorkedOn>(),
    // And the linked repositories (preferences, in `settings`): a scan reads them.
    reads: [
      'activity_events',
      'git_commits',
      'inbox_events',
      'issues',
      'settings',
      'sync_state',
      'worklogs',
    ],
    topic: () => topics.activity(),
  }),
  /**
   * Standup notes for a day (YYYY-MM-DD): the last working day's work, what
   * goes on today, what blocks the user (docs/plans/standup.md).
   */
  standup: query({
    access: 'read',
    input: z.object({ date: day }),
    output: typed<Standup>(),
    // And the calendar feed’s days off (`calendar`, held in memory).
    reads: [
      'activity_events',
      'calendar',
      'git_commits',
      'inbox_events',
      'issue_lists',
      'issues',
      'settings',
      'sync_state',
      'worklogs',
    ],
    topic: () => topics.standup(),
  }),
  /** The standup's issues as stored, each once (Blockers', Yesterday's, Today's). */
  standupIssues: query({
    access: 'read',
    input: z.object({ date: day }),
    output: typed<Issue[]>(),
    // And the calendar feed’s days off (`calendar`, held in memory).
    reads: [
      'activity_events',
      'calendar',
      'git_commits',
      'inbox_events',
      'issue_lists',
      'issues',
      'settings',
      'sync_state',
      'worklogs',
    ],
    topic: () => topics.standup(),
  }),
  /**
   * What the stored record says about picking up each issue
   * (docs/plans/triage-suggestions.md): its epic, assignee and issues with
   * the same words, each with its evidence; dismissed values left out.
   */
  triageSuggestions: query({
    access: 'read',
    input: z.object({
      /** Not checked: main keeps the strings of whatever it's given (`keysOf`). */
      keys: typed<string[]>(),
    }),
    output: typed<TriageSuggestions>(),
    reads: [
      'issue_lists',
      'issue_mentions',
      'issue_people',
      'issues',
      'settings',
      'triage_dismissed',
    ],
    topic: () => topics.list('triage'),
  }),
  /**
   * The handover before the user's own day off (shared/handover.ts): on the
   * last working day before one, which of their open issues others wait on
   * and why, and a comment for each. `date` defaults to today.
   */
  handover: query({
    access: 'read',
    input: z.object({ date: day.optional() }).optional(),
    output: typed<Handover>(),
    // And the calendar feed’s days off (`calendar`, held in memory).
    reads: [
      'calendar',
      'inbox_events',
      'issue_comments',
      'issue_development',
      'issue_lists',
      'issue_people',
      'issue_worklogs',
      'issues',
      'outbox_ids',
      'settings',
    ],
    topic: () => topics.handover(),
  }),
};
