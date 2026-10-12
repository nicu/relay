// The MCP server's shared shapes (docs/mcp-server.md): clients, the status
// store, approval requests, and the config snippets Settings copies.

export type McpClientKind =
  | 'claude-code'
  | 'claude-desktop'
  | 'cursor'
  | 'other';

export const MCP_CLIENT_KINDS: { kind: McpClientKind; label: string }[] = [
  { kind: 'claude-code', label: 'Claude Code' },
  { kind: 'claude-desktop', label: 'Claude Desktop' },
  { kind: 'cursor', label: 'Cursor' },
  { kind: 'other', label: 'Other' },
];

/**
 * What one client may do, within the server's mode: a read-write client is
 * read-only while the server is. New clients start read-only.
 */
export type McpClientAccess = 'read' | 'read-write';

/** A client allowed to call the server; its token lives in the OS credential store. */
export interface McpClient {
  id: string;
  kind: McpClientKind;
  label: string;
  access: McpClientAccess;
  createdAt: number;
  lastUsedAt: number | null;
  /** What the client reported in `initialize` (`clientInfo`). */
  reportedName: string | null;
  reportedVersion: string | null;
}

/** Store `mcp.status`. */
export interface McpStatus {
  listening: boolean;
  port: number;
  error?: string;
  clients: McpClient[];
}

export type McpRequestStatus = 'pending' | 'approved' | 'denied' | 'expired';

/** A write a client asked for, waiting for the user (an "Asks first" item). */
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

export const DEFAULT_MCP_PORT = 47824;

/** The text Settings copies for a client: a command or a JSON entry. */
export function mcpConfigSnippet(input: {
  kind: McpClientKind;
  port: number;
  token: string;
  /**
   * Claude Desktop: how to run the bridge (the app binary and script path),
   * and any env it needs besides the token (dev: ELECTRON_RUN_AS_NODE).
   */
  bridge?: { command: string; args: string[]; env?: Record<string, string> };
}): string {
  const url = `http://127.0.0.1:${input.port}/mcp`;
  switch (input.kind) {
    case 'claude-code':
      return `claude mcp add --transport http jira-assistant ${url} --header "Authorization: Bearer ${input.token}"`;
    case 'claude-desktop':
      return JSON.stringify(
        {
          mcpServers: {
            'jira-assistant': {
              command: input.bridge?.command ?? 'JiraAssistant',
              args: input.bridge?.args ?? [],
              env: {
                ...input.bridge?.env,
                JIRA_ASSISTANT_MCP_TOKEN: input.token,
              },
            },
          },
        },
        null,
        2,
      );
    default:
      // Cursor's ~/.cursor/mcp.json shape, which most HTTP clients share.
      return JSON.stringify(
        {
          mcpServers: {
            'jira-assistant': {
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
