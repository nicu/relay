// The seam between the MCP server shell (transport, auth, clients) and the
// tools (docs/mcp-server.md). The server lists and calls tools through these
// shapes; tools never see HTTP, tokens or the SDK.

import type { ZodRawShape } from 'zod';
import type { AccessLevel, Effect, LeftOut } from '../../shared/access';
import type { CommandId } from '../../shared/commands';
import type { MutationName } from '../../shared/data/mutations';
import type { McpClient } from '../../shared/mcp';
import type { McpClients } from './clients';
import type { ErrorRecorder } from '../errors/log';

/** Who is calling: the authenticated client. */
export interface McpCaller {
  client: McpClient;
  /**
   * What it may do now (Settings › Access, shared/access.ts): the client's
   * own level, or the Assistant's. Never `off`: an off caller gets no tools.
   */
  level: Exclude<AccessLevel, 'off'>;
  /**
   * Relay's own Assistant, not an MCP client: bound to no account (it runs
   * in the open one), at Read & write, each change allowed in its chat.
   */
  assistant?: true;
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

/** What a tool may run that has an effect: a mutation, a main command. */
export type McpToolCall = MutationName | CommandId;

export interface McpToolDef {
  name: string;
  /** For the model: what it returns, and when to prefer it over a neighbour. */
  description: string;
  /**
   * What it does, as its definition says (`tool()`: its own effect, else
   * the strongest of its `calls`): listed and callable only for a caller
   * whose level allows it, and asking first by it.
   */
  mode: Effect;
  /** What it runs that has an effect; `writeOrAsk` refuses anything else. */
  calls?: readonly McpToolCall[];
  /** Why the Assistant doesn't get it, though its level would allow it. */
  assistantLeftOut?: LeftOut;
  /** It also needs "Allow Jira searches" (`allowJiraSearch`). */
  jiraSearch?: true;
  /** False: switched off in Settings, so not listed (and refused if called). */
  available?: () => boolean;
  /** zod shape of the arguments. */
  input: ZodRawShape;
  /**
   * The toolset it is in when it's in none of the app's (a plugin's
   * command: the plugin is its own toolset, docs/assistant.md › Toolsets).
   */
  toolset?: ToolsetText;
  run(args: Record<string, unknown>, caller: McpCaller): Promise<McpToolResult>;
}

/** A toolset a tool brings along: its id, name, one line and what its data means. */
export interface ToolsetText {
  id: string;
  title: string;
  line: string;
  about: string;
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
  /** Its local MCP server is on (`mcpServer`): off stops it while shown. */
  serverOn(): boolean;
  /** Its tools switched off in Settings. */
  disabledTools(): ReadonlySet<string>;
  /** Every AI assistant's level (`assistantAccess`): its clients' too. */
  assistantsLevel(): AccessLevel;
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
