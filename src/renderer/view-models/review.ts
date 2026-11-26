// What waits for the user's review, in one dialog (docs/plans/change-sets.md
// › Review): change sets proposed from text, MCP clients' and plugins' writes
// waiting for approval (docs/mcp-server.md › Modes and approval), and rules'
// Jira actions that ask first (docs/rules.md). Never Inbox.

import type { ChangeSet } from '../../shared/change-sets/model';
import type { PendingRuleAsk } from '../../shared/data/rules';
import {
  mcpRequestArgsJson,
  replacedLabel,
  type PendingMcpRequest,
} from '../../shared/mcp';
import { plural } from '../../shared/format';
import { requestRules } from '../../shared/rules/normalize';
import { ruleSentence } from '../../shared/rules/text';

/** One thing waiting for review, each kind drawn by its own presenter. */
export type ReviewItem =
  | { kind: 'changes'; id: string; at: number; set: ChangeSet }
  | { kind: 'request'; id: string; at: number; request: PendingMcpRequest }
  | { kind: 'ask'; id: string; at: number; ask: PendingRuleAsk };

/** Every kind in one queue, oldest first (sets, requests, then asks at a tie). */
export function reviewItems(
  sets: readonly ChangeSet[],
  requests: readonly PendingMcpRequest[],
  asks: readonly PendingRuleAsk[] = [],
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
    ...asks.map((ask): ReviewItem => ({
      kind: 'ask',
      id: ask.id,
      at: ask.createdAt,
      ask,
    })),
  ].sort((a, b) => a.at - b.at);
}

/** The review count's tooltip: "2 proposed change sets, 1 MCP request, 1 rule’s change · Review". */
export function reviewStatusTitle(items: readonly ReviewItem[]) {
  const count = (kind: ReviewItem['kind']) =>
    items.filter((item) => item.kind === kind).length;
  const sets = count('changes');
  const requests = count('request');
  const asks = count('ask');
  const parts = [
    ...(sets ? [plural(sets, 'proposed change set')] : []),
    ...(requests ? [plural(requests, 'MCP request')] : []),
    ...(asks
      ? [asks === 1 ? '1 rule’s change' : `${asks} rules’ changes`]
      : []),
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
