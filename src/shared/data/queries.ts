// The read registry: each query's params, result, and the topic it reads.
// Main implements every entry (src/main/data); renderers call them by name
// through data hooks, MCP tools through the same implementations.

import type { Activity } from '../activity';
import type { Standup } from '../standup';
import type { Handover } from '../handover';
import type { TurnTiming } from '../assistant';
import type { Inbox, InboxEvent } from './inbox';
import type {
  EpicPage,
  IssueDetails,
  IssueFields,
  ProjectPage,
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
import type {
  CodeIssues,
  IssueCode,
  SearchHit,
  SearchResult,
  Topic as KnowledgeTopic,
  TopicPage,
} from '../knowledge/api';
import type { DocSearchHit } from '../knowledge/api';
import type { DocRead, DocSources } from '../docs/reads';
import type { IssueDocs } from '../docs/model';
import type { IssueMention } from '../mentions';
import type { IssueRichField, RichTextField } from '../rich-fields';
import type { SettingsInfo } from '../settings';
import type { ProjectStatuses, RulesData } from './rules';
import type { RuleRunEntry } from '../rules/run';
import type { ErrorsPage, ErrorsQuery } from '../errors';
import type { ChangeSet } from '../change-sets/model';
import type { Decision } from '../decisions';
import type { ReleaseNotesGroup, ReleaseReadiness } from '../release-readiness';
import type { CommentSearchHit, DocsSearchResult } from '../search-page';
import type { PendingMcpRequest } from '../mcp';
import type { BounceBacks, BugHotspots, BugRangeKind } from '../bug-evidence';
import type {
  AuthorLastCommit,
  FileAuthors,
  RelatedIssue,
} from '../knowledge/api';
import type { TriageSuggestions } from '../triage/suggest';
import type { WaitingOn } from '../waiting';
import { topics, type IssueListView, type Topic } from './topics';
import type { IssueEvidence } from '../knowledge/evidence';

export type { IssueListView };
export type {
  EpicChild,
  EpicPage,
  IssueDetails,
  IssueFields,
  ProjectEpic,
  ProjectPage,
} from './issue-models';

/** The list of an epic's issues. */
export const epicList = (key: string): IssueListView => `epic:${key}`;

/** The list of a project's issues (its page). */
export const projectList = (key: string): IssueListView => `project:${key}`;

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
  searchIssues: Spec<{ text: string; limit?: number }, IssueSearchResult[]>;
  /**
   * Stored issues whose key and summary hold every word of `text`, the key
   * typed first, then the newest: a menu's field (`#`), fast as you type.
   */
  findIssues: Spec<{ text: string; limit?: number }, Issue[]>;
  /**
   * The Search page's Comments: stored comments and descriptions holding
   * the words of `text`, on the issues its operators let through, each with
   * the line holding the most of them, marked; most words first, then the
   * newest (`shared/search-page.ts`).
   */
  searchComments: Spec<{ text: string; limit?: number }, CommentSearchHit[]>;
  /**
   * The Search page's Docs: fetched docs (each once, at its best section)
   * and decision records holding the words of `text`, best first.
   */
  searchDocs: Spec<{ text: string; limit?: number }, DocsSearchResult>;
  /**
   * Stored comments, newest first, by who wrote them (`author`) and who
   * they @-mention (`mentions`), kept apart; in an epic or project, since a
   * time.
   */
  comments: Spec<CommentFilter, FoundComments>;
  /** Every rule in list order, with match counts (Keep history for), and recent runs. */
  rules: Spec<Record<string, never>, RulesData>;
  /** The newest applied runs one rule matched in, newest first (a rule chat's context). */
  ruleRuns: Spec<{ id: string; limit?: number }, RuleRunEntry[]>;
  /** One rule's matches within Keep history for, newest first. */
  /** What re-sorting stored events with the current rules would change. */
  /** Statuses of the projects the user has issues in. */
  projectStatuses: Spec<Record<string, never>, ProjectStatuses[]>;
  /** Desktop notifications shown, newest first. */
  notifications: Spec<{ limit?: number }, NotificationEntry[]>;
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
  /** The newest answers' timings, newest first: Settings › Model. */
  turnTimings: Spec<{ limit?: number }, TurnTiming[]>;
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
   * An issue's code (docs/plans/product-knowledge.md): the commits naming
   * its key, the files they changed, the releases holding them and the
   * issues related by evidence; null for an issue knowledge hasn't read.
   */
  knowledgeIssueCode: Spec<{ key: string }, IssueCode | null>;
  /** What changed a file, or a folder (`path` ending in `/`), and the issues it names. */
  knowledgeCodeIssues: Spec<{ repo?: string; path: string }, CodeIssues>;
  /** Topics: epics, components and labels, most linked code first; `filter` matches names. */
  knowledgeTopics: Spec<{ filter?: string }, KnowledgeTopic[]>;
  /** One topic: its issues, code, releases and timeline; null when gone. */
  knowledgeTopic: Spec<{ id: string }, TopicPage | null>;
  /**
   * Passages that match words (of these kinds only, when given), and files
   * whose path does. With search's embedding model on this computer, also
   * passages near in meaning, fused with the word matches
   * (docs/plans/hybrid-search.md); `mode: 'words'` searches words alone.
   */
  knowledgeSearch: Spec<
    { text: string; kinds?: SearchHit['kind'][]; mode?: 'auto' | 'words' },
    SearchResult
  >;
  /**
   * Doc passages that match words (docs/plans/doc-sources.md), best first,
   * at most `k`; only these docs' (by id, their address), when given.
   */
  knowledgeDocSearch: Spec<
    { text: string; docIds?: string[]; k?: number },
    DocSearchHit[]
  >;
  /** Project docs (one project's, when given) and every doc's last fetch. */
  docSources: Spec<{ project?: string }, DocSources>;
  /** The docs an issue sees: its own, its epic's, its project's; null when it isn't stored. */
  issueDocs: Spec<{ key: string }, IssueDocs | null>;
  /** A doc's latest snapshot, whole or one section; null when never fetched. */
  docRead: Spec<{ docId: string; section?: string }, DocRead | null>;
  /**
   * Backlinks (docs/plans/notion-obsidian.md § 1): every stored place
   * naming the issue's key, other issues' descriptions, comments and
   * rich-text fields (newest issue first), then the commits product
   * knowledge links to it; each says whether its issue is linked to this
   * one. Topic `search`, as any issue's text may name it.
   */
  issueMentions: Spec<{ key: string }, IssueMention[]>;
  /**
   * The error log (docs/data-layer.md › Error log), newest first by when each
   * last happened, a page at a time: by source, since a time, about an issue.
   */
  errors: Spec<ErrorsQuery, ErrorsPage>;
  /**
   * Change sets waiting for review, oldest first (docs/plans/change-sets.md):
   * the review dialog's and the title bar's `N to review`.
   */
  changeSets: Spec<Record<string, never>, ChangeSet[]>;
  /**
   * An epic's decision record, newest first (docs/plans/decision-record.md):
   * its rail's Decisions and MCP's `decisions_list`. Local only.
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
  handover: Spec<{ date?: string } | undefined, Handover>;
  /**
   * A project's bug hot spots over a range (30 or 90 days, since its last
   * release): files changed by commits naming a Bug, most bugs first, and
   * bugs created per component with how many were reopened
   * (`shared/bug-evidence.ts`). From product knowledge's log.
   */
  bugHotspots: Spec<{ projectKey: string; range?: BugRangeKind }, BugHotspots>;
  /**
   * A project's issues that were reopened, or moved between the same two
   * statuses 3 or more times, over a range, the latest first.
   */
  bounceBacks: Spec<{ projectKey: string; range?: BugRangeKind }, BounceBacks>;
  /**
   * An issue's evidence from its code (docs/plans/product-knowledge.md ›
   * 10): the closed issues a bug may be a regression of (less those marked
   * Not related), the closed work its commits may affect, and whether they
   * changed tests; null for an issue knowledge hasn't read.
   */
  knowledgeIssueEvidence: Spec<{ key: string }, IssueEvidence | null>;
  /**
   * The possible regressions of these issues (the bugs among them), as
   * their causes' keys by bug: what the rules' Possible regression reads.
   */
  knowledgeRegressions: Spec<{ keys: string[] }, Record<string, string[]>>;
  /**
   * Who committed to the files each group of issues' commits changed, most
   * commits first (product knowledge): Triage's Assignee and Inbox's Who
   * else knows this code.
   */
  knowledgeFileAuthors: Spec<{ groups: string[][] }, FileAuthors[]>;
  /** The issues related to each of these by evidence (names, shared files). */
  knowledgeRelated: Spec<{ keys: string[] }, Record<string, RelatedIssue[]>>;
  /** Each commit author's newest commit, by their email, else their name. */
  knowledgeLastCommits: Spec<Record<string, never>, AuthorLastCommit[]>;
  /**
   * What the stored record says about picking up each issue
   * (docs/plans/triage-suggestions.md): its epic, assignee and issues with
   * the same words, each with its evidence; dismissed values left out.
   */
  triageSuggestions: Spec<{ keys: string[] }, TriageSuggestions>;
  /**
   * Whom an issue waits on and how quiet they've been (Inbox's Quiet
   * reviewer): the facts, and who else knows its code; null when it waits
   * on nobody.
   */
  waitingOn: Spec<{ key: string }, WaitingOn | null>;
  /**
   * A release's readiness (a fix version of a project): what's still open,
   * done but not in its git tag, in the tag but not in the release, and its
   * notes draft as edited here (`shared/release-readiness.ts`).
   */
  releaseReadiness: Spec<
    { project: string; release: string },
    ReleaseReadinessPage
  >;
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
  inbox: () => topics.inbox(),
  activity: () => topics.activity(),
  workedOn: () => topics.activity(),
  issueTimes: () => topics.activity(),
  worklogDrafts: () => topics.drafts(),
  worklogDraftsStatus: () => topics.drafts(),
  standup: () => topics.standup(),
  standupIssues: () => topics.standup(),
  searchIssues: () => topics.search(),
  findIssues: () => topics.search(),
  searchComments: () => topics.search(),
  searchDocs: () => topics.knowledge(),
  comments: () => topics.search(),
  rules: () => topics.rules(),
  ruleRuns: () => topics.rules(),
  projectStatuses: () => topics.statuses(),
  notifications: () => topics.notifications(),
  issueActivity: () => topics.inbox(),
  settingsInfo: () => topics.settings(),
  issueDetails: ({ key }) => topics.issue(key),
  issueFields: ({ key }) => topics.issue(key),
  epicPage: ({ key }) => topics.list(epicList(key)),
  projectPage: ({ key }) => topics.list(projectList(key)),
  skills: () => topics.skills(),
  conversations: () => topics.conversations(),
  turnTimings: () => topics.conversations(),
  conversation: () => topics.conversations(),
  issueRichFields: ({ key }) => topics.issue(key),
  richTextFields: () => topics.settings(),
  person: () => topics.search(),
  people: () => topics.search(),
  issueFieldAssistant: () => topics.conversations(),
  knowledgeIssueCode: () => topics.knowledge(),
  knowledgeCodeIssues: () => topics.knowledge(),
  knowledgeTopics: () => topics.knowledge(),
  knowledgeTopic: () => topics.knowledge(),
  knowledgeSearch: () => topics.knowledge(),
  knowledgeDocSearch: () => topics.knowledge(),
  docSources: () => topics.knowledge(),
  issueDocs: ({ key }) => topics.issue(key),
  docRead: () => topics.knowledge(),
  issueMentions: () => topics.search(),
  errors: () => topics.errors(),
  changeSets: () => topics.changes(),
  decisions: () => topics.decisions(),
  mcpRequests: () => topics.requests(),
  handover: () => topics.handover(),
  bugHotspots: () => topics.knowledge(),
  bounceBacks: () => topics.knowledge(),
  knowledgeIssueEvidence: () => topics.knowledge(),
  knowledgeRegressions: () => topics.knowledge(),
  knowledgeFileAuthors: () => topics.knowledge(),
  knowledgeRelated: () => topics.knowledge(),
  knowledgeLastCommits: () => topics.knowledge(),
  triageSuggestions: () => topics.list('triage'),
  waitingOn: () => topics.inbox(),
  releaseReadiness: ({ project }) => topics.list(projectList(project)),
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
