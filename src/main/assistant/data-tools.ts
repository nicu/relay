// Relay's data for a conversation: which of the MCP server's tools it may
// call, and running one for the worker (docs/assistant.md › Data tools).

import { z } from 'zod';
import { allows } from '../../shared/access';
import { mcpToolGroup } from '../../shared/mcp';
import type { Preferences } from '../../shared/settings';
import type { McpCaller, McpToolDef } from '../mcp/types';
import { lean } from './lean';
import type { DataToolSpec } from './protocol';
import { errorMessage } from '../../shared/errors';

/**
 * Said with a tool's picture (a screenshot): the chat shows it under the
 * tool call, the model can't see it, and a model left guessing invents a
 * link for it.
 */
const PICTURE_SHOWN =
  'The picture is shown to the user under this tool call, kept on their computer. You can’t see it: don’t describe it, link it or write an image for it.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A data tool's answer is cut to this for the model. */
const DATA_TOOL_MAX = 16_000;

/**
 * Read tools a conversation doesn't get: they fetch or reveal app plumbing
 * (a refresh, approval requests, settings, tabs) rather than Jira work.
 */
const DATA_TOOLS_LEFT_OUT = new Set([
  'refresh',
  'get_request',
  'get_settings',
  'list_tabs',
  'list_skills',
  'list_chats',
  'get_chat',
]);

/**
 * The MCP server's rule tools a conversation takes as they are: it reads
 * the rules and drafts and checks one; in place of `save_rule` it has its
 * own `propose_rule` (rule-tools.ts). Its other rule tools (runs, export,
 * history, every rule write) are left out.
 */
export const RULE_TOOLS_TAKEN: ReadonlySet<string> = new Set([
  'list_rules',
  'get_rule',
  'find_status',
  'draft_rule',
  'check_rule',
]);

/**
 * Tools a conversation never gets even at Read & write: rules are proposed
 * as a card (`propose_rule`), tabs, skills and chats are app plumbing.
 */
const CHANGES_LEFT_OUT = (name: string) =>
  ['Rules', 'Tabs', 'Assistant'].includes(mcpToolGroup(name));

const isRuleTool = (name: string) => mcpToolGroup(name) === 'Rules';

/**
 * Where a chat's issue drafts go: its target's project and epic (an
 * epic's, that epic); a project chat's project; any other chat, nowhere
 * in particular.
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
 * The Assistant as an MCP caller, by its row in Settings › Access: at Read
 * (the default) reads and drafts run and changes refuse; at Read & write
 * its changes wait for approval while "Ask before changes" is on, as any
 * client's do. Off, it gets no tools (`dataTools`), so it never calls.
 */
const callerOf = (prefs: Preferences): McpCaller => ({
  client: {
    id: 'relay-assistant',
    kind: 'other',
    label: 'Relay Assistant',
    // The open account's own, never bound elsewhere (`assistant` below).
    account: '',
    access: prefs.assistantAccess,
    createdAt: 0,
    lastUsedAt: null,
    reportedName: null,
    reportedVersion: null,
  },
  level: prefs.assistantAccess === 'read-write' ? 'read-write' : 'read',
  assistant: true,
});

/**
 * The MCP server's tools a general conversation may call: those its level
 * in Settings › Access allows (`shared/access.ts`), less the tools ticked
 * off under Choose tools… (`mcpDisabledTools`, for every caller alike),
 * those switched off (`search_jira` without Allow Jira searches) and app
 * plumbing; of the rule tools only `RULE_TOOLS_TAKEN`. None while it is
 * off.
 */
export function dataTools(all: McpToolDef[], prefs: Preferences) {
  const level = prefs.assistantAccess;
  if (level === 'off') return [];
  const disabled = new Set(prefs.mcpDisabledTools);
  return all.filter(
    (tool) =>
      // Old names are for outside clients written against them.
      !tool.aliasOf &&
      allows(level, tool.mode) &&
      (tool.mode === 'read' || !CHANGES_LEFT_OUT(tool.name)) &&
      !disabled.has(tool.name) &&
      !DATA_TOOLS_LEFT_OUT.has(tool.name) &&
      (!isRuleTool(tool.name) || RULE_TOOLS_TAKEN.has(tool.name)) &&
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
    // A picture goes to the user, not the model: it's told so in the result.
    const data =
      result.ok && result.images?.length && isRecord(result.data)
        ? { ...result.data, picture: PICTURE_SHOWN }
        : result.ok
          ? result.data
          : undefined;
    const text = result.ok
      ? (JSON.stringify(lean(data)) ?? 'null')
      : `Error: ${result.error}`;
    return text.length > DATA_TOOL_MAX
      ? `${text.slice(0, DATA_TOOL_MAX)}\n… (cut)`
      : text;
  } catch (error) {
    return `Error: ${errorMessage(error)}`;
  }
}
