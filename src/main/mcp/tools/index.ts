// The MCP tools (docs/mcp-server.md › Tools): a thin adapter over the query
// and mutation registries and main-host commands, one file per family. The
// server shell lists and calls them through `McpToolset` (../types.ts). The
// order here is the order clients list them in.

import { createRunMade } from '../../../shared/asking';
import { MODULES_ALL, type ModuleId } from '../../../shared/modules';
import { errorRefs } from '../../errors/log';
import type { McpToolDef, McpToolset } from '../types';
import type { PluginInfo } from '../../../shared/plugins/manifest';
import { appReadTools } from './app-reads';
import { attachmentTools } from './attachments';
import { changeSetTools } from './change-sets';
import { commentTools } from './comments';
import { decisionTools } from './decisions';
import { timerTools } from './timers';
import { playbookTools } from './playbooks';
import { pluginTools } from './plugins';
import { draftTools } from './drafts';
import { issueChangeTools } from './issue-changes';
import { issueDraftTools } from './issue-drafts';
import { fieldTools } from './issue-fields';
import { issueReadTools } from './issue-reads';
import { libraryTools } from './library';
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
    made: createRunMade(),
    ...input,
    online:
      input.online ??
      (() => !input.sync.status().some((s) => s.state === 'offline')),
  };
  // A module's tools (docs/modules.md): while it's off (Settings ›
  // Features), only those that read or draft are served.
  const modules = () =>
    deps.stores.get('app.preferences')?.modules ?? MODULES_ALL;
  const of = (module: ModuleId, list: McpToolDef[]): McpToolDef[] =>
    list.map((one) =>
      one.mode === 'read' || one.mode === 'draft'
        ? one
        : {
            ...one,
            available: () => modules()[module] && (one.available?.() ?? true),
          },
    );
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
    ...of('rules', ruleReadTools(deps)),
    ...of('rules', ruleDraftingTools(deps)),
    ...of('rules', ruleChangeTools(deps)),
    ...tabTools(deps),
    ...of('assistant', libraryTools(deps)),
    ...of('releases', releaseTools(deps)),
    ...decisionTools(deps),
    ...timerTools(deps),
    ...of('playbooks', playbookTools(deps)),
    ...changeSetTools(deps),
    ...of('standup', handoverTools(deps)),
    ...of('triage', triageTools(deps)),
    ...of('aiApps', browserTools(deps)),
  ];
  const record = (list: McpToolDef[]) =>
    input.errors ? recordFailures(list, input.errors) : list;
  const recorded = record(tools);
  // A plugin's commands are tools while it's on: read from its list each
  // time, built again only when the list changes.
  let plugins: { list: unknown; tools: McpToolDef[] } | null = null;
  const ofPlugins = () => {
    const stored: unknown = deps.stores.get('plugins.list');
    const list = Array.isArray(stored) ? (stored as PluginInfo[]) : [];
    if (plugins?.list !== list)
      plugins = { list, tools: record(of('plugins', pluginTools(deps, list))) };
    return plugins.tools;
  };
  return { tools: () => [...recorded, ...ofPlugins()] };
}

/**
 * Each tool, its failed calls recorded: an MCP client's with the client's
 * name, the Assistant's as the Assistant's, so the user (and `get_errors`)
 * can read later what was tried and why it didn't work.
 */
function recordFailures(
  tools: McpToolDef[],
  errors: NonNullable<McpToolDeps['errors']>,
): McpToolDef[] {
  return tools.map((tool) => ({
    ...tool,
    async run(...call: Parameters<McpToolDef['run']>) {
      const result = await tool.run(...call);
      if (!result.ok) {
        const [, caller] = call;
        errors.record(
          caller.assistant
            ? {
                source: 'assistant',
                command: tool.name,
                message: result.error,
                ref: errorRefs.assistantTool(tool.name),
              }
            : {
                source: 'mcp',
                command: tool.name,
                message: result.error,
                details: { extra: { client: caller.client.label } },
                ref: errorRefs.mcp(`tool:${tool.name}`),
              },
        );
      }
      return result;
    },
  }));
}
