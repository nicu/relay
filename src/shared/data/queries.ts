// The read registry: each query's params, result, and the topic it reads.
// Main implements every entry (src/main/data); renderers call them by name
// through data hooks, MCP tools through the same implementations.

import type { ReleaseLane } from '../release-lanes';
import type { Activity } from '../activity';
import type { Standup } from '../standup';
import type { Handover } from '../handover';
import type { Inbox, InboxEvent } from './inbox';
import type {
  EpicChild,
  EpicPage,
  IssueDetails,
  IssueFields,
  ProjectEpic,
  ProjectPage,
  StatusMove,
} from './issue-models';
import type {
  CommentFilter,
  FoundComments,
  Issue,
  IssueSearchResult,
  Person,
  Worklog,
  WorklogDraft,
} from './models';
import type { NotificationEntry } from './notifications';
import type {
  ConversationDetail,
  ConversationFilter,
  ConversationSummary,
} from '../conversations';
import type { IssueFieldAssistant } from '../field-suggestions';
import type { Skill } from '../skills';
import type { IssueTimes } from '../issue-times';
import type { WorkedOn } from '../worked-on';
import type { IssueMention } from '../mentions';
import type { IssueRichField, RichTextField } from '../rich-fields';
import type { SettingsInfo } from '../settings';
import type { PendingRuleAsk, ProjectStatuses, RulesData } from './rules';
import type { RuleRunEntry } from '../rules/run';
import type { ErrorsPage, ErrorsQuery } from '../errors';
import type { Capture } from '../captures';
import type { ChangeSet } from '../change-sets/model';
import type { Decision } from '../decisions';
import type { EpicProgress } from '../epic';
import {
  releaseKey,
  type ReleaseAcross,
  type ReleaseNotesGroup,
  type ReleaseReadiness,
  type UpcomingRelease,
} from '../release-readiness';
import type { CommentSearchHit, DecisionSearchMatch } from '../search-page';
import type { PendingMcpRequest } from '../mcp';
import type { TriageSuggestions } from '../triage/suggest';
import { topics, type IssueListView, type Topic } from './topics';
import type { Page, PageParams } from './params';

export type { IssueListView };
export type {
  EpicChild,
  EpicPage,
  IssueDetails,
  IssueFields,
  ProjectEpic,
  ProjectPage,
  StatusMove,
} from './issue-models';

/** The list of an epic's issues. */
export const epicList = (key: string): IssueListView => `epic:${key}`;

/** The list of a project's issues (its page). */
export const projectList = (key: string): IssueListView => `project:${key}`;

/**
 * One release's issues across projects (its page), by `releaseKey`: `4.2`
 * and `v4.2.0` are both `release:#4.2`.
 */
export const releaseList = (key: string): IssueListView => `release:${key}`;

/** The Releases page's list: its releases' lists together (`releaseLanes`). */
export const RELEASES_LIST: IssueListView = 'releases';

/** A project's done issues, older ones too (its page's figures and burn-up). */
export const projectDoneList = (key: string): IssueListView =>
  `project-done:${key}`;

/**
 * What rules look at: the involved set, issues the user was @mentioned on,
 * and Inbox's own issues.
 */
export const RULE_SCOPE: IssueListView[] = [
  'involved',
  'mentioned',
  'needs-me',
];

interface Spec<P, R> {
  params: P;
  result: R;
}

