// The read registry: each query's params, result, and the topic it reads.
// Main implements every entry (src/main/data); renderers call them by name
// through data hooks, MCP tools through the same implementations.

import type { EditableField } from './mutations';
import type { SyncMarkers } from './outbox';
import type { Inbox, InboxEvent } from './inbox';
import type {
  Attachment,
  Issue,
  IssueComment,
  IssueDevelopment,
  IssueSearchResult,
  IssueStatus,
  IssueWorklog,
  IssueWebLink,
  RelatedIssue,
  Worklog,
} from './models';
import type { NotificationEntry } from './notifications';
import type { EpicProgress, EpicRelease } from '../epic';
import type { SettingsInfo } from '../settings';
import type { ProjectStatuses, RulesData } from './rules';
import { topics, type Topic } from './topics';

/**
 * The app's issue lists (shared/involvement.ts names the sets): My work
 * (`assigned`), everything you're involved in (`involved`, which holds My
 * work), the latest `issues.jqlSearch` results, and issues looked up in Jira
 * from ⌘K (`issues.lookup`, the Searched for page).
 */
export type IssueListView =
  | 'assigned'
  | 'involved'
  | 'jql'
  | 'searched'
  /** Open tabs and recent issues (shared/tabs.ts): kept stored while listed. */
  | 'tabs'
  /**
   * Issues of Needs me's items: kept stored while listed, whatever the
   * involved set and the keep window let go, since Needs me never expires.
   */
  | 'needs-me'
  /** Issues with changes not in Jira yet: kept stored until they're pushed. */
  | 'outbox'
  /**
   * Every issue in one epic (`epic:ONE-12`), whoever it's assigned to:
   * fetched when the epic's page reads it, kept while the epic is an open
   * or recent tab.
   */
  | `epic:${string}`;

/** The list of an epic's issues. */
export const epicList = (key: string): IssueListView => `epic:${key}`;

/** What rules look at: the involved set, and Needs me's own issues. */
export const RULE_SCOPE: IssueListView[] = ['involved', 'needs-me'];

interface Spec<P, R> {
  params: P;
  result: R;
}

export interface QueryMap {
  /** Issues in one of the app's lists, most recently updated first. */
  issueList: Spec<{ view: IssueListView }, Issue[]>;
  /** The user's worklogs in one week (Monday, YYYY-MM-DD), by start time. */
  worklogs: Spec<{ week: string }, Worklog[]>;
  /** The Needs me inbox, as of now. */
  inbox: Spec<Record<string, never>, Inbox>;
  /**
   * Full-text search of stored issues: every word of `text` in the key,
   * summary, description or comments (the last word as a prefix), best
   * first, with an excerpt when the match is in the description or comments.
   */
  searchIssues: Spec<{ text: string; limit?: number }, IssueSearchResult[]>;
  /** Every rule in list order, with match counts (Keep history for), and recent runs. */
  rules: Spec<Record<string, never>, RulesData>;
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
   * An epic's issues (all of them, topic `list:epic:KEY`, fetched on first
   * read) and what they add up to: progress by status, releases.
   */
  epicPage: Spec<{ key: string }, EpicPage>;
  /** Live values for the Settings modal. */
  settingsInfo: Spec<Record<string, never>, SettingsInfo>;
}

