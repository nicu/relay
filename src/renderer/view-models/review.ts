// What waits for the user's review, in one dialog (docs/plans/change-sets.md
// › Review): change sets proposed from text, and MCP clients' writes waiting
// for approval (docs/mcp-server.md › Modes and approval). Never Inbox.

import type { ChangeSet } from '../../shared/change-sets/model';
import {
  mcpRequestArgsJson,
  replacedLabel,
  type PendingMcpRequest,
} from '../../shared/mcp';
import { requestRules } from '../../shared/rules/normalize';
import { ruleSentence } from '../../shared/rules/text';

/** One thing waiting for review, each kind drawn by its own presenter. */
export type ReviewItem =
  | { kind: 'changes'; id: string; at: number; set: ChangeSet }
  | { kind: 'request'; id: string; at: number; request: PendingMcpRequest };

/** Both kinds in one queue, oldest first (a set before a request at a tie). */
export function reviewItems(
  sets: readonly ChangeSet[],
  requests: readonly PendingMcpRequest[],
): ReviewItem[] {
  return [
    ...sets.map((set): ReviewItem => ({
      kind: 'changes',
      id: set.id,
      at: set.createdAt,
      set,
    })),
    ...requests.map((request): ReviewItem => ({
      kind: 'request',
      id: request.id,
      at: request.createdAt,
      request,
    })),
  ].sort((a, b) => a.at - b.at);
}

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** The review count's tooltip: "2 proposed change sets, 1 MCP request · Review". */
export function reviewStatusTitle(items: readonly ReviewItem[]) {
  const sets = items.filter((item) => item.kind === 'changes').length;
  const requests = items.length - sets;
  const parts = [
    ...(sets
      ? [count(sets, 'proposed change set', 'proposed change sets')]
      : []),
    ...(requests ? [count(requests, 'MCP request', 'MCP requests')] : []),
  ];
  return `${parts.join(', ')} · Review`;
}

/** What an MCP request's review shows of it. */
export const mcpRequestView = (request: PendingMcpRequest) => ({
  clientLabel: request.clientLabel,
  tool: request.tool,
  summary: request.summary,
  replaces: (request.replaces ?? []).map(replacedLabel),
  rules: requestRules(request.args).map((rule) => ({
    name: rule.name,
    tokens: ruleSentence(rule),
  })),
  argsJson: mcpRequestArgsJson(request.args),
});