export interface QueryMap {
  /** Issues in one of the app's lists, most recently updated first. */
  issueList: Spec<{ view: IssueListView }, Issue[]>;
  /** The user's worklogs in one week (Monday, YYYY-MM-DD), by start time. */
  worklogs: Spec<{ week: string }, Worklog[]>;
  /** One of the user's worklogs by id, whatever its week; null when not stored. */
  worklog: Spec<{ id: string }, Worklog | null>;
  /** The inbox, as of now. */
  inbox: Spec<Record<string, never>, Inbox>;
  /**
   * The user's activity from `from` up to `to` (YYYY-MM-DD, `to` not
   * included): own Jira events, worklogs and commits (docs/plans/activity.md).
   */
  activity: Spec<{ from: string; to: string }, Activity>;
  /**
   * The issues the user worked on this week, this month and last month:
   * logged work on, moved, commented on, edited or was assigned (the filter
   * bar's Worked on, docs/epic-page.md › Filters).
   */
  workedOn: Spec<Record<string, never>, WorkedOn>;
  /**
   * When each of these issues became the user's, went into progress and
   * ended (`shared/issue-times.ts`), by key: My work's and Standup's
   * Timeline. From stored events only, so offline too.
   */
  issueTimes: Spec<{ keys: string[] }, Record<string, IssueTimes>>;
  /** Timesheet drafts from `from` up to `to` (YYYY-MM-DD, `to` not included), by start. */
  worklogDrafts: Spec<{ from: string; to: string }, WorklogDraft[]>;
  /** One draft or timer's entry by id, as `worklogDrafts` has it; null when gone. */
  worklogDraft: Spec<{ id: string }, WorklogDraft | null>;
  /**
   * Whether the drafts in a range still hold: why not (new signals, logged
   * time changed other than by accepting them), or null.
   */
  worklogDraftsStatus: Spec<
    { from: string; to: string },
    { stale: string | null }
  >;
  /**
   * Standup notes for a day (YYYY-MM-DD): the last working day's work, what
   * goes on today, what blocks the user (docs/plans/standup.md).
   */
  standup: Spec<{ date: string }, Standup>;
  /** The standup's issues as stored, each once (Blockers', Yesterday's, Today's). */
  standupIssues: Spec<{ date: string }, Issue[]>;
  /**
   * Full-text search of stored issues: every word of `text` in the key,
   * summary, description or comments (the last word as a prefix), best
   * first, with an excerpt when the match is in the description or comments.
   */
  searchIssues: Spec<{ text: string; limit?: number }, Page<IssueSearchResult>>;
  /**
   * Stored issues whose key and summary hold every word of `text`, the key
   * typed first, then the newest: a menu's field (`#`), fast as you type.
   */
  findIssues: Spec<{ text: string; limit?: number }, Page<Issue>>;
  /**
   * The Search page's Comments: stored comments and descriptions holding
   * the words of `text`, on the issues its operators let through, each with
   * the line holding the most of them, marked; most words first, then the
   * newest (`shared/search-page.ts`).
   */
  searchComments: Spec<
    { text: string; limit?: number },
    Page<CommentSearchHit>
  >;
  /** The Search page's Decisions: decision records holding the words of `text`, best first. */
  searchDecisions: Spec<
    { text: string; limit?: number },
    DecisionSearchMatch[]
  >;
  /**
   * Stored comments, newest first, by who wrote them (`author`) and who
   * they @-mention (`mentions`), kept apart; in an epic or project, since a
   * time.
   */
  comments: Spec<CommentFilter, FoundComments>;
  /** Every rule in list order, with match counts (Keep history for), and recent runs. */
  rules: Spec<Record<string, never>, RulesData>;
  /** The newest applied runs one rule matched in, newest first (a rule chat's context). */
  ruleRuns: Spec<{ id: string } & PageParams, Page<RuleRunEntry>>;
  /**
   * Rules' Jira actions waiting for the user, oldest first: reviewed with
   * the change sets and MCP requests, in their dialog and `N to review`;
   * never Inbox.
   */
  ruleAsks: Spec<Record<string, never>, PendingRuleAsk[]>;
  /** Statuses of the projects the user has issues in. */
  projectStatuses: Spec<Record<string, never>, ProjectStatuses[]>;
  /** Desktop notifications shown, newest first, a page at a time (`before`: an id). */
  notifications: Spec<PageParams, Page<NotificationEntry>>;
  /**
   * Every stored event on one issue (Keep history for), oldest first, with its level
   * and the rules that decided it.
   */
  issueActivity: Spec<{ key: string }, InboxEvent[]>;
  /**
   * One issue in full: stored fields, the description and comment thread,
   * remote links and development (topic `issue:KEY`, fetched on first read),
   * links added in the app, and recent activity.
   */
  issueDetails: Spec<{ key: string }, IssueDetails | null>;
  /**
   * One issue's fields and what can change them, without its text, thread or
   * history: for reading a value or building a menu.
   */
  issueFields: Spec<{ key: string }, IssueFields | null>;
  /**
   * An epic's issues (all of them, topic `list:epic:KEY`, fetched on first
   * read) and what they add up to: progress by status, releases.
   */
  epicPage: Spec<{ key: string }, EpicPage>;
  /**
   * The status changes of an epic's or a project's issues (`list`:
   * `epic:KEY`, `project:PAY`, what its burn-up counts), by key, oldest
   * first (topic `status-history:<list>`): read from Jira's changelogs only
   * while the burn-up draws a status line, so only that read fetches them.
   */
  statusHistory: Spec<{ list: IssueListView }, Record<string, StatusMove[]>>;
  /**
   * A project's progress, releases, epics and open / unassigned counts, over
   * its own list (topic `list:project:KEY`, fetched on first read) and its
   * epics' stored lists (`projectSummary`).
   */
  projectPage: Spec<{ key: string }, ProjectPage>;
  /** Live values for the Settings modal. */
  settingsInfo: Spec<Record<string, never>, SettingsInfo>;

