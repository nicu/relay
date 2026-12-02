// What asks for the user's decision (docs/plans/notifications.md › Asks): a
// change set, an MCP client's, the Assistant's or a plugin's write, a rule's
// Jira action. Each is shown the moment it arrives, never left to be found:
// its review in the main window, and a notification with the dock's bounce
// while Relay isn't in front. Pure, so main decides and tests check alike.

import type { ChangeSet } from './change-sets/model';
import type { PendingRuleAsk } from './data/rules';
import { plural } from './format';
import { mcpRequestText, type PendingMcpRequest } from './mcp';

/** Something waiting for review, as its notification names it. */
export interface ReviewAsk {
  id: string;
  title: string;
  body?: string;
  issueKey?: string;
  at: number;
}

/** Everything waiting for review, oldest first. */
export function reviewAsks(waiting: {
  changeSets: readonly ChangeSet[];
  requests: readonly PendingMcpRequest[];
  asks: readonly PendingRuleAsk[];
}): ReviewAsk[] {
  return [
    ...waiting.changeSets.map((set): ReviewAsk => ({
      id: set.id,
      title: `${set.source.label} proposes ${plural(set.ops.length, 'change')}`,
      ...(set.source.issueKey ? { issueKey: set.source.issueKey } : {}),
      at: set.createdAt,
    })),
    ...waiting.requests.map((request): ReviewAsk => ({
      id: request.id,
      title: mcpRequestText(request),
      at: request.createdAt,
    })),
    ...waiting.asks.map((ask): ReviewAsk => ({
      id: ask.id,
      title: `${ask.ruleName ? `Rule “${ask.ruleName}”` : 'A rule'} asks to ${ask.text.charAt(0).toLowerCase()}${ask.text.slice(1)}`,
      body: [ask.issueKey, ask.issueSummary].filter(Boolean).join(' '),
      issueKey: ask.issueKey,
      at: ask.createdAt,
    })),
  ].sort((a, b) => a.at - b.at);
}

/** The asks in `now` that weren't waiting before (`known`'s ids), oldest first. */
export const newAsks = (
  known: ReadonlySet<string>,
  now: readonly ReviewAsk[],
) => now.filter((ask) => !known.has(ask.id));
