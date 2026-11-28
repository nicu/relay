// The read registry: each query's params, result, and the topic it reads.
// Main implements every entry (src/main/data); renderers call them by name
// through data hooks, MCP tools through the same implementations.

import { parseInput, type QueryDefinition, type SpecsOf } from '../operations';
import { ACTIVITY_QUERIES } from '../features/activity/operations';
import { CONVERSATION_QUERIES } from '../features/conversations/operations';
import { DECISION_QUERIES } from '../features/decisions/operations';
import { ERROR_QUERIES } from '../features/errors/operations';
import { INBOX_QUERIES } from '../features/inbox/operations';
import { ISSUE_QUERIES } from '../features/issues/reads';
import { RELEASE_QUERIES } from '../features/releases/operations';
import { RULE_QUERIES } from '../features/rules/operations';
import { SKILL_QUERIES } from '../features/skills/operations';
import { WORKLOG_QUERIES } from '../features/worklogs/operations';
import type { EpicChild, ProjectEpic } from './issue-models';
import type { IssueFieldAssistant } from '../field-suggestions';
import type { SettingsInfo } from '../settings';
import type { PendingRuleAsk } from './rules';
import type { Capture } from '../captures';
import type { ChangeSet } from '../change-sets/model';
import type { EpicProgress } from '../epic';
import {
  type ReleaseAcross,
  type ReleaseNotesGroup,
  type ReleaseReadiness,
} from '../release-readiness';
import type { PendingMcpRequest } from '../mcp';
import { topics, type IssueListView, type Topic } from './topics';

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

// The lists' names, in topics.ts with the topics they name (feature
// definitions use them without loading this registry).
export {
  epicList,
  projectList,
  releaseList,
  RELEASES_LIST,
  projectDoneList,
  RULE_SCOPE,
} from './topics';

interface Spec<P, R> {
  params: P;
  result: R;
}

interface LegacyQueryMap {
  /**
   * Rules' Jira actions waiting for the user, oldest first: reviewed with
   * the change sets and MCP requests, in their dialog and `N to review`;
   * never Inbox.
   */
  ruleAsks: Spec<Record<string, never>, PendingRuleAsk[]>;
  /** Live values for the Settings modal. */
  settingsInfo: Spec<Record<string, never>, SettingsInfo>;

  // Assistant (docs/assistant.md)
  /**
   * The Assistant's work on an issue's text fields: the suggestion waiting
   * in each tab, the Activity entries, each field's origin line
   * (docs/assistant.md › Field suggestions).
   */
  issueFieldAssistant: Spec<{ key: string }, IssueFieldAssistant>;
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
   * MCP clients' writes waiting for approval, oldest first
   * (docs/mcp-server.md › Modes and approval): reviewed with the change sets,
   * in the same dialog and the title bar's `N to review`; never Inbox.
   */
  mcpRequests: Spec<Record<string, never>, PendingMcpRequest[]>;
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

/**
 * Every feature's query definitions (`src/shared/features/*`), parsed at
 * every door; the rest are still in the hand-written tables, until their
 * feature moves.
 */
const DEFINED_QUERIES = {
  ...ACTIVITY_QUERIES,
  ...CONVERSATION_QUERIES,
  ...DECISION_QUERIES,
  ...ERROR_QUERIES,
  ...INBOX_QUERIES,
  ...ISSUE_QUERIES,
  ...RELEASE_QUERIES,
  ...RULE_QUERIES,
  ...SKILL_QUERIES,
  ...WORKLOG_QUERIES,
};

export type QueryMap = LegacyQueryMap & SpecsOf<typeof DEFINED_QUERIES>;
export type QueryName = keyof QueryMap;
export type QueryParams<Q extends QueryName> = QueryMap[Q]['params'];
export type QueryResult<Q extends QueryName> = QueryMap[Q]['result'];

const LEGACY_QUERY_TOPICS: {
  [Q in keyof LegacyQueryMap]: (params: QueryParams<Q>) => Topic;
} = {
  // Its week's topic is the result's `dependsOn`, known once read.
  ruleAsks: () => topics.inbox(),
  settingsInfo: () => topics.settings(),
  issueFieldAssistant: () => topics.conversations(),
  captures: () => topics.captures(),
  changeSets: () => topics.changes(),
  mcpRequests: () => topics.requests(),
};

/** The topic each query reads. */
export const QUERY_TOPICS = {
  ...LEGACY_QUERY_TOPICS,
  ...Object.fromEntries(
    Object.entries(DEFINED_QUERIES as Record<string, QueryDefinition>).map(
      ([name, definition]) => [name, definition.topic],
    ),
  ),
} as { [Q in QueryName]: (params: QueryParams<Q>) => Topic };

export function isQueryName(value: unknown): value is QueryName {
  return typeof value === 'string' && Object.hasOwn(QUERY_TOPICS, value);
}

/**
 * Params from outside typed code (IPC, a plugin, the read worker), as the
 * query's: one its feature defines is parsed with its schema (`parseInput`,
 * throwing what was wrong); one not yet moved is taken on trust, after
 * `isParams` checked its shape, each query checking its own fields.
 */
export function paramsOfQuery<Q extends QueryName>(
  query: Q,
  params: unknown,
): QueryParams<Q> {
  const definition = (
    DEFINED_QUERIES as Partial<Record<QueryName, QueryDefinition>>
  )[query];
  return (
    definition ? parseInput(query, definition.input, params) : params
  ) as QueryParams<Q>;
}
