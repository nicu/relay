// What the tools that work on one issue share: the issue as stored, who's
// signed in, and a Jira write's result. Each takes `deps`, like the helpers
// in shared.ts.

import type { IssueDetails } from '../../../shared/data/queries';
import { nameOnIssue } from '../../../shared/issue-choices';
import { isDraftIssueKey } from '../../../shared/new-issue';
import { runQuery } from '../../data/queries';
import type { McpWriteCall } from '../../db/mcp-requests';
import type { McpCaller } from '../types';
import {
  JIRA_SYNC,
  notStored,
  ok,
  runLocal,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

export const now = (deps: McpToolDeps) => (deps.now ?? Date.now)();

export const online = (deps: McpToolDeps) => deps.online?.() ?? true;

/** What a draft's tools say about it. */
export const DRAFT_NOTE =
  'A draft: only in the app until the user publishes it (publish_issue_drafts asks them).';

/** The issue as stored, or a sentence on how to fetch it. */
export function details(deps: McpToolDeps, key: string): IssueDetails {
  const upper = key.trim().toUpperCase();
  const found = runQuery(deps.queries, 'issueDetails', { key: upper }).data;
  if (!found) throw new Error(notStored(upper));
  return found;
}

/** The signed-in account, or a sentence saying to connect. */
export function me(deps: McpToolDeps) {
  const connection = deps.stores.get('jira.connection');
  if (connection.status !== 'connected')
    throw new Error('Connect Relay to Jira first.');
  return connection.account;
}

/**
 * Someone by account id: as the issue mentions them, else as the app has seen
 * them, else the id.
 */
const nameOf = (deps: McpToolDeps, issue: IssueDetails, accountId: string) =>
  nameOnIssue(issue, accountId) ??
  runQuery(deps.queries, 'person', { id: accountId }).data?.name ??
  accountId;

/** How a summary words someone: `me`, or their name. */
export const whoIs = (
  deps: McpToolDeps,
  issue: IssueDetails,
  accountId: string,
) => (accountId === me(deps).id ? 'me' : nameOf(deps, issue, accountId));

export const unchanged = (message: string) =>
  ok({ status: 'done', message: `Nothing to change: ${message}` });

/**
 * Runs (or asks for) a Jira write. Done, the result carries the local
 * outcome `after` reads (`local`), and that it syncs in the background.
 */
export async function write(
  deps: McpToolDeps,
  caller: McpCaller,
  input: { tool: string; args: unknown; call: McpWriteCall; summary: string },
  after: () => Record<string, unknown>,
) {
  // A draft's changes stay here until it's published: no approval.
  const params = input.call.params as { key?: unknown };
  if (typeof params.key === 'string' && isDraftIssueKey(params.key)) {
    const { result } = await runLocal(deps, input.call, input.summary);
    return ok({
      status: 'done',
      ...(result === undefined ? {} : { result }),
      local: after(),
      draft: DRAFT_NOTE,
    });
  }
  const result = await writeOrAsk(deps, caller, input);
  if (!result.ok || (result.data as { status?: string }).status !== 'done')
    return result;
  return ok({ ...(result.data as object), local: after(), jira: JIRA_SYNC });
}
