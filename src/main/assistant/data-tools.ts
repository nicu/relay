// Relay's data for a conversation: which of the MCP server's tools it may
// call, and running one for the worker (docs/assistant.md › Data tools).

import { z } from 'zod';
import type { Preferences } from '../../shared/settings';
import type { McpCaller, McpToolDef } from '../mcp/types';
import { lean } from './lean';
import type { DataToolSpec, ModelEndpoint, ToolImage } from './protocol';
import { errorMessage } from '../../shared/errors';

/**
 * Said with a tool's picture (a screenshot) to a model that can't take
 * one: the chat shows it under the tool call, and a model left guessing
 * invents a link for it.
 */
const PICTURE_SHOWN =
  'The picture is shown to the user under this tool call, kept on their computer. You can’t see it: don’t describe it, link it or write an image for it.';

/** Said with a picture the model gets beside the result. */
const PICTURE_SEEN =
  'The picture is attached: look at it to check the page. The user sees it under this tool call too; never link it or write an image for it.';

/** Said with the page's outline sent in place of a picture the model can't take. */
const PAGE_INSTEAD =
  'The page as text instead (browser_snapshot), since you can’t see the picture.';

/**
 * The largest picture a model is sent, as base64: Claude takes 5 MB a
 * picture. A larger one (a long page) stays the user's, as for a model
 * without pictures.
 */
const PICTURE_MAX_BASE64 = 5 * 1024 * 1024;

/** A data tool's answer for the worker: text, and pictures the model sees. */
export interface DataToolAnswer {
  text: string;
  images?: ToolImage[];
}

/** Whether a model takes pictures in a tool's result: Claude's API does. */
export const seesPictures = (endpoint: Pick<ModelEndpoint, 'api'>) =>
  endpoint.api === 'anthropic';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A data tool's answer is cut to this for the model. */
const DATA_TOOL_MAX = 16_000;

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
 * The Assistant as an MCP caller: it may read and change, each change
 * allowed first in its chat (docs/assistant.md › Approvals: the coding
 * agent's own prompt, or Relay's for a model Relay runs), so it has no
 * level of its own in Settings › Access and never waits in the review.
 */
const ASSISTANT_CALLER: McpCaller = {
  client: {
    id: 'relay-assistant',
    kind: 'other',
    label: 'Relay Assistant',
    // The open account's own, never bound elsewhere (`assistant` below).
    account: '',
    access: 'read-write',
    createdAt: 0,
    lastUsedAt: null,
    reportedName: null,
    reportedVersion: null,
  },
  level: 'read-write',
  assistant: true,
};

/**
 * The MCP server's tools a general conversation may call: all of them
 * (each change is allowed in the chat first), less the tools ticked off
 * under Choose tools… (`disabledTools`, for every caller alike), those
 * switched off (`search_jira` without Allow Jira searches) and those
 * whose definition says why it doesn't get them (`assistantLeftOut`).
 */
export function dataTools(all: McpToolDef[], prefs: Preferences) {
  const disabled = new Set(prefs.disabledTools);
  return all.filter(
    (tool) =>
      !disabled.has(tool.name) &&
      !tool.assistantLeftOut &&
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
  return {
    name: tool.name,
    description: tool.description,
    inputSchema,
    ...(tool.toolset ? { toolset: tool.toolset } : {}),
    ...(tool.mode === 'read' || tool.mode === 'draft' ? {} : { asks: true }),
  };
}

/** Runs one of a turn's tools for the worker; the answer is text. */
export async function runDataTool(
  tools: ReadonlyMap<string, McpToolDef> | undefined,
  name: string,
  input: unknown,
) {
  return (await answerDataTool(tools, name, input)).text;
}

/**
 * Runs one of a turn's tools for the worker: its answer as text, with its
 * pictures when the model takes them (`pictures`, `seesPictures`). To a
 * model that doesn't, a picture is the user's alone, and a tab's picture
 * comes with the page's outline instead (`browser_snapshot`).
 */
export async function answerDataTool(
  tools: ReadonlyMap<string, McpToolDef> | undefined,
  name: string,
  input: unknown,
  options: { pictures?: boolean } = {},
): Promise<DataToolAnswer> {
  const tool = tools?.get(name);
  if (!tool) return { text: `There is no tool named ${name}.` };
  try {
    // The worker doesn't validate: the tool checks its arguments, with
    // bounds and defaults, and words a misfit as it does for MCP clients.
    const args = (input ?? {}) as Record<string, unknown>;
    const result = await tool.run(args, ASSISTANT_CALLER);
    if (!result.ok) return { text: cut(`Error: ${result.error}`) };
    const images = result.images ?? [];
    if (images.length === 0 || !isRecord(result.data))
      return { text: cut(JSON.stringify(lean(result.data)) ?? 'null') };
    const sent =
      options.pictures &&
      images.every((image) => image.data.length <= PICTURE_MAX_BASE64);
    if (sent) {
      const data = { ...result.data, picture: PICTURE_SEEN };
      return { text: cut(JSON.stringify(lean(data)) ?? 'null'), images };
    }
    const page = await pageInstead(tools, args);
    const data = {
      ...result.data,
      picture: PICTURE_SHOWN,
      ...(page ? { page, pageNote: PAGE_INSTEAD } : {}),
    };
    // Lean: a local model re-reads every result on each step.
    return { text: cut(JSON.stringify(lean(data)) ?? 'null') };
  } catch (error) {
    return { text: `Error: ${errorMessage(error)}` };
  }
}

const cut = (text: string) =>
  text.length > DATA_TOOL_MAX
    ? `${text.slice(0, DATA_TOOL_MAX)}\n… (cut)`
    : text;

/** A tab's outline, for a picture of it the model can't see; null without one. */
async function pageInstead(
  tools: ReadonlyMap<string, McpToolDef> | undefined,
  args: Record<string, unknown>,
) {
  const snapshot = tools?.get('browser_snapshot');
  if (!snapshot || typeof args.tab !== 'string') return null;
  const read = await snapshot
    .run({ tab: args.tab }, ASSISTANT_CALLER)
    .catch(() => null);
  if (!read?.ok || !isRecord(read.data)) return null;
  return typeof read.data.outline === 'string' ? read.data.outline : null;
}