  // Assistant (docs/assistant.md)
  /** Every skill, in list order. */
  skills: Spec<Record<string, never>, Skill[]>;
  /** Conversations, most recently updated first, filtered for the Assistant page. */
  conversations: Spec<{ filter?: ConversationFilter }, ConversationSummary[]>;
  /** One conversation with its messages; null when it's gone. */
  conversation: Spec<{ id: string }, ConversationDetail | null>;
  /**
   * The rich-text fields on the issue's edit screen with their values,
   * in the screen's order (topic `issue:KEY`, read with the issue).
   */
  issueRichFields: Spec<{ key: string }, IssueRichField[]>;
  /** The site's rich-text custom fields (a skill's target picker). */
  richTextFields: Spec<Record<string, never>, RichTextField[]>;
  /**
   * Someone the app has seen (assignee, reporter, author), by account id;
   * null when it hasn't: what an MCP approval calls them.
   */
  person: Spec<{ id: string }, Person | null>;
  /** Everyone the app has seen in Jira, the most often seen first. */
  people: Spec<Record<string, never>, Person[]>;
  /**
   * The Assistant's work on an issue's text fields: the suggestion waiting
   * in each tab, the Activity entries, each field's origin line
   * (docs/assistant.md › Field suggestions).
   */
  issueFieldAssistant: Spec<{ key: string }, IssueFieldAssistant>;
  /**
   * Backlinks (docs/plans/notion-obsidian.md § 1): every stored place
   * naming the issue's key, other issues' descriptions, comments and
   * rich-text fields (newest issue first); each says whether its issue is
   * linked to this one. Topic `search`, as any issue's text may name it.
   */
  issueMentions: Spec<{ key: string }, IssueMention[]>;
  /**
   * The error log (docs/data-layer.md › Error log), newest first by when each
   * last happened, a page at a time: by source, since a time, about an issue.
   */
  errors: Spec<ErrorsQuery, ErrorsPage>;
  /**
   * What the browser bridge captured (docs/plans/browser-bridge.md ›
   * Captures): screenshots, network recordings and videos, newest first.
   * The app's, whichever account shows.
   */
  captures: Spec<void, Capture[]>;
  /**
   * Change sets waiting for review, oldest first (docs/plans/change-sets.md):
   * the review dialog's and the title bar's `N to review`.
   */
  changeSets: Spec<Record<string, never>, ChangeSet[]>;
  /**
   * An epic's decision record, newest first (docs/plans/decision-record.md):
   * its rail's Decisions and MCP's `list_decisions`. Local only.
   */
  decisions: Spec<{ epicKey: string }, Decision[]>;
  /**
   * MCP clients' writes waiting for approval, oldest first
   * (docs/mcp-server.md › Modes and approval): reviewed with the change sets,
   * in the same dialog and the title bar's `N to review`; never Inbox.
   */
  mcpRequests: Spec<Record<string, never>, PendingMcpRequest[]>;
  /**
   * The handover before the user's own day off (shared/handover.ts): on the
   * last working day before one, which of their open issues others wait on
   * and why, and a comment for each. `date` defaults to today.
   */
  handover: Spec<
    | {
        date?: string;
      }
    | undefined,
    Handover
  >;
  /**
   * What the stored record says about picking up each issue
   * (docs/plans/triage-suggestions.md): its epic, assignee and issues with
   * the same words, each with its evidence; dismissed values left out.
   */
  triageSuggestions: Spec<{ keys: string[] }, TriageSuggestions>;
  /**
   * A release's readiness (a fix version of a project): what's still open,
   * done but not in its git tag, in the tag but not in the release, and its
   * notes draft as edited here (`shared/release-readiness.ts`).
   */
  releaseReadiness: Spec<
    { project: string; release: string },
    ReleaseReadinessPage
  >;
  /**
   * One release across every project it's in (docs/plans/releases.md), by
   * any of its names or its key (`4.2`, `v4.2.0`, `#4.2`): each project's
   * readiness, the totals and the dates, from its own list (topic
   * `list:release:#4.2`, fetched on first read).
   */
  releasePage: Spec<{ release: string }, ReleasePage>;
  /**
   * A release's issues as its Timeline reads them (docs/plans/releases.md ›
   * Timeline): each with what a burn-up and a Gantt read, and the epics
   * holding them, each with only the release's issues. An epic not stored
   * has no row; its issues still count in `children`.
   */
  releaseRoadmap: Spec<{ release: string }, ReleaseRoadmap>;
  /**
   * Every project's upcoming releases, merged by release, soonest first
   * (`upcomingReleases`): what Go to Release offers.
   */
  releases: Spec<Record<string, never>, UpcomingRelease[]>; // left behind marked (`standingReleases`)
  /**
   * The Releases page's releases: each project's shipped, current and next,
   * merged, in date order (`releaseLanes`).
   */
  releaseLanes: Spec<Record<string, never>, ReleaseLane[]>;
}

