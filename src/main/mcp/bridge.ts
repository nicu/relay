// The stdio bridge (docs/mcp-server.md) for clients that only start local
// processes (Claude Desktop): newline-delimited JSON-RPC on stdin, proxied to
// the app's HTTP endpoint, answers on stdout. Plain Node: it runs both inside
// the app binary (`JiraAssistant --mcp-bridge`) and as the dev script.

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

export const BRIDGE_FLAG = '--mcp-bridge';

/** Main writes `{ port }` here while the server listens. */
export const PORT_FILE = 'mcp.json';

const NOT_RUNNING = 'Open JiraAssistant to use its tools.';

/** Where Electron puts `userData` for this app name on each OS. */
export function resolveUserData(appName = 'JiraAssistant') {
  const home = homedir();
  switch (process.platform) {
    case 'darwin':
      return path.join(home, 'Library', 'Application Support', appName);
    case 'win32':
      return path.join(
        process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'),
        appName,
      );
    default:
      return path.join(
        process.env.XDG_CONFIG_HOME ?? path.join(home, '.config'),
        appName,
      );
  }
}

function readPort(userData: string): number | null {
  try {
    const { port } = JSON.parse(
      readFileSync(path.join(userData, PORT_FILE), 'utf8'),
    ) as { port?: unknown };
    return Number.isInteger(port) ? (port as number) : null;
  } catch {
    return null;
  }
}

type Message = Record<string, unknown>;

const isRecord = (value: unknown): value is Message =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Messages in an SSE body's `data:` fields. */
function parseSse(text: string): unknown[] {
  const messages: unknown[] = [];
  for (const event of text.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data) continue;
    try {
      messages.push(JSON.parse(data));
    } catch {
      // A keep-alive or a partial event: nothing to forward.
    }
  }
  return messages;
}

export function runMcpBridge(options: {
  userData: string;
  token: string | undefined;
  exit: (code: number) => void;
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
}) {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const write = (message: unknown) =>
    output.write(`${JSON.stringify(message)}\n`);
  // Diagnostics go to stderr: stdout carries only the protocol.
  const warn = (message: string) =>
    process.stderr.write(`mcp-bridge: ${message}\n`);

  // Sent back once `initialize` negotiates it, as the HTTP transport expects.
  let protocolVersion: string | undefined;

  const fail = (message: Message, code: number, text: string) => {
    // Notifications get no answer.
    if (message.id === undefined || message.method === undefined) return;
    write({ jsonrpc: '2.0', id: message.id, error: { code, message: text } });
  };

  const forward = async (message: Message) => {
    if (!options.token) {
      fail(
        message,
        -32001,
        'JIRA_ASSISTANT_MCP_TOKEN is not set. Copy the config again from JiraAssistant › Settings › MCP & integrations.',
      );
      return;
    }
    const port = readPort(options.userData);
    if (port === null) return fail(message, -32000, NOT_RUNNING);

    let response: Response;
    try {
      response = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${options.token}`,
          ...(protocolVersion
            ? { 'Mcp-Protocol-Version': protocolVersion }
            : {}),
        },
        body: JSON.stringify(message),
      });
    } catch {
      // Connection refused: a stale port file from an app that quit.
      return fail(message, -32000, NOT_RUNNING);
    }

    if (response.status === 401) {
      return fail(
        message,
        -32001,
        'JiraAssistant refused the token. Copy the config again from Settings › MCP & integrations.',
      );
    }
    const text = await response.text();
    if (!text.trim()) {
      if (!response.ok)
        fail(message, -32603, `JiraAssistant answered ${response.status}.`);
      return;
    }
    const type = response.headers.get('content-type') ?? '';
    let replies: unknown[];
    if (type.includes('text/event-stream')) {
      replies = parseSse(text);
    } else {
      try {
        const parsed: unknown = JSON.parse(text);
        replies = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return fail(
          message,
          -32603,
          `JiraAssistant answered ${response.status}.`,
        );
      }
    }
    for (const reply of replies) {
      if (
        message.method === 'initialize' &&
        isRecord(reply) &&
        isRecord(reply.result) &&
        typeof reply.result.protocolVersion === 'string'
      ) {
        protocolVersion = reply.result.protocolVersion;
      }
      write(reply);
    }
  };

  let pending = 0;
  let closed = false;
  const settle = () => {
    if (closed && pending === 0) options.exit(0);
  };

  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on('line', (line) => {
    if (!line.trim()) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      write({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error.' },
      });
      return;
    }
    const messages = Array.isArray(parsed) ? parsed : [parsed];
    for (const message of messages) {
      if (!isRecord(message)) continue;
      pending++;
      forward(message)
        .catch((error: unknown) => {
          warn(error instanceof Error ? error.message : String(error));
          fail(message, -32603, 'The bridge could not reach JiraAssistant.');
        })
        .finally(() => {
          pending--;
          settle();
        });
    }
  });
  lines.on('close', () => {
    closed = true;
    settle();
  });
}
