// The MCP tools (docs/mcp-server.md › Tools): a thin adapter over the query
// and mutation registries and main-host commands, one file per family. The
// server shell lists and calls them through `McpToolset` (../types.ts). The
// order here is the order clients list them in.

import type { McpToolset } from '../types';
import { appReadTools } from './app-reads';
import { attachmentTools } from './attachments';
import { changeSetTools } from './change-sets';
import { commentTools } from './comments';
import { decisionTools } from './decisions';
import { timerTools } from './timers';
import { playbookTools } from './playbooks';
import { docTools } from './docs';
import { draftTools } from './drafts';
import { issueChangeTools } from './issue-changes';
import { issueDraftTools } from './issue-drafts';
import { fieldTools } from './issue-fields';
import { issueReadTools } from './issue-reads';
import { libraryTools } from './library';
import { knowledgeTools } from './knowledge';
import { linkTools } from './links';
import { releaseTools } from './releases';
import { ruleChangeTools } from './rule-changes';
import { ruleDraftingTools } from './rule-drafting';
import { ruleReadTools } from './rule-reads';
import type { McpToolDeps } from './shared';
import { searchTools } from './search';
import { tabTools } from './tabs';
import { browserTools } from './browser';
import { triageTools } from './triage';
import { worklogTools } from './worklogs';
import { writeTools } from './write';
import { handoverTools } from './handover';

export type { McpToolDeps } from './shared';

export function createMcpToolset(input: McpToolDeps): McpToolset {
  const deps: McpToolDeps = {
    ...input,
    online:
      input.online ??
      (() => !input.sync.status().some((s) => s.state === 'offline')),
  };
  const tools = [
    ...issueReadTools(deps),
    ...searchTools(deps),
    ...appReadTools(deps),
    ...writeTools(deps),
    ...issueDraftTools(deps),
    ...issueChangeTools(deps),
    ...fieldTools(deps),
    ...commentTools(deps),
    ...linkTools(deps),
    ...attachmentTools(deps),
    ...worklogTools(deps),
    ...draftTools(deps),
    ...ruleReadTools(deps),
    ...ruleDraftingTools(deps),
    ...ruleChangeTools(deps),
    ...tabTools(deps),
    ...libraryTools(deps),
    ...knowledgeTools(deps),
    ...releaseTools(deps),
    ...docTools(deps),
    ...decisionTools(deps),
    ...timerTools(deps),
    ...playbookTools(deps),
    ...changeSetTools(deps),
    ...handoverTools(deps),
    ...triageTools(deps),
    ...browserTools(deps),
  ];
  return { tools: () => tools };
}
