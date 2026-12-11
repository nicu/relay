// The stdio bridge (docs/mcp-server.md) for clients that only start local
// processes (Claude Desktop): newline-delimited JSON-RPC on stdin, proxied to
// the app's HTTP endpoint, answers on stdout. Plain Node: it runs both inside
// the app binary (`Relay --mcp-bridge`) and as the dev script.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { errorMessage } from '../../shared/errors';

export const BRIDGE_FLAG = '--mcp-bridge';

/**
 * Main writes {@link PortFile} here while the server listens, readable by the
 * user only.
 */
export const PORT_FILE = 'mcp.json';

/** The server's address and how the bridge checks it before sending a token. */
export interface PortFile {
  port: number;
  /** The app's main process: the file is stale once it has exited. */
  pid: number;
  /** A fresh secret per listen; the server proves it knows it on `/proof`. */
  key: string;
}

/** The path the server answers a bridge's nonce on, without a token. */
export const PROOF_PATH = '/proof';
export const NONCE_HEADER = 'x-relay-nonce';
export const PROOF_HEADER = 'x-relay-proof';

/** The server's answer to a nonce: HMAC-SHA256 keyed by the port file's key. */
export const proofOf = (key: string, nonce: string) =>
  createHmac('sha256', key).update(nonce).digest('hex');

const NOT_RUNNING = 'Open Relay to use its tools.';

/** How long the proof may take: the app answers it at once. */
const PROOF_TIMEOUT_MS = 10_000;
/**
 * After stdin closes, how long calls still going may finish: then they're
 * dropped and the bridge exits. No limit before (a hand-off waits up to 30 minutes).
 */
const DRAIN_MS = 30_000;

/** Where Electron puts `userData` for this app name on each OS. */
export function resolveUserData(appName = 'Relay') {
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

/** The port file at this path, or null when it's missing or malformed. */
export function readPortFile(file: string): PortFile | null {
  try {
    const { port, pid, key } = JSON.parse(readFileSync(file, 'utf8')) as {
      port?: unknown;
      pid?: unknown;
      key?: unknown;
    };
    if (!Number.isInteger(port) || !Number.isInteger(pid)) return null;
    if (typeof key !== 'string' || !key) return null;
    return { port: port as number, pid: pid as number, key };
  } catch {
    return null;
  }
}

/** Whether a process with this id runs as this user. */
export function processAlive(pid: number) {
  if (pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    // ESRCH: gone. EPERM: another user's process, so not the app.
    return false;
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
  drainMs?: number;
}) {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const write = (message: unknown) =>
    output.write(`${JSON.stringify(message)}\n`);
  // Diagnostics go to stderr: stdout carries only the protocol.
  const warn = (message: string) =>
    process.stderr.write(`mcp-bridge: ${message}\n`);

  // Aborts what's still going once stdin has closed and the drain is over.
  const ended = new AbortController();

  // Sent back once `initialize` negotiates it, as the HTTP transport expects.
  let protocolVersion: string | undefined;

  // A port file's server, checked once: it must prove it knows the file's key
  // before the token goes to it, so a process that took the port of an app
  // that crashed never sees the token.
  type Proof = 'proven' | 'unreachable' | 'refused';
  const proven = new Map<string, Promise<Proof>>();
  const prove = ({ port, key }: PortFile) => {
    const id = `${port}:${key}`;
    let check = proven.get(id);
    if (!check) {
      check = (async () => {
        const nonce = randomBytes(32).toString('hex');
        let response: Response;
        try {
          response = await fetch(`http://127.0.0.1:${port}${PROOF_PATH}`, {
            method: 'POST',
            headers: { [NONCE_HEADER]: nonce },
            signal: AbortSignal.any([
              ended.signal,
              AbortSignal.timeout(PROOF_TIMEOUT_MS),
            ]),
          });
        } catch {
          return 'unreachable';
        }
        await response.body?.cancel();
        const got = Buffer.from(response.headers.get(PROOF_HEADER) ?? '');
        const want = Buffer.from(proofOf(key, nonce));
        return got.length === want.length && timingSafeEqual(got, want)
          ? 'proven'
          : 'refused';
      })();
      proven.set(id, check);
      // A failed check is tried again on the next message.
      void check.then((proof) => {
        if (proof !== 'proven') proven.delete(id);
      });
    }
    return check;
  };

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
        'RELAY_MCP_TOKEN is not set. Copy the config again from Relay › Settings › Access.',
      );
      return;
    }
    const file = readPortFile(path.join(options.userData, PORT_FILE));
    if (!file) return fail(message, -32000, NOT_RUNNING);
    if (!processAlive(file.pid)) {
      warn(`${PORT_FILE} is stale: process ${file.pid} has exited.`);
      return fail(message, -32000, NOT_RUNNING);
    }
    const { port } = file;
    const proof = await prove(file);
    if (proof === 'unreachable') return fail(message, -32000, NOT_RUNNING);
    if (proof === 'refused') {
      return fail(
        message,
        -32000,
        `Whatever listens on port ${port} isn't Relay, so the token wasn't sent. Quit and reopen Relay.`,
      );
    }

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
        signal: ended.signal,
      });
    } catch {
      // Connection refused: a stale port file from an app that quit.
      return fail(message, -32000, NOT_RUNNING);
    }

    if (response.status === 401) {
      return fail(
        message,
        -32001,
        'Relay refused the token. Copy the config again from Settings › Access.',
      );
    }
    const text = await response.text();
    if (!text.trim()) {
      if (!response.ok)
        fail(message, -32603, `Relay answered ${response.status}.`);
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
        return fail(message, -32603, `Relay answered ${response.status}.`);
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
          warn(errorMessage(error));
          fail(message, -32603, 'The bridge could not reach Relay.');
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
    setTimeout(() => ended.abort(), options.drainMs ?? DRAIN_MS).unref();
  });
}
