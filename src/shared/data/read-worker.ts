// The read worker (docs/data-layer.md › Read worker): the queries a window
// reads from Relay's data process over its own port, instead of from main,
// and the messages on that port. Shared by the worker (src/main/reads/) and
// the preload, which routes these names there.

import type { QueryName } from './queries';

/**
 * Answered by the read worker: those a function of what's stored alone,
 * and the heaviest (each parses stored payloads). Every other query, and
 * every read before the port arrives or after the worker stops, goes to
 * main as before. Which ones is each query's definition's (`worker: true`);
 * this copy is the preload's, which loads no registry, and a test holds it
 * to the definitions.
 */
export const WORKER_QUERIES = [
  'issueList',
  'issueDetails',
  'issueFields',
  'issueActivity',
  'epicPage',
  'statusHistory',
  'projectPage',
  'searchIssues',
  'findIssues',
  'searchComments',
  'searchDecisions',
  'comments',
  'person',
  'people',
  'worklogs',
  'projectStatuses',
  'issueTimes',
  'decisions',
  'releaseReadiness',
  'releasePage',
  'releases',
  'releaseLanes',
  'releaseRoadmap',
  'skills',
  'rules',
  'ruleRuns',
  'ruleAsks',
  'notifications',
  'changeSets',
  'mcpRequests',
  'conversations',
  'conversation',
  'issueMentions',
  'issueRichFields',
  'richTextFields',
  'errors',
] as const satisfies readonly QueryName[];

export type WorkerQueryName = (typeof WORKER_QUERIES)[number];

export const isWorkerQuery = (name: string): name is WorkerQueryName =>
  (WORKER_QUERIES as readonly string[]).includes(name);

/** The channel main hands a window its port on. */
export const READ_PORT_CHANNEL = 'data:port';

/** A page asks for its port as it starts (port-reads' `askPort`). */
export const READ_PORT_ASK_CHANNEL = 'data:port-ask';

/** The worker stopped: a window drops its port and reads from main. */
export const READ_PORT_LOST_CHANNEL = 'data:port-lost';

/** A window's read, sent on its port. */
export interface PortRead {
  id: number;
  query: string;
  params: unknown;
  /** `{ sync: false }`: no refresh from Jira (a read outside a view). */
  options?: unknown;
}

/** The worker's answer on the window's port. */
export type PortAnswer =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; message: string };
