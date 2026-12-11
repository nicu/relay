// The browser extension's native host (docs/plans/browser-bridge.md ›
// Transport): Chrome starts it when the extension connects, and it pipes
// native messaging (a 4-byte length, then JSON) on stdio to Relay's socket
// (one JSON message per line) and back. It holds nothing and decides nothing,
// but answers Relay's challenge with the key file's key first (`proof.ts`).
// Plain Node: it runs inside the app binary (`Relay --browser-host`) and as
// the dev script.

import { createHash } from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { BROWSER_SOCKET, type RelayState } from '../../shared/browser';
import { answer, browserKeyFile, liveBrowserKey } from './proof';

export const BROWSER_HOST_FLAG = '--browser-host';

const NEWLINE = Buffer.from('\n');

/** Where Relay listens for hosts: in `userData`, or a pipe named after it. */
export function browserSocketPath(
  userData: string,
  platform: NodeJS.Platform = process.platform,
) {
  if (platform !== 'win32') return path.join(userData, BROWSER_SOCKET);
  const id = createHash('sha256').update(userData).digest('hex').slice(0, 16);
  return `\\\\.\\pipe\\relay-browser-${id}`;
}

/** One native message: its length (little-endian, 32 bits), then its JSON. */
export function encodeNative(message: unknown) {
  return frameNative(Buffer.from(JSON.stringify(message), 'utf8'));
}

/** A JSON body already in bytes, framed as a native message. */
export function frameNative(body: Buffer) {
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length, 0);
  return Buffer.concat([head, body]);
}

/**
 * The longest message the extension may send. Chrome sends at most 1 MiB;
 * past this the stream is out of step, not a message.
 */
export const MAX_NATIVE_MESSAGE = 64 * 1024 * 1024;

/**
 * Native messages' bodies out of a stream's chunks, however they're cut.
 * Chunks are joined once per message, so a large one (a screenshot) costs
 * its size, not its size times its chunks. A length past
 * {@link MAX_NATIVE_MESSAGE} breaks it: nothing more is read or kept.
 */
export class NativeFramer {
  private chunks: Buffer[] = [];
  private size = 0;
  broken = false;

  push(chunk: Buffer): Buffer[] {
    if (this.broken) return [];
    this.chunks.push(chunk);
    this.size += chunk.length;
    const bodies: Buffer[] = [];
    while (this.size >= 4) {
      const head =
        this.chunks[0].length >= 4
          ? this.chunks[0]
          : Buffer.concat(this.chunks, this.size);
      const length = head.readUInt32LE(0);
      if (length > MAX_NATIVE_MESSAGE) {
        this.broken = true;
        this.chunks = [];
        this.size = 0;
        return bodies;
      }
      if (this.size < 4 + length) break;
      const all =
        this.chunks.length === 1
          ? this.chunks[0]
          : Buffer.concat(this.chunks, this.size);
      bodies.push(all.subarray(4, 4 + length));
      const rest = all.subarray(4 + length);
      this.chunks = rest.length > 0 ? [rest] : [];
      this.size = rest.length;
    }
    return bodies;
  }
}

/** Lines out of a socket's chunks, as bytes; joined once per line. */
export class LineSplitter {
  private chunks: Buffer[] = [];

  push(chunk: Buffer | string): Buffer[] {
    let rest = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    const lines: Buffer[] = [];
    for (let end = rest.indexOf(10); end !== -1; end = rest.indexOf(10)) {
      this.chunks.push(rest.subarray(0, end));
      lines.push(Buffer.concat(this.chunks));
      this.chunks = [];
      rest = rest.subarray(end + 1);
    }
    if (rest.length > 0) this.chunks.push(rest);
    return lines;
  }
}

const parse = (bytes: Buffer): unknown[] => {
  try {
    return [JSON.parse(bytes.toString('utf8'))];
  } catch {
    return [];
  }
};

/** Native messages out of a stream's chunks, parsed. */
export class NativeDecoder {
  private framer = new NativeFramer();

  push(chunk: Buffer): unknown[] {
    return this.framer.push(chunk).flatMap(parse);
  }
}

/** Lines of JSON out of a socket's chunks, parsed. */
export class LineDecoder {
  private lines = new LineSplitter();

  push(chunk: Buffer | string): unknown[] {
    return this.lines
      .push(chunk)
      .filter((line) => line.some((byte) => byte > 32))
      .flatMap(parse);
  }
}

export function runBrowserHost(options: {
  socketPath: string;
  /** Where Relay keeps this launch's key; beside the socket by default. */
  keyFile?: string;
  exit: (code: number) => void;
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  /** How long to wait before trying Relay's socket again. */
  retryMs?: number;
  connect?: (path: string) => net.Socket;
}) {
  const input: NodeJS.ReadableStream = options.input ?? process.stdin;
  const output: NodeJS.WritableStream = options.output ?? process.stdout;
  const retryMs = options.retryMs ?? 2000;
  const connect = options.connect ?? ((at: string) => net.connect(at));
  const keyFile = options.keyFile ?? browserKeyFile(options.socketPath);
  const toExtension = (message: unknown) => output.write(encodeNative(message));
  const tell = (connected: boolean) =>
    toExtension({ type: 'relay', connected } satisfies RelayState);

  let socket: net.Socket | null = null;
  let connected = false;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const open = () => {
    retry = null;
    if (closed) return;
    const lines = new LineSplitter();
    const next = connect(options.socketPath);
    socket = next;
    // Relay's first line is its challenge: answered with the key file's key
    // (read now: it's new each launch). No key, or no challenge: dropped, and
    // tried again.
    let dropped = false;
    const prove = (line: Buffer) => {
      const key = liveBrowserKey(keyFile, options.socketPath);
      const proof = key ? answer(key, parse(line)[0]) : null;
      if (!proof) {
        dropped = true;
        next.destroy();
        return;
      }
      next.write(`${JSON.stringify(proof)}\n`);
      connected = true;
      // The extension says hello and sends its tabs again on this.
      tell(true);
    };
    // Relay's lines after it are JSON already: framed as they are, never
    // parsed.
    next.on('data', (chunk) => {
      for (const line of lines.push(chunk)) {
        if (line.length === 0 || dropped) continue;
        if (!connected) prove(line);
        else output.write(frameNative(line));
      }
    });
    next.on('error', () => undefined);
    next.on('close', () => {
      if (socket !== next) return;
      socket = null;
      if (connected) tell(false);
      connected = false;
      if (!closed) retry = setTimeout(open, retryMs);
    });
  };

  // The extension's JSON goes on as it came, a line each (JSON has no raw
  // newline): a screenshot isn't parsed and written again on the way.
  const framer = new NativeFramer();
  input.on('data', (chunk: Buffer) => {
    for (const body of framer.push(chunk)) {
      // While Relay isn't there, what the extension says is dropped: it
      // says it all again once told Relay is back.
      if (connected && socket) socket.write(Buffer.concat([body, NEWLINE]));
    }
    // Out of step with Chrome: nothing after it can be read, so it ends.
    if (framer.broken) end(1);
  });
  // Chrome closes stdin when the extension disconnects (or Chrome quits).
  const end = (code: number) => {
    if (closed) return;
    closed = true;
    if (retry) clearTimeout(retry);
    socket?.destroy();
    options.exit(code);
  };
  input.on('end', () => end(0));

  // Not running yet is the usual case at first: say so, then keep trying.
  tell(false);
  open();
}