export interface IssueDetails {
  issue: Issue;
  /** Markdown; null until fetched, '' when empty. */
  description: string | null;
  /** Oldest first; empty until fetched. */
  comments: IssueComment[];
  /** Oldest first; empty until fetched. Rich text refers to them by name. */
  attachments: Attachment[];
  /** Everyone's time on the issue, by start; empty until fetched. */
  worklogs: IssueWorklog[];
  /** Stored events (Keep history for), oldest first, with levels. */
  activity: InboxEvent[];
  /** When description and comments were last fetched. */
  detailsSyncedAt: number | null;
  /** The panel's labels besides status and epic. */
  assignee?: { id: string; name: string; avatarUrl?: string; isMe: boolean };
  priority?: string;
  /** The open sprint's name (active, else future); none: the backlog. */
  sprint?: string;
  reporter?: { id: string; name: string; avatarUrl?: string; isMe: boolean };
  /** Fix version names. */
  fixVersions: string[];
  labels: string[];
  /** Jira's "Start date" (YYYY-MM-DD), when the site has the field. */
  startDate?: string;
  /** The due date (YYYY-MM-DD): an epic's target. */
  dueDate?: string;
  /** Story points ("3 points") or original estimate ("2h"), as shown. */
  estimate?: string;
  /** Subtasks, parent, and Jira issue links ("Blocked by", "Relates to"…). */
  related: RelatedIssue[];
  /**
   * Remote links attached in Jira, links you added in the app, and links
   * found in the description/comments; de-duplicated by URL, local and Jira
   * first.
   */
  links: IssueWebLink[];
  /**
   * Jira's Development panel; null until fetched or when the site has no dev
   * tool integration.
   */
  development: IssueDevelopment | null;
  /**
   * When the user last opened this issue in the app (epoch ms), before the
   * current open: comments after it are new. Null: never opened.
   */
  seenAt: number | null;
  /**
   * What the status picker offers: the statuses the issue's workflow leads
   * to from its status, as last read; else (never read, or a move still
   * waiting) its project's statuses. The current one is left out.
   */
  statusChoices: IssueStatus[];
  /** A status, assignee or field change not in Jira yet, or refused. */
  pending: {
    status?: SyncMarkers;
    assignee?: SyncMarkers;
    fields: Partial<Record<EditableField, SyncMarkers>>;
  };
  /** Jira's rich text for the description (ADF), for the editor; null until read. */
  descriptionAdf: unknown;
  /** The priority field's choices (the site's, kept for offline). */
  priorityChoices: { id: string; name: string }[];
  /**
   * The epics it can be put in: the project's epics the app knows; empty
   * for a subtask or an epic, which can't.
   */
  epicChoices: { key: string; summary: string }[];
  /**
   * The sprint can change: the site's sprint field is known, and it isn't a
   * subtask (which goes with its parent) or an epic.
   */
  canSprint: boolean;
  /** The site has a "Start date" field (it can be set). */
  hasStartDate: boolean;
  /** Story points; null when the site's points field isn't known (yet). */
  points: { value: number | null } | null;
}

/** An issue in an epic, with what the epic page shows and sums. */
export interface EpicChild extends Issue {
  /** Story points, when the site has the field and the issue a value. */
  points?: number;
  /** As the issue page's: `assigneeOf` reads both. */
  assignee?: IssueDetails['assignee'];
  /** Fix version names. */
  fixVersions: string[];
  /** Its open (else first) pull request (`#1493`), once its development was read. */
  pullRequest?: string;
  /** When Jira resolved it (epoch ms), for the Timeline's burn-up. */
  resolvedAt?: number;
  /** Jira's "Start date" and "Due date" (YYYY-MM-DD), for the Gantt. */
  startDate?: string;
  dueDate?: string;
  /** Its open sprint's start and end days, as far as Jira set them. */
  sprint?: { start?: string; end?: string };
}

export interface EpicPage {
  /** Jira's order (oldest first); empty until fetched. */
  children: EpicChild[];
  progress: EpicProgress;
  /** The children's fix versions, by name. */
  releases: EpicRelease[];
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
  searchIssues: () => topics.search(),
  rules: () => topics.rules(),
  projectStatuses: () => topics.statuses(),
  notifications: () => topics.notifications(),
  issueActivity: () => topics.inbox(),
  settingsInfo: () => topics.settings(),
  issueDetails: ({ key }) => topics.issue(key),
  epicPage: ({ key }) => topics.list(epicList(key)),
};

export function isQueryName(value: unknown): value is QueryName {
  return typeof value === 'string' && Object.hasOwn(QUERY_TOPICS, value);
}
