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
import { ASSISTANT_QUERIES } from '../features/assistant/operations';
import { CAPTURE_QUERIES } from '../features/browser/operations';
import { REVIEW_QUERIES } from '../features/review/operations';
import { SETTINGS_QUERIES } from '../features/settings/operations';
import type { EpicChild, ProjectEpic } from './issue-models';
import type { EpicProgress } from '../epic';
import {
  type ReleaseAcross,
  type ReleaseNotesGroup,
  type ReleaseReadiness,
} from '../release-readiness';
import { type IssueListView, type Topic } from './topics';
import type { Source } from './tables';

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

/** Every feature's query definitions (`src/shared/features/*`), parsed at every door. */
const DEFINED_QUERIES = {
  ...ASSISTANT_QUERIES,
  ...CAPTURE_QUERIES,
  ...REVIEW_QUERIES,
  ...SETTINGS_QUERIES,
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

export type QueryMap = SpecsOf<typeof DEFINED_QUERIES>;
export type QueryName = keyof QueryMap;
export type QueryParams<Q extends QueryName> = QueryMap[Q]['params'];
export type QueryResult<Q extends QueryName> = QueryMap[Q]['result'];

/** Every query's definition, by name. */
export const QUERY_DEFINITIONS = DEFINED_QUERIES as unknown as Record<
  QueryName,
  QueryDefinition
>;

/** The topic each query reads. */
export const QUERY_TOPICS = Object.fromEntries(
  Object.entries(DEFINED_QUERIES as Record<string, QueryDefinition>).map(
    ([name, definition]) => [name, definition.topic],
  ),
) as { [Q in QueryName]: (params: QueryParams<Q>) => Topic };

/** The tables (and outside sources) each query reads: a write to one refreshes it. */
export const QUERY_READS = Object.fromEntries(
  Object.entries(DEFINED_QUERIES as Record<string, QueryDefinition>).map(
    ([name, definition]) => [name, definition.reads],
  ),
) as { [Q in QueryName]: readonly Source[] };

export function isQueryName(value: unknown): value is QueryName {
  return typeof value === 'string' && Object.hasOwn(QUERY_TOPICS, value);
}

/**
 * Params from outside typed code (IPC, a plugin, the read worker), as the
 * query's: parsed with its schema (`parseInput`), throwing what was wrong.
 */
export function paramsOfQuery<Q extends QueryName>(
  query: Q,
  params: unknown,
): QueryParams<Q> {
  const { input } = (DEFINED_QUERIES as Record<QueryName, QueryDefinition>)[
    query
  ];
  return parseInput(query, input, params) as QueryParams<Q>;
}
