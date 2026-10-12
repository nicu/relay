// The seam between the MCP server shell (transport, auth, clients) and the
// tools (docs/mcp-server.md). The server lists and calls tools through these
// shapes; tools never see HTTP, tokens or the SDK.

import type { ZodRawShape } from 'zod';
import type { McpClient } from '../../shared/mcp';

/** Who is calling: the authenticated client. */
export interface McpCaller {
  client: McpClient;
  /** The server is read-write and so is this client. */
  canWrite: boolean;
}

/** What a tool call returns; the server turns it into MCP content. */
export type McpToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

export interface McpToolDef {
  name: string;
  /** For the model: what it returns, and when to prefer it over a neighbour. */
  description: string;
  /**
   * `read` tools are listed to every client; `write` ones only to a client
   * that may write (the server and the client both read-write).
   */
  mode: 'read' | 'write';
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
