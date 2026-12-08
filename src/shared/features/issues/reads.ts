// Issues' reads (docs/data-layer.md): what a window, an MCP client or a
// plugin reads about stored issues, their text, people and searches, all
// local; a Jira refresh arrives as a change broadcast.

import { z } from 'zod';
import { checkedBy, command, query, typed } from '../../operations';
import {
  epicList,
  projectList,
  topics,
  type IssueListView,
} from '../../data/topics';
import type { Page } from '../../data/params';
import type { InboxEvent } from '../../data/inbox';
import type {
  EpicPage,
  IssueDetails,
  IssueFields,
  ProjectPage,
  StatusMove,
} from '../../data/issue-models';
import type {
  FoundComments,
  Issue,
  IssueSearchResult,
  Person,
} from '../../data/models';
import type { NotificationEntry } from '../../data/notifications';
import type { ProjectStatuses } from '../../data/rules';
import type { IssueTimes } from '../../issue-times';
import type { IssueMention } from '../../mentions';
import type { IssueRichField, RichTextField } from '../../rich-fields';
import type { CommentSearchHit } from '../../search-page';

/**
 * One of the app's lists: any name, as before (a list the app doesn't keep
 * is empty), so only a string.
 */
const isIssueListView = (value: unknown): value is IssueListView =>
  typeof value === 'string';
const view = checkedBy(isIssueListView, 'an issue list');

const key = z.string();
/** Kept in range by the read (`clampLimit`), whatever is asked. */
const limit = z.number().optional();
/** Words to look for. */
const text = z.string();
const byKey = z.object({ key });
/** A read that takes nothing (`NO_PARAMS`). */
const none = z.object({});