/** A release's Timeline: its issues, and the epics holding them. */
export interface ReleaseRoadmap {
  children: EpicChild[];
  /** Each stored epic holding any, with those alone; by key. */
  epics: ProjectEpic[];
}

/**
 * One release across projects, its progress by status kind (issue counts)
 * and its notes draft, each project's in turn (`releaseNotesAcross`).
 */
export interface ReleasePage extends ReleaseAcross {
  progress: EpicProgress;
  notes: ReleaseNotesGroup[];
}

/** A release's readiness and its notes draft. */
export interface ReleaseReadinessPage {
  readiness: ReleaseReadiness;
  notes: ReleaseNotesGroup[];
}

export type QueryName = keyof QueryMap;
export type QueryParams<Q extends QueryName> = QueryMap[Q]['params'];
export type QueryResult<Q extends QueryName> = QueryMap[Q]['result'];

export const QUERY_TOPICS: {
  [Q in QueryName]: (params: QueryParams<Q>) => Topic;
} = {
  issueList: ({ view }) => topics.list(view),
  worklogs: ({ week }) => topics.worklogs(week),
  // Its week's topic is the result's `dependsOn`, known once read.
  worklog: () => topics.activity(),
  inbox: () => topics.inbox(),
  activity: () => topics.activity(),
  workedOn: () => topics.activity(),
  issueTimes: () => topics.activity(),
  worklogDrafts: () => topics.drafts(),
  worklogDraft: () => topics.drafts(),
  worklogDraftsStatus: () => topics.drafts(),
  standup: () => topics.standup(),
  standupIssues: () => topics.standup(),
  searchIssues: () => topics.search(),
  findIssues: () => topics.search(),
  searchComments: () => topics.search(),
  searchDecisions: () => topics.decisions(),
  comments: () => topics.search(),
  rules: () => topics.rules(),
  ruleRuns: () => topics.rules(),
  ruleAsks: () => topics.inbox(),
  projectStatuses: () => topics.statuses(),
  notifications: () => topics.notifications(),
  issueActivity: () => topics.inbox(),
  settingsInfo: () => topics.settings(),
  issueDetails: ({ key }) => topics.issue(key),
  issueFields: ({ key }) => topics.issue(key),
  epicPage: ({ key }) => topics.list(epicList(key)),
  statusHistory: ({ list }) => topics.statusHistory(list),
  projectPage: ({ key }) => topics.list(projectList(key)),
  skills: () => topics.skills(),
  conversations: () => topics.conversations(),
  conversation: () => topics.conversations(),
  issueRichFields: ({ key }) => topics.issue(key),
  richTextFields: () => topics.settings(),
  person: () => topics.search(),
  people: () => topics.search(),
  issueFieldAssistant: () => topics.conversations(),
  issueMentions: () => topics.search(),
  errors: () => topics.errors(),
  captures: () => topics.captures(),
  changeSets: () => topics.changes(),
  decisions: () => topics.decisions(),
  mcpRequests: () => topics.requests(),
  handover: () => topics.handover(),
  triageSuggestions: () => topics.list('triage'),
  releaseReadiness: ({ project }) => topics.list(projectList(project)),
  releasePage: ({ release }) => topics.list(releaseList(releaseKey(release))),
  releases: () => topics.releases(),
  releaseLanes: () => topics.releases(),
  releaseRoadmap: ({ release }) =>
    topics.list(releaseList(releaseKey(release))),
};

export function isQueryName(value: unknown): value is QueryName {
  return typeof value === 'string' && Object.hasOwn(QUERY_TOPICS, value);
}

/**
 * Params from outside typed code (IPC, a stored MCP request) taken as the query's.
 * Only their shape is checked before (`isParams`) and each query checks its
 * own fields, so this is the one place they're taken on trust.
 */
export const paramsOfQuery = <Q extends QueryName>(
  _query: Q,
  params: unknown,
) => params as QueryParams<Q>;
