// The read registry: each query's params, result, and the topic it reads.
// Main implements every entry (src/main/data); renderers call them by name
// through data hooks, MCP tools through the same implementations.

import type { Inbox, InboxEvent } from './inbox';
import type { Issue, Worklog } from './models';
import type { NotificationEntry } from './notifications';
import type { SettingsInfo } from '../settings';
import type {
  ProjectStatuses,
  ResortPreview,
  RuleHitEntry,
  RulesData,
} from './rules';
import { topics, type Topic } from './topics';

/** The app's issue lists: assigned to you, and everything you're involved in. */
export type IssueListView = 'assigned' | 'involved';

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
   * Local issues whose key or summary contains `text` (case-insensitive):
   * key matches first, then summary prefixes, then the rest by recency.
   */
  searchIssues: Spec<{ text: string; limit?: number }, Issue[]>;
  /** Every rule in list order, with 30-day match counts, and recent runs. */
  rules: Spec<Record<string, never>, RulesData>;
  /** One rule's matches over the last 30 days, newest first. */
  ruleHits: Spec<{ ruleId: string }, RuleHitEntry[]>;
  /** What re-sorting stored events with the current rules would change. */
  resortPreview: Spec<Record<string, never>, ResortPreview>;
  /** Statuses of the projects the user has issues in. */
  projectStatuses: Spec<Record<string, never>, ProjectStatuses[]>;
  /** Desktop notifications shown, newest first. */
  notifications: Spec<{ limit?: number }, NotificationEntry[]>;
  /**
   * Every stored event on one issue (30 days), oldest first, with its level
   * and the rules that decided it.
   */
  issueActivity: Spec<{ key: string }, InboxEvent[]>;
  /** Live values for the Settings modal. */
  settingsInfo: Spec<Record<string, never>, SettingsInfo>;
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
  ruleHits: () => topics.rules(),
  resortPreview: () => topics.rules(),
  projectStatuses: () => topics.statuses(),
  notifications: () => topics.notifications(),
  issueActivity: () => topics.inbox(),
  settingsInfo: () => topics.settings(),
};

export function isQueryName(value: unknown): value is QueryName {
  return typeof value === 'string' && Object.hasOwn(QUERY_TOPICS, value);
}
