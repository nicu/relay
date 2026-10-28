// The read registry: each query's params, result, and the topic it reads.
// Main implements every entry (src/main/data); renderers call them by name
// through data hooks, MCP tools through the same implementations.

import type { Activity } from '../activity';
import type { TurnTiming } from '../assistant';
import type { AnalyzerInput, AnalyzerPreview } from '../analyzer';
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
  IssueLinkType,
  Worklog,
  WorklogDraft,
} from './models';
import type { NotificationEntry } from './notifications';
import type {
  ConversationDetail,
  ConversationFilter,
  ConversationSummary,
} from '../conversations';
import type { EpicProgress, EpicRelease } from '../epic';
import type { IssueFieldAssistant } from '../field-suggestions';
import type {
  MailFactsFilter,
  MailIntakePreview,
  MailMessageFacts,
  MailThreadDetail,
  MailThreadFacts,
  MailThreadSummary,
} from '../mail';
import type { Recipe } from '../recipes';
import type { Rule } from '../rules/model';
import type { IssueRichField, RichTextField } from '../rich-fields';
import type { SettingsInfo } from '../settings';
import type { ProjectStatuses, RulesData } from './rules';
import type { RuleRunEntry } from '../rules/run';
import { topics, type Topic } from './topics';

/**
 * The app's issue lists (shared/involvement.ts names the sets): My work
 * (`assigned`), everything you're involved in (`involved`, which holds My
 * work), the latest `issues.jqlSearch` results, and issues looked up in Jira
 * from ⌘K (`issues.lookup`), kept a while.
 */
export type IssueListView =
  | 'assigned'
  | 'involved'
  /**
   * Issues outside the involved set where someone @mentioned the user
   * within the keep window (shared/involvement.ts), synced with the inbox.
   */
  | 'mentioned'
  | 'jql'
  | 'searched'
  /** Draft issues (shared/new-issue.ts): made here, held until published. */
  | 'drafts'
  /** Open tabs and recent issues (shared/tabs.ts): kept stored while listed. */
  | 'tabs'
  /**
   * Issues of Inbox's items: kept stored while listed, whatever the
   * involved set and the keep window let go, since Inbox never expires.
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
   * An epic's issues (all of them, topic `list:epic:KEY`, fetched on first
   * read) and what they add up to: progress by status, releases.
   */
  epicPage: Spec<{ key: string }, EpicPage>;
  /** Live values for the Settings modal. */
  settingsInfo: Spec<Record<string, never>, SettingsInfo>;

  // Assistant (docs/assistant.md)
  /** Every recipe, in list order. */
  recipes: Spec<Record<string, never>, Recipe[]>;
  /** Conversations, most recently updated first, filtered for the Assistant page. */
  conversations: Spec<{ filter?: ConversationFilter }, ConversationSummary[]>;
  /** The newest answers' timings, newest first: Settings › Model. */
  turnTimings: Spec<{ limit?: number }, TurnTiming[]>;
  /** One conversation with its messages; null when it's gone. */
  conversation: Spec<{ id: string }, ConversationDetail | null>;
  /** An issue's conversation (its most recent), for its Assistant tab; null: none yet. */
  issueConversation: Spec<{ key: string }, ConversationDetail | null>;
  /**
   * The rich-text fields on the issue's edit screen with their values,
   * in the screen's order (topic `issue:KEY`, read with the issue).
   */
  issueRichFields: Spec<{ key: string }, IssueRichField[]>;
  /** The site's rich-text custom fields (a recipe's target picker). */
  richTextFields: Spec<Record<string, never>, RichTextField[]>;
  /**
   * The Assistant's work on an issue's text fields: the suggestion waiting
   * in each tab, the Activity entries, each field's origin line
   * (docs/assistant.md › Field suggestions).
   */
  issueFieldAssistant: Spec<{ key: string }, IssueFieldAssistant>;

  /**
   * Develop › Analyzer: a pasted text read as the analyzer would read it,
   * with the vocabulary and similar issues, kept nowhere.
   */
  analyzerPreview: Spec<AnalyzerInput, AnalyzerPreview>;

  // Mail (docs/plans/email.md; local only)
  /** Threads with a message intake picked (or a link), newest first. */
  mailThreads: Spec<Record<string, never>, MailThreadSummary[]>;
  /** One thread with its messages as text, oldest first; null when it's gone. */
  mailThread: Spec<{ id: string }, MailThreadDetail | null>;
  /**
   * An intake rule's dry run over the stored envelopes of the last 30 days,
   * the rule in its place among the saved ones: "picks 42 of 1 310".
   */
  mailIntakePreview: Spec<{ rule: Rule }, MailIntakePreview>;
  /**
   * An issue's Conversations: the threads linked to it (links not
   * dismissed), newest first.
   */
  issueMailThreads: Spec<{ key: string }, MailThreadSummary[]>;
  /**
   * Threads as a model may see them (docs/plans/email.md › The LLM
   * boundary): ids, dates, linked keys and their latest `MailFacts`, newest
   * first. The Assistant and MCP read mail only through these two.
   */
  mailThreadFacts: Spec<MailFactsFilter, MailThreadFacts[]>;
  /** A thread's analysed messages as `MailFacts`, oldest first; null when it's gone. */
  mailMessageFacts: Spec<{ threadId: string }, MailMessageFacts[] | null>;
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
  /** Component names (the Assistant's repository mapping). */
  components: string[];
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
  /** The site's issue link types (kept for offline; Jira's defaults until read). */
  linkTypes: IssueLinkType[];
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
  /** When Jira resolved it (epoch ms), for the Timeline's burn-up. */
  resolvedAt?: number;
  /** Jira's "Start date" (YYYY-MM-DD), for the Gantt (with `dueDate`). */
  startDate?: string;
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
  activity: () => topics.activity(),
  worklogDrafts: () => topics.drafts(),
  worklogDraftsStatus: () => topics.drafts(),
  searchIssues: () => topics.search(),
  findIssues: () => topics.search(),
  rules: () => topics.rules(),
  ruleRuns: () => topics.rules(),
  projectStatuses: () => topics.statuses(),
  notifications: () => topics.notifications(),
  issueActivity: () => topics.inbox(),
  settingsInfo: () => topics.settings(),
  issueDetails: ({ key }) => topics.issue(key),
  epicPage: ({ key }) => topics.list(epicList(key)),
  recipes: () => topics.recipes(),
  conversations: () => topics.conversations(),
  turnTimings: () => topics.conversations(),
  conversation: () => topics.conversations(),
  issueConversation: () => topics.conversations(),
  issueRichFields: ({ key }) => topics.issue(key),
  richTextFields: () => topics.settings(),
  issueFieldAssistant: () => topics.conversations(),
  analyzerPreview: () => topics.search(),
  mailThreads: () => topics.mail(),
  mailThread: () => topics.mail(),
  mailIntakePreview: () => topics.mail(),
  issueMailThreads: () => topics.mail(),
  mailThreadFacts: () => topics.mail(),
  mailMessageFacts: () => topics.mail(),
};

export function isQueryName(value: unknown): value is QueryName {
  return typeof value === 'string' && Object.hasOwn(QUERY_TOPICS, value);
}
