// Relay's data for a conversation: which of the MCP server's tools it may
// call, and running one for the worker (docs/assistant.md › Data tools).

import { z } from 'zod';
import type { Preferences } from '../../shared/settings';
import type { McpCaller, McpToolDef } from '../mcp/types';
import { lean } from './lean';
import type { DataToolSpec } from './protocol';
import { RULE_TOOL_PREFIX } from './rule-tools';

/** A data tool's answer is cut to this for the model. */
const DATA_TOOL_MAX = 16_000;

/**
 * Read tools a conversation doesn't get: they fetch or reveal app plumbing
 * (a refresh, a rule run, approval requests, settings, tabs) rather than
 * Jira work.
 */
const DATA_TOOLS_LEFT_OUT = new Set([
  'refresh',
  'rules_run',
  'rules_export',
  'get_request',
  'settings_get',
  'tabs_list',
  'recipes_list',
  'chats_list',
  'chats_get',
]);

/**
 * Write tools a conversation never gets even with write access: rules are
 * its own (`rules_propose`'s card), tabs are app plumbing.
 */
const WRITE_TOOLS_LEFT_OUT = (name: string) =>
  name.startsWith(RULE_TOOL_PREFIX) ||
  name.startsWith('tabs_') ||
  name.startsWith('recipes_') ||
  name.startsWith('chats_');

/**
 * Every issue's chat makes issue drafts from it (follow-ups, a split) and
 * fills them; a draft's own chat fills itself the same way. On a draft
 * these run at once, change nothing in Jira and need no approval; on any
 * other issue the field tools follow Settings › Assistant › Changes.
 */
const DRAFT_TOOLS = new Set([
  'get_issue',
  'search_issues',
  'find_people',
  'create_issue_draft',
  'list_issue_drafts',
  'discard_issue_drafts',
  'set_field',
  'set_fields',
  'assign_issue',
  'add_comment',
]);

/** The tools an issue's chat keeps: its drafts' own. */
export const draftTools = (tools: McpToolDef[]) =>
  tools.filter((tool) => DRAFT_TOOLS.has(tool.name));

/**
 * Where a chat's issue drafts go: an issue's chat, the issue's project and
 * epic (an epic's chat, that epic); a general chat about an epic, that
 * epic; any other general chat, nowhere in particular.
 */
export interface DraftHome {
  project: string;
  epic?: string;
}

/** `create_issue_draft` with the chat's project and epic unless given. */
export const withDraftHome = (
  tools: McpToolDef[],
  home: DraftHome | null,
): McpToolDef[] =>
  home
    ? tools.map((tool) =>
        tool.name !== 'create_issue_draft'
          ? tool
          : {
              ...tool,
              run: (args, caller) =>
                tool.run(
                  {
                    project: home.project,
                    ...(home.epic ? { epic: home.epic } : {}),
                    ...(args as object),
                  },
                  caller,
                ),
            },
      )
    : tools;

/** The chat's draft home, in its instructions. */
export const draftHomeText = (home: DraftHome | null) =>
  home
    ? `# Drafts here\nIssue drafts made in this chat go in project ${home.project}${home.epic ? `, epic ${home.epic}` : ''} (create_issue_draft fills that in), unless the user says otherwise.`
    : "# Drafts here\nIssue drafts made in this chat go in no epic unless the user names one; ask which project when it isn't clear.";

/**
 * The Assistant as an MCP caller, by Settings › Assistant › Changes:
 * read-only by default (write tools refuse; drafts, being local, run);
 * with Read & write its writes wait for approval when Ask before changes
 * is on, whatever the MCP server's own mode.
 */
const callerOf = (prefs: Preferences): McpCaller => ({
  client: {
    id: 'relay-assistant',
    kind: 'other',
    label: 'Relay Assistant',
    access: prefs.assistantAccess,
    createdAt: 0,
    lastUsedAt: null,
    reportedName: null,
    reportedVersion: null,
  },
  canWrite: prefs.assistantAccess === 'read-write',
  local: { askFirst: prefs.assistantAskBeforeWrite },
});

/**
 * The MCP server's tools a general conversation may call: its read ones
 * and the local ones (timesheet drafts) always, its write ones with
 * Settings › Assistant › Changes on Read & write; its rule tools are the
 * Assistant's own set (`assistantRuleTools`).
 */
export function dataTools(all: McpToolDef[], prefs: Preferences) {
  const writes = prefs.assistantAccess === 'read-write';
  return all.filter(
    (tool) =>
      (tool.mode !== 'write' || (writes && !WRITE_TOOLS_LEFT_OUT(tool.name))) &&
      !DATA_TOOLS_LEFT_OUT.has(tool.name) &&
      !tool.name.startsWith(RULE_TOOL_PREFIX) &&
      (tool.available?.() ?? true),
  );
}

/** A tool as the worker hands it to the model. */
export function toolSpec(tool: McpToolDef): DataToolSpec {
  let inputSchema: Record<string, unknown>;
  try {
    // Without `$schema`: some endpoints refuse a draft they don't know.
    const { $schema: _draft, ...schema } = z.toJSONSchema(
      z.object(tool.input),
      { io: 'input', unrepresentable: 'any' },
    ) as Record<string, unknown>;
    inputSchema = schema;
  } catch {
    inputSchema = { type: 'object', properties: {} };
  }
  return { name: tool.name, description: tool.description, inputSchema };
}

/** Runs one of a turn's tools for the worker; the answer is text. */
export async function runDataTool(
  tools: ReadonlyMap<string, McpToolDef> | undefined,
  name: string,
  input: unknown,
  prefs: Preferences,
) {
  const tool = tools?.get(name);
  if (!tool) return `There is no tool named ${name}.`;
  try {
    // The worker doesn't validate: bounds and defaults apply here.
    const parsed = z.object(tool.input).safeParse(input ?? {});
    if (!parsed.success) return `Error: ${z.prettifyError(parsed.error)}`;
    const result = await tool.run(parsed.data, callerOf(prefs));
    // Lean: a local model re-reads every result on each step.
    const text = result.ok
      ? (JSON.stringify(lean(result.data)) ?? 'null')
      : `Error: ${result.error}`;
    return text.length > DATA_TOOL_MAX
      ? `${text.slice(0, DATA_TOOL_MAX)}\n… (cut)`
      : text;
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
}
