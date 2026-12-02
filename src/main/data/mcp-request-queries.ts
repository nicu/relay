// MCP approval requests' read (query `mcpRequests`, docs/mcp-server.md ›
// Modes and approval): those still waiting, read by the review dialog with
// the change sets and the title bar's `N to review`. Never Inbox, which
// holds Jira issues. A pure read (expiring is main's, on its schedule), so
// the read worker answers it too.

import type { PendingMcpRequest } from '../../shared/mcp';
import type { Rule } from '../../shared/rules/model';
import type {
  McpRequestRepository,
  StoredMcpRequest,
} from '../db/mcp-requests';
import type { RulesRepository } from '../db/rules';
import type { Queries } from './queries';

/**
 * The existing rules an import or save would replace, by name (built-ins
 * flagged), read from the stored call's rules.
 */
function replacing(
  request: StoredMcpRequest,
  rules: Rule[],
): { replaces?: string[] } {
  const { call } = request;
  if (!('mutation' in call) || call.mutation !== 'rulesImport') return {};
  const incoming = (call.params as { rules?: { id?: unknown }[] }).rules ?? [];
  const ids = new Set(incoming.map((rule) => rule.id));
  const replaces = rules
    .filter((rule) => ids.has(rule.id))
    .map((rule) => (rule.builtIn ? `${rule.name} (built-in)` : rule.name));
  return replaces.length ? { replaces } : {};
}

/**
 * The requests waiting for review, oldest first: query `mcpRequests`, read
 * with the change sets by the review dialog and the title bar's `N to
 * review`. Never Inbox, which holds Jira issues.
 */
export function createMcpRequestQueries({
  requests,
  rules,
  now = Date.now,
}: {
  requests: Pick<McpRequestRepository, 'waiting'>;
  rules: Pick<RulesRepository, 'list'>;
  now?: () => number;
}): Pick<Queries, 'mcpRequests'> {
  return {
    mcpRequests: () => {
      const all = rules.list();
      const data: PendingMcpRequest[] = requests
        .waiting(now())
        .map((request) => ({
          id: request.id,
          clientLabel: request.clientLabel,
          ...(request.clientId.startsWith('plugin:') ? { plugin: true } : {}),
          tool: request.tool,
          summary: request.summary,
          createdAt: request.createdAt,
          args: request.args,
          ...replacing(request, all),
        }));
      return { data, syncedAt: null };
    },
  };
}
