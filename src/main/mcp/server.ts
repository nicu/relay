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
import { allows, type AccessLevel } from '../../shared/access';
import type { McpClient } from '../../shared/mcp';
import { NONCE_HEADER, PROOF_HEADER, PROOF_PATH, proofOf } from './bridge';
import type { McpCaller, McpToolDef, McpToolResult, McpToolset } from './types';
import { errorMessage } from '../../shared/errors';
import { z, type ZodRawShape } from 'zod';

/** Requests larger than this are refused (413). */
const MAX_BODY = 4 * 1024 * 1024;
/** JSON-RPC batches longer than this are refused. */
const MAX_BATCH = 20;

export interface McpHttpOptions {
  port: number;
  toolset: McpToolset;
  /** Tools switched off in Settings: not listed, so not callable. Read per request. */
  disabledTools?(): ReadonlySet<string>;
  /**
   * What a client may do now, read per request: every AI assistant's one
   * level (Settings › Access). None: the client's own (tests).
   */
  level?(client: McpClient): AccessLevel;
  /**
   * The port file's key: `POST /proof` answers a bridge's nonce with its HMAC,
   * so the bridge knows it talks to this app before it sends a token.
   */
  proofKey: string;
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
  return errorMessage(error);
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
    content: [
      { type: 'text', text: JSON.stringify(data) },
      ...(result.images ?? []).map((image) => ({
        type: 'image' as const,
        ...image,
      })),
    ],
    // Structured content must be an object; anything else is wrapped.
    structuredContent: isRecord(data) ? data : { result: data },
  };
}

/**
 * The schema the MCP SDK gets for a tool: the same fields, described and
 * typed as the tool lists them, but taking anything, so the SDK doesn't
 * check them a second time with its own words, and an old parameter name
 * reaches the tool. The tool checks them (`tool()` in tools/shared.ts).
 */
export function listedInput(shape: ZodRawShape) {
  return z.looseObject(
    Object.fromEntries(
      Object.entries(shape).map(([name, field]) => [
        name,
        // `ctx` is absent when the schema is drawn as JSON.
        (field as z.ZodType).catch((ctx?: { input: unknown }) => ctx?.input),
      ]),
    ),
  );
}

/**
 * The tools a client at `level` is served: none when off, a read one only
 * what reads or drafts, never a tool the user turned off or one that isn't
 * available now.
 */
export function servedTools(
  toolset: McpToolset,
  level: AccessLevel,
  disabled: ReadonlySet<string>,
): McpToolDef[] {
  if (level === 'off') return [];
  return (
    toolset
      .tools()
      .filter((tool) => allows(level, tool.mode))
      // An old name goes with its new one.
      .filter((tool) => !disabled.has(tool.name))
      .filter((tool) => tool.available?.() ?? true)
  );
}

export function registerTools(
  server: McpServer,
  tools: McpToolDef[],
  caller: McpCaller,
  log: (message: string) => void,
) {
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      // Listed with its schema, checked once by the tool itself.
      { description: tool.description, inputSchema: listedInput(tool.input) },
      async (args: Record<string, unknown>) => {
        try {
          return toCallResult(await tool.run(args ?? {}, caller));
        } catch (error) {
          const message = errorMessage(error);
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

/** The body as text, or why there is none. */
function readBody(
  req: IncomingMessage,
): Promise<{ text: string } | { error: 'too-large' | 'gone' }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const settle = (body: Buffer | 'too-large' | 'gone') => {
      if (settled) return;
      settled = true;
      req.off('data', onData);
      resolve(
        typeof body === 'string'
          ? { error: body }
          : { text: body.toString('utf8') },
      );
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) return settle('too-large');
      chunks.push(chunk);
    };
    req.on('data', onData);
    req.on('end', () => settle(Buffer.concat(chunks)));
    req.on('aborted', () => settle('gone'));
    req.on('close', () => settle('gone'));
    req.on('error', () => settle('gone'));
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
    // The bridge's check before it sends a token: no token needed here.
    if (url.pathname === PROOF_PATH && req.method === 'POST') {
      const nonce = req.headers[NONCE_HEADER];
      if (typeof nonce !== 'string' || !/^[0-9a-f]{16,128}$/.test(nonce)) {
        return end(res, 400);
      }
      return end(res, 204, {
        [PROOF_HEADER]: proofOf(options.proofKey, nonce),
      });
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

    const read = await readBody(req);
    if ('error' in read && read.error === 'gone') return;
    if ('error' in read) {
      // The rest of the body isn't read: the connection ends with the answer.
      res.on('finish', () => req.destroy());
      res.setHeader('Connection', 'close');
      return jsonRpcError(res, 413, -32600, 'Request too large.');
    }
    let body: unknown;
    try {
      body = JSON.parse(read.text);
    } catch {
      return jsonRpcError(res, 400, -32700, 'Parse error.');
    }
    if (Array.isArray(body) && body.length > MAX_BATCH) {
      return jsonRpcError(
        res,
        400,
        -32600,
        `Batches of more than ${MAX_BATCH} messages are refused.`,
      );
    }

    options.onRequest?.(client);
    const info = initializeInfo(body);
    if (info) options.onInitialize?.(client, info);

    const server = new McpServer(
      {
        name: 'relay',
        title: 'Relay',
        version: options.version,
      },
      { capabilities: { tools: {} } },
    );
    // Every AI assistant's level (Settings › Access), read on every
    // request: an off client gets no tools, a read one only what reads or
    // drafts.
    const level = options.level?.(client) ?? client.access;
    const tools = servedTools(
      options.toolset,
      level,
      options.disabledTools?.() ?? new Set<string>(),
    );
    if (level !== 'off') registerTools(server, tools, { client, level }, log);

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
      log(`MCP: request failed: ${errorMessage(error)}`);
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
