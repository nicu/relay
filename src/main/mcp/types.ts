// The seam between the MCP server shell (transport, auth, clients) and the
// tools (docs/mcp-server.md). The server lists and calls tools through these
// shapes; tools never see HTTP, tokens or the SDK.

import type { ZodRawShape } from 'zod';
import type { McpClient } from '../../shared/mcp';
import type { Preferences } from '../../shared/settings';
import type { McpClients } from './clients';
import type { ErrorRecorder } from '../errors/log';

/** Who is calling: the authenticated client. */
export interface McpCaller {
  client: McpClient;
  /** The server is read-write and so is this client. */
  canWrite: boolean;
  /**
   * Relay's own Assistant, not an MCP client: its write access is its own
   * setting (`assistantAccess`), whatever the MCP server's mode, and
   * `askFirst` says whether its writes wait for approval.
   */
  local?: { askFirst: boolean };
}

/** What a tool call returns; the server turns it into MCP content. */
export type McpToolResult =
  | {
      ok: true;
      data: unknown;
      /** Images shown to the model beside the data (a screenshot), base64. */
      images?: { data: string; mimeType: string }[];
    }
  | { ok: false; error: string };

export interface McpToolDef {
  name: string;
  /** For the model: what it returns, and when to prefer it over a neighbour. */
  description: string;
  /**
   * `read` tools are listed to every client; `write` ones only to a client
   * that may write (the server and the client both read-write). `local`
   * ones change only what stays in Relay and never reaches Jira (timesheet
   * drafts), so every client that reads gets them too.
   */
  mode: 'read' | 'local' | 'write';
  /** False: switched off in Settings, so not listed (and refused if called). */
  available?: () => boolean;
  /** zod shape of the arguments. */
  input: ZodRawShape;
  run(args: Record<string, unknown>, caller: McpCaller): Promise<McpToolResult>;
}

/** What the server shell needs from the tools module. */
export interface McpToolset {
  tools(): McpToolDef[];
}

/** What the open account gives the app's MCP server: its tools and its mode. */
export interface McpAccount {
  /** Its key (`ownerKey`). */
  key: string;
  /** Its tools, on its data. */
  toolset: McpToolset;
  /** Its MCP mode: `off` stops the server while it is shown. */
  mode(): Preferences['mcpMode'];
  /** Its tools switched off in Settings. */
  disabledTools(): ReadonlySet<string>;
  /** A client is gone: its waiting requests in this account are denied. */
  clientRemoved(id: string): void;
  /** Where the server's failures are recorded while it serves this account. */
  errors: Pick<ErrorRecorder, 'record' | 'recovered'>;
}

/** The app's MCP server, which the open account attaches its tools to. */
export interface McpHost {
  clients: McpClients;
  /** What the server serves now: the open account's tools, for its clients. */
  toolset: McpToolset;
  /** Serves `account`'s tools until the returned detach runs. */
  attach(account: McpAccount): () => void;
}
