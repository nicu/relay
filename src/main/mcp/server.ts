// The MCP server's HTTP shell (docs/mcp-server.md): a Node `http` listener on
// 127.0.0.1, request checks (Host, Origin, bearer token), then a stateless
// Streamable HTTP transport and a fresh McpServer per request. Plain Node: no
// Electron, so it runs in a test script too.

import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { McpClient } from '../../shared/mcp';
import type { McpCaller, McpToolDef, McpToolResult, McpToolset } from './types';

export type McpServeMode = 'read' | 'read-write';

/** Requests larger than this are refused (413). */
const MAX_BODY = 4 * 1024 * 1024;

export interface McpHttpOptions {
  port: number;
  mode: McpServeMode;
  toolset: McpToolset;
  /** The server's version in `initialize` (the app version). */
  version: string;
  /** The client this bearer token belongs to. */
  authenticate(token: string): McpClient | null;
  /** The `clientInfo` a client sent in `initialize`. */
  onInitialize?(
    client: McpClient,
    info: { name: string | null; version: string | null },
  ): void;
  /** Every authenticated request. */
  onRequest?(client: McpClient): void;
  /** Never receives a token. */
  log?(message: string): void;
}

export interface McpHttpServer {
  port: number;
  close(): Promise<void>;
}

/** A sentence for `mcp.status` when listening fails. */
export function listenError(error: unknown, port: number) {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'EADDRINUSE') return `Port ${port} is in use by another app.`;
  if (code === 'EACCES') return `Not allowed to listen on port ${port}.`;
  return error instanceof Error ? error.message : String(error);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A tool's result as MCP content: JSON as structured content and as text. */
export function toCallResult(result: McpToolResult): CallToolResult {
  if (!result.ok) {
    return { content: [{ type: 'text', text: result.error }], isError: true };
  }
  const data = result.data ?? null;
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    // Structured content must be an object; anything else is wrapped.
    structuredContent: isRecord(data) ? data : { result: data },
  };
}

function registerTools(
  server: McpServer,
  tools: McpToolDef[],
  caller: McpCaller,
  log: (message: string) => void,
) {
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.input },
      async (args: Record<string, unknown>) => {
        try {
          return toCallResult(await tool.run(args ?? {}, caller));
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          log(`MCP tool ${tool.name} failed: ${message}`);
          return toCallResult({ ok: false, error: message });
        }
      },
    );
  }
}

/** The `clientInfo` of an `initialize` request in the body, if any. */
function initializeInfo(body: unknown) {
  const messages = Array.isArray(body) ? body : [body];
  for (const message of messages) {
    if (!isRecord(message) || message.method !== 'initialize') continue;
    const params = isRecord(message.params) ? message.params : {};
    const info = isRecord(params.clientInfo) ? params.clientInfo : {};
    const text = (value: unknown) =>
      typeof value === 'string' && value ? value.slice(0, 200) : null;
    return { name: text(info.name), version: text(info.version) };
  }
  return null;
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function end(
  res: ServerResponse,
  status: number,
  headers: Record<string, string> = {},
) {
  res.writeHead(status, headers).end();
}

function jsonRpcError(
  res: ServerResponse,
  status: number,
  code: number,
  message: string,
) {
  res
    .writeHead(status, { 'Content-Type': 'application/json' })
    .end(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code, message } }),
    );
}

/** Starts listening on 127.0.0.1; rejects when the port can't be bound. */
export function startMcpHttpServer(
  options: McpHttpOptions,
): Promise<McpHttpServer> {
  const log = options.log ?? (() => undefined);

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const port = (req.socket.localPort ?? options.port) as number;
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    // DNS rebinding: only our own host names reach the server.
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      log(`MCP: refused a request for host "${host.slice(0, 100)}".`);
      return end(res, 403);
    }
    // MCP clients send no Origin; a browser page always does.
    if (req.headers.origin !== undefined) {
      log('MCP: refused a request with an Origin header.');
      return end(res, 403);
    }
    if (url.pathname !== '/mcp') return end(res, 404);

    const auth = req.headers.authorization ?? '';
    const match = /^Bearer\s+(\S+)\s*$/i.exec(auth);
    const client = match ? options.authenticate(match[1]) : null;
    if (!client) {
      log(
        `MCP: refused a request with ${match ? 'an unknown token' : 'no bearer token'}.`,
      );
      return end(res, 401);
    }

    // Stateless: no standalone SSE stream (GET) and no sessions to end (DELETE).
    if (req.method !== 'POST') return end(res, 405, { Allow: 'POST' });

    const raw = await readBody(req);
    if (raw === null)
      return jsonRpcError(res, 413, -32600, 'Request too large.');
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return jsonRpcError(res, 400, -32700, 'Parse error.');
    }

    options.onRequest?.(client);
    const info = initializeInfo(body);
    if (info) options.onInitialize?.(client, info);

    const server = new McpServer(
      {
        name: 'jira-assistant',
        title: 'JiraAssistant',
        version: options.version,
      },
      { capabilities: { tools: {} } },
    );
    // Writes need both the server and this client to be read-write.
    const canWrite =
      options.mode === 'read-write' && client.access === 'read-write';
    const tools = options.toolset
      .tools()
      .filter((tool) => tool.mode === 'read' || canWrite)
      .filter((tool) => tool.available?.() ?? true);
    registerTools(server, tools, { client, canWrite }, log);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  };

  const http = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      log(
        `MCP: request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!res.headersSent) jsonRpcError(res, 500, -32603, 'Internal error.');
      else res.end();
    });
  });

  return new Promise((resolve, reject) => {
    const onError = (error: unknown) => reject(error);
    http.once('error', onError);
    http.listen(options.port, '127.0.0.1', () => {
      http.off('error', onError);
      http.on('error', (error) => log(`MCP: server error: ${error.message}`));
      const { port } = http.address() as AddressInfo;
      resolve({
        port,
        close: () =>
          new Promise<void>((done) => {
            http.close(() => done());
            http.closeAllConnections();
          }),
      });
    });
  });
}
