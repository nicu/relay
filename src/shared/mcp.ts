// The MCP server's shared shapes (docs/mcp-server.md): clients, the status
// store, approval requests, and the config snippets Settings copies.

import type { AccessLevel, Effect } from './access';
import { OUTSIDE_APPS } from './agents';
import { TOOLSETS } from './toolsets';

export type McpClientKind =
  | 'claude-code'
  | 'claude-desktop'
  /** Codex's CLI, IDE extension and the ChatGPT desktop app: one config file. */
  | 'codex'
  | 'cursor'
  | 'other';

/** The apps that can be set up as clients, in `OUTSIDE_APPS`' order (one list of outside apps). */
export const MCP_CLIENT_KINDS: { kind: McpClientKind; label: string }[] =
  OUTSIDE_APPS.flatMap((app) =>
    app.mcp ? [{ kind: app.mcp, label: app.label }] : [],
  );

/** A client allowed to call the server; its token lives in the OS credential store. */
export interface McpClient {
  id: string;
  kind: McpClientKind;
  label: string;
  /**
   * The Jira account it belongs to (its key), the one shown when it was
   * added: it reaches that account only (docs/mcp-server.md › Accounts).
   */
  account: string;
  access: AccessLevel;
  createdAt: number;
  lastUsedAt: number | null;
  /** What the client reported in `initialize` (`clientInfo`). */
  reportedName: string | null;
  reportedVersion: string | null;
}

/**
 * The tools by what they work on, in Settings' order: a group is switched on
 * or off at once there. They are the toolsets (shared/toolsets: a group's
 * text is its toolset's). A tool in none is in `MCP_OTHER_GROUP`.
 */
export const MCP_TOOL_GROUPS: { title: string; tools: string[] }[] =
  TOOLSETS.map((set) => ({ title: set.title, tools: [...set.tools] }));

export const MCP_OTHER_GROUP = 'Other';

/** The group a tool is listed under in Settings. */
export const mcpToolGroup = (name: string) =>
  MCP_TOOL_GROUPS.find((group) => group.tools.includes(name))?.title ??
  MCP_OTHER_GROUP;

/**
 * A tool the server can offer, for Settings to tick on or off, with its
 * effect (its `mode`, as its `tool({...})` definition says): who gets it
 * and whether it asks first.
 */
export interface McpToolInfo {
  name: string;
  mode: Effect;
  /** The first sentence of its description. */
  summary: string;
}

/** Store `mcp.status`. */
export interface McpStatus {
  listening: boolean;
  port: number;
  error?: string;
  clients: McpClient[];
  /** Every tool, whether or not it is switched off (`disabledTools`). */
  tools: McpToolInfo[];
}

export type McpRequestStatus = 'pending' | 'approved' | 'denied' | 'expired';

/**
 * A write a client asked for, waiting for the user in Relay's review (the
 * sidebar's `N to review`, beside the change sets), never Inbox.
 */
export interface McpRequest {
  id: string;
  clientId: string;
  /** The client's label at the time ("Claude Code"). */
  clientLabel: string;
  tool: string;
  /** "Turn off rule “Blocked”". */
  summary: string;
  status: McpRequestStatus;
  createdAt: number;
  decidedAt: number | null;
  /** The tool's result once approved, as JSON. */
  result?: unknown;
  error?: string;
}

/** Requests expire after this long. */
export const MCP_REQUEST_TTL = 24 * 60 * 60 * 1000;

/** A request waiting for review, as its dialog shows it (query `mcpRequests`). */
export interface PendingMcpRequest {
  id: string;
  clientLabel: string;
  /** A plugin asked (its client id `plugin:<id>`), not an MCP client. */
  plugin?: boolean;
  tool: string;
  summary: string;
  createdAt: number;
  /** The tool's input as the client sent it, as JSON. */
  args?: unknown;
  /** `import_rules` / `save_rule`: names of the rules it would replace ("Blocked (built-in)"). */
  replaces?: string[];
}

/** A request's sentence: "Claude Code wants to turn off rule “Blocked”". */
export function mcpRequestText(
  request: Pick<PendingMcpRequest, 'clientLabel' | 'summary'>,
) {
  const { clientLabel, summary } = request;
  return `${clientLabel} wants to ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`;
}

/** Who asks, and that nothing changes before the user approves. */
export function mcpRequestNote(clientLabel: string, plugin = false) {
  return `${plugin ? 'A request from the plugin' : 'An MCP request from'} ${clientLabel}: nothing changes until you approve it, and you can undo an approval.`;
}

/** A request's arguments, pretty-printed; none without them. */
export const mcpRequestArgsJson = (args: unknown) =>
  args === undefined
    ? undefined
    : (JSON.stringify(args, null, 2) ?? String(args));

/** A replaced rule as written in the warning: “Blocked” (built-in). */
export function replacedLabel(label: string) {
  if (label.startsWith('“')) return label;
  const builtIn = /^(.*) \(built-in\)$/.exec(label);
  return builtIn ? `“${builtIn[1]}” (built-in)` : `“${label}”`;
}

/**
 * The name a client's config gives Relay's server: `relay-work` for
 * work.atlassian.net, so the AI app shows which account it reaches; `relay`
 * for a site without one.
 */
export function mcpServerName(host: string | undefined) {
  const first = (host ?? '')
    .replace(/^https?:\/\//, '')
    .split(/[.:/]/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return first ? `relay-${first}` : 'relay';
}

/** The text Settings copies for a client: a command or a JSON entry. */
export function mcpConfigSnippet(input: {
  kind: McpClientKind;
  port: number;
  token: string;
  /** The server entry's name (`mcpServerName`); `relay` when absent. */
  name?: string;
  /**
   * Claude Desktop: how to run the bridge (the app binary and script path),
   * and any env it needs besides the token (dev: ELECTRON_RUN_AS_NODE).
   */
  bridge?: { command: string; args: string[]; env?: Record<string, string> };
}): string {
  const url = `http://127.0.0.1:${input.port}/mcp`;
  const name = input.name ?? 'relay';
  switch (input.kind) {
    case 'claude-code':
      return `claude mcp add --transport http ${name} ${url} --header "Authorization: Bearer ${input.token}"`;
    case 'claude-desktop':
      return JSON.stringify(
        {
          mcpServers: {
            [name]: {
              command: input.bridge?.command ?? 'Relay',
              args: input.bridge?.args ?? [],
              env: {
                ...input.bridge?.env,
                RELAY_MCP_TOKEN: input.token,
              },
            },
          },
        },
        null,
        2,
      );
    case 'codex':
      // ~/.codex/config.toml, shared by the Codex CLI, its IDE extension and
      // the ChatGPT desktop app. A static header: an app started from the
      // desktop may not see the shell's environment variables.
      return [
        `[mcp_servers.${name}]`,
        `url = "${url}"`,
        `http_headers = { Authorization = "Bearer ${input.token}" }`,
      ].join('\n');
    default:
      // Cursor's ~/.cursor/mcp.json shape, which most HTTP clients share.
      return JSON.stringify(
        {
          mcpServers: {
            [name]: {
              url,
              headers: { Authorization: `Bearer ${input.token}` },
            },
          },
        },
        null,
        2,
      );
  }
}