export const ISSUE_QUERIES = {
  /** Issues in one of the app's lists, most recently updated first. */
  issueList: query({
    worker: true,
    access: 'read',
    input: z.object({ view }),
    output: typed<Issue[]>(),
    // inbox_events and issue_seen: a row's changed-since-seen dot.
    reads: [
      'inbox_events',
      'issue_development',
      'issue_lists',
      'issue_seen',
      'issues',
      'outbox',
      'settings',
      'sync_state',
    ],
    topic: ({ view }) => topics.list(view),
  }),
  /**
   * When each of these issues became the user's, went into progress and
   * ended (`shared/issue-times.ts`), by key: My work's and Standup's
   * Timeline. From stored events only, so offline too.
   */
  issueTimes: query({
    worker: true,
    access: 'read',
    // The read keeps the strings of an array and ignores anything else.
    input: z.object({ keys: typed<string[]>() }),
    output: typed<Record<string, IssueTimes>>(),
    reads: [
      'activity_events',
      'inbox_events',
      'issues',
      'project_statuses',
      'settings',
      'sync_state',
    ],
    topic: () => topics.activity(),
  }),
  /**
   * Full-text search of stored issues: every word of `text` in the key,
   * summary, description or comments (the last word as a prefix), best
   * first, with an excerpt when the match is in the description or comments.
   */
  searchIssues: query({
    worker: true,
    access: 'read',
    input: z.object({ text, limit }),
    output: typed<Page<IssueSearchResult>>(),
    reads: [
      'issue_comments',
      'issue_people',
      'issue_search',
      'issue_worked_on',
      'issues',
      'settings',
      'sync_state',
      'worklogs',
    ],
    topic: () => topics.search(),
  }),
  /**
   * Stored issues whose key and summary hold every word of `text`, the key
   * typed first, then the newest: a menu's field (`#`), fast as you type.
   */
  findIssues: query({
    worker: true,
    access: 'read',
    input: z.object({ text, limit }),
    output: typed<Page<Issue>>(),
    reads: ['issues'],
    topic: () => topics.search(),
  }),
  /**
   * The Search page's Comments: stored comments and descriptions holding
   * the words of `text`, on the issues its operators let through, each with
   * the line holding the most of them, marked; most words first, then the
   * newest (`shared/search-page.ts`).
   */
  searchComments: query({
    worker: true,
    access: 'read',
    input: z.object({ text, limit }),
    output: typed<Page<CommentSearchHit>>(),
    reads: [
      'issue_comments',
      'issue_details',
      'issue_people',
      'issue_search',
      'issue_worked_on',
      'issues',
      'settings',
      'worklogs',
    ],
    topic: () => topics.search(),
  }),
  /**
   * Stored comments, newest first, by who wrote them (`author`) and who
   * they @-mention (`mentions`), kept apart; in an epic or project, since a
   * time.
   */
  comments: query({
    worker: true,
    access: 'read',
    input: z.object({
      author: z.string().optional(),
      mentions: z.string().optional(),
      /** An epic's key: comments on it and on its issues. */
      epic: z.string().optional(),
      project: z.string().optional(),
      /** Written at or after (epoch ms). */
      since: z.number().optional(),
      limit,
    }),
    output: typed<FoundComments>(),
    reads: ['issue_comments', 'issues', 'settings', 'sync_state'],
    topic: () => topics.search(),
  }),
  /** Statuses of the projects the user has issues in. */
  projectStatuses: query({
    worker: true,
    access: 'read',
    input: none,
    output: typed<ProjectStatuses[]>(),
    reads: ['project_statuses', 'sync_state'],
    topic: () => topics.statuses(),
  }),
  /** Desktop notifications shown, newest first, a page at a time (`before`: an id). */
  notifications: query({
    worker: true,
    access: 'read',
    input: z.object({ limit, before: z.number().optional() }),
    output: typed<Page<NotificationEntry>>(),
    reads: ['issues', 'notifications', 'sync_state'],
    topic: () => topics.notifications(),
  }),
  /**
   * Every stored event on one issue (Keep history for), oldest first, with its level
   * and the rules that decided it.
   */
  issueActivity: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<InboxEvent[]>(),
    reads: ['event_levels', 'inbox_events', 'sync_state'],
    topic: () => topics.inbox(),
  }),
  /**
   * One issue in full: stored fields, the description and comment thread,
   * remote links and development (topic `issue:KEY`, fetched on first read),
   * links added in the app, and recent activity.
   */
  issueDetails: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<IssueDetails | null>(),
    reads: [
      'event_levels',
      'inbox_events',
      'issue_attachments',
      'issue_comments',
      'issue_details',
      'issue_development',
      'issue_local_links',
      'issue_remote_links',
      'issue_seen',
      'issue_transitions',
      'issue_worklogs',
      'issues',
      'outbox',
      'outbox_ids',
      'settings',
      'sync_state',
    ],
    topic: ({ key }) => topics.issue(key),
  }),
  /**
   * One issue's fields and what can change them, without its text, thread or
   * history: for reading a value or building a menu.
   */
  issueFields: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<IssueFields | null>(),
    reads: [
      'issue_seen',
      'issue_transitions',
      'issues',
      'outbox',
      'settings',
      'sync_state',
    ],
    topic: ({ key }) => topics.issue(key),
  }),
  /**
   * An epic's issues (all of them, topic `list:epic:KEY`, fetched on first
   * read) and what they add up to: progress by status, releases.
   */
  epicPage: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<EpicPage>(),
    reads: [
      'issue_development',
      'issue_lists',
      'issues',
      'outbox',
      'settings',
      'sync_state',
    ],
    topic: ({ key }) => topics.list(epicList(key)),
  }),
  /**
   * The status changes of an epic's or a project's issues (`list`:
   * `epic:KEY`, `project:PAY`, what its burn-up counts), by key, oldest
   * first (topic `status-history:<list>`): read from Jira's changelogs only
   * while the burn-up draws a status line, so only that read fetches them.
   */
  statusHistory: query({
    worker: true,
    access: 'read',
    input: z.object({ list: view }),
    output: typed<Record<string, StatusMove[]>>(),
    reads: ['issue_lists', 'issue_status_history', 'issues', 'sync_state'],
    topic: ({ list }) => topics.statusHistory(list),
  }),
  /**
   * A project's progress, releases, epics and open / unassigned counts, over
   * its own list (topic `list:project:KEY`, fetched on first read) and its
   * epics' stored lists (`projectSummary`).
   */
  projectPage: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<ProjectPage>(),
    reads: [
      'issue_development',
      'issue_lists',
      'issues',
      'outbox',
      'settings',
      'sync_state',
    ],
    topic: ({ key }) => topics.list(projectList(key)),
  }),
  /**
   * The rich-text fields on the issue's edit screen with their values,
   * in the screen's order (topic `issue:KEY`, read with the issue).
   */
  issueRichFields: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<IssueRichField[]>(),
    reads: ['issue_details', 'outbox'],
    topic: ({ key }) => topics.issue(key),
  }),
  /** The site's rich-text custom fields (a skill's target picker). */
  richTextFields: query({
    worker: true,
    access: 'read',
    input: none,
    output: typed<RichTextField[]>(),
    reads: ['settings', 'sync_state'],
    topic: () => topics.settings(),
  }),
  /**
   * Someone the app has seen (assignee, reporter, author), by account id;
   * null when it hasn't: what an MCP approval calls them.
   */
  person: query({
    worker: true,
    access: 'read',
    input: z.object({ id: z.string() }),
    output: typed<Person | null>(),
    reads: ['issue_comments', 'issue_people', 'issue_worklogs'],
    topic: () => topics.search(),
  }),
  /** Everyone the app has seen in Jira, the most often seen first. */
  people: query({
    worker: true,
    access: 'read',
    input: none,
    output: typed<Person[]>(),
    reads: ['issue_comments', 'issue_people', 'issue_worklogs'],
    topic: () => topics.search(),
  }),
  /**
   * Backlinks (docs/plans/notion-obsidian.md § 1): every stored place
   * naming the issue's key, other issues' descriptions, comments and
   * rich-text fields (newest issue first); each says whether its issue is
   * linked to this one. Topic `search`, as any issue's text may name it.
   */
  issueMentions: query({
    worker: true,
    access: 'read',
    input: byKey,
    output: typed<IssueMention[]>(),
    reads: ['issue_comments', 'issue_details', 'issue_mentions', 'issues'],
    topic: () => topics.search(),
  }),
};

export const ISSUE_READ_COMMANDS = {
  /**
   * People to mention whose name contains `query`: those the app holds,
   * then Jira's user search when online (at most `limit`, default 8).
   */
  'people.search': command({
    effect: 'read',
    host: 'main',
    title: 'Find people',
    input: z.object({ query: z.string(), limit: z.number().optional() }),
    output: typed<Person[]>(),
  }),
};
