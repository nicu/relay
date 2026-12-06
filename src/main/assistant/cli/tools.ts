// Relay's tools, served to a coding CLI for one turn: a Model Context
// Protocol server on this computer only (127.0.0.1, a port the system
// picks), behind a token made for the turn and gone with it. The CLI's own
// tools are off (shared/assistant-cli.ts), so these are all it has: the
// code tools, confined as for any model, and the data tools main runs.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { asSchema, type ToolSet } from 'ai';
import { CLI_MCP_SERVER } from '../../../shared/assistant-cli';
import { errorMessage } from '../../../shared/errors';

/** A request's body is a tool call: small. */
const MAX_BODY = 1024 * 1024;

/** One tool call, as the worker reports it to the chat. */
export interface ServedCall {
  id: string;
  name: string;
  input: unknown;
  output: unknown;
  ms: number;
  failed?: boolean;
}

export interface ToolServer {
  url: string;
  token: string;
  close(): Promise<void>;
}

/** A call's output as the protocol's text. */
const asText = (output: unknown) =>
  typeof output === 'string' ? output : (JSON.stringify(output) ?? '');

/** Runs one tool (its input checked against its schema first). */
export async function callTool(
  tools: ToolSet,
  call: { id: string; name: string; input: unknown },
  signal: AbortSignal,
): Promise<{ output: unknown; failed: boolean }> {
  const tool = tools[call.name];
  if (!tool?.execute)
    return { output: `There is no tool named ${call.name}.`, failed: true };
  const schema = asSchema(tool.inputSchema);
  const checked = schema.validate
    ? await schema.validate(call.input)
    : { success: true as const, value: call.input };
  if (!checked.success) {
    return {
      output: `The input doesn't fit ${call.name}: ${checked.error.message}`,
      failed: true,
    };
  }
  try {
    const output: unknown = await tool.execute(checked.value, {
      toolCallId: call.id,
      messages: [],
      abortSignal: signal,
      context: undefined,
    });
    return { output, failed: false };
  } catch (error) {
    return { output: errorMessage(error), failed: true };
  }
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : undefined);
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Not JSON.'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Starts the turn's tool server. Each call is reported as it starts and
 * ends, so the chat shows it the way it shows any model's.
 */
export async function serveTools(
  tools: ToolSet,
  hooks: {
    signal: AbortSignal;
    onStart(call: { id: string; name: string; input: unknown }): void;
    onEnd(call: ServedCall): void;
  },
): Promise<ToolServer> {
  const token = randomBytes(32).toString('base64url');
  const expected = Buffer.from(`Bearer ${token}`);
  const authorised = (req: IncomingMessage) => {
    const given = Buffer.from(req.headers.authorization ?? '');
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
  const listed = await Promise.all(
    Object.entries(tools).map(async ([name, tool]) => ({
      name,
      description: typeof tool.description === 'string' ? tool.description : '',
      inputSchema: (await asSchema(tool.inputSchema).jsonSchema) as {
        type: 'object';
        [key: string]: unknown;
      },
    })),
  );
  let calls = 0;

  /** A server per request, as main's own (mcp/server.ts): nothing is kept between them. */
  const answer = () => {
    const server = new Server(
      { name: CLI_MCP_SERVER, version: '1' },
      { capabilities: { tools: {} } },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: listed }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const call = {
        id: `cli-${++calls}`,
        name: request.params.name,
        input: request.params.arguments ?? {},
      };
      hooks.onStart(call);
      const started = Date.now();
      const { output, failed } = await callTool(tools, call, hooks.signal);
      hooks.onEnd({
        ...call,
        output,
        ms: Date.now() - started,
        ...(failed ? { failed } : {}),
      });
      return {
        content: [{ type: 'text', text: asText(output) }],
        ...(failed ? { isError: true } : {}),
      };
    });
    return server;
  };

  const http = createServer((req, res) => {
    void (async () => {
      // A page in a browser can't reach it: no CORS answer, and a token.
      if (req.headers.origin || !authorised(req)) {
        res.writeHead(401).end();
        return;
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' }).end();
        return;
      }
      const body = await readBody(req);
      const server = answer();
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
    })().catch(() => {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(0, '127.0.0.1', resolve);
  });
  const { port } = http.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    close: () =>
      new Promise((resolve) => {
        http.closeAllConnections();
        http.close(() => resolve());
      }),
  };
}
