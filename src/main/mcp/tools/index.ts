// The MCP tools (docs/mcp-server.md › Tools): a thin adapter over the query
// and mutation registries and main-host commands. The server shell lists and
// calls them through `McpToolset` (../types.ts).

import type { McpToolset } from '../types';
import { draftTools } from './drafts';
import { jiraTools } from './jira';
import { libraryTools } from './library';
import { readTools } from './read';
import { ruleTools } from './rules';
import type { McpToolDeps } from './shared';
import { tabTools } from './tabs';
import { writeTools } from './write';

export type { McpToolDeps } from './shared';

export function createMcpToolset(input: McpToolDeps): McpToolset {
  const deps: McpToolDeps = {
    ...input,
    online:
      input.online ??
      (() => !input.sync.status().some((s) => s.state === 'offline')),
  };
  const tools = [
    ...readTools(deps),
    ...writeTools(deps),
    ...jiraTools(deps),
    ...draftTools(deps),
    ...ruleTools(deps),
    ...tabTools(deps),
    ...libraryTools(deps),
  ];
  return { tools: () => tools };
}
