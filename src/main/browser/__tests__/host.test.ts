// @vitest-environment node
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import type net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proofOf } from '../../mcp/bridge';
import {
  browserSocketPath,
  encodeNative,
  LineDecoder,
  MAX_NATIVE_MESSAGE,
  NativeDecoder,
  NativeFramer,
  runBrowserHost,
} from '../host';
import { writeBrowserKeyFile } from '../proof';

/** A socket that records what's written and connects when told. */
class FakeSocket extends EventEmitter {
  written: string[] = [];
  write(text: string | Buffer) {
    this.written.push(text.toString());
    return true;
  }
  destroy() {
    this.emit('close');
  }
}

/** Stdout for the host: what it writes to the extension, decoded at once. */
function extensionSide() {
  const decoder = new NativeDecoder();
  const messages: unknown[] = [];
  const output = {
    write: (chunk: Buffer) => {
      messages.push(...decoder.push(chunk));
      return true;
    },
  } as unknown as NodeJS.WritableStream;
  return { output, messages };
}

describe('native messaging framing', () => {
  it('reads messages however the chunks are cut', () => {
    const bytes = Buffer.concat([
      encodeNative({ a: 1 }),
      encodeNative({ b: 'é' }),
    ]);
    const decoder = new NativeDecoder();
    const got = [
      ...decoder.push(bytes.subarray(0, 3)),
      ...decoder.push(bytes.subarray(3, 12)),
      ...decoder.push(bytes.subarray(12)),
    ];
    expect(got).toEqual([{ a: 1 }, { b: 'é' }]);
  });

  it('reads a large message cut into many chunks', () => {
    const picture = 'A'.repeat(5_000_000);
    const bytes = encodeNative({ type: 'reply', result: picture });
    const decoder = new NativeDecoder();
    const got: unknown[] = [];
    for (let at = 0; at < bytes.length; at += 65_536)
      got.push(...decoder.push(bytes.subarray(at, at + 65_536)));
    expect(got).toEqual([{ type: 'reply', result: picture }]);
  });

  it('stops reading at a length past the cap, keeping nothing', () => {
    const framer = new NativeFramer();
    const head = Buffer.alloc(4);
    head.writeUInt32LE(MAX_NATIVE_MESSAGE + 1);
    expect(framer.push(head)).toEqual([]);
    expect(framer.broken).toBe(true);
    expect(framer.push(encodeNative({ a: 1 }))).toEqual([]);
  });

  it('reads lines of JSON across chunks', () => {
    const lines = new LineDecoder();
    expect(lines.push('{"a":1}\n{"b"')).toEqual([{ a: 1 }]);
    expect(lines.push(':2}\n')).toEqual([{ b: 2 }]);
  });

  it('listens in userData, or on a pipe named after it on Windows', () => {
    expect(browserSocketPath('/u/Relay', 'darwin')).toBe(
      '/u/Relay/browser.sock',
    );
    expect(browserSocketPath('C:\\u\\Relay', 'win32')).toMatch(
      /^\\\\\.\\pipe\\relay-browser-[0-9a-f]{16}$/,
    );
  });
});

describe('the native host', () => {
  const KEY = 'c'.repeat(64);
  const NONCE = 'd'.repeat(64);
  const SOCKET = '/x/browser.sock';
  let dir: string;
  let keyFile: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'relay-host-'));
    keyFile = path.join(dir, 'browser.json');
    writeBrowserKeyFile(keyFile, {
      socket: SOCKET,
      pid: process.pid,
      key: KEY,
    });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** Relay accepting the host: it connects, then Relay sends its challenge. */
  const challenge = (socket: FakeSocket) => {
    socket.emit('connect');
    socket.emit(
      'data',
      Buffer.from(`${JSON.stringify({ type: 'challenge', nonce: NONCE })}\n`),
    );
  };

  const start = () => {
    const input = new PassThrough();
    const { output, messages } = extensionSide();
    const sockets: FakeSocket[] = [];
    const exit = vi.fn();
    vi.useFakeTimers();
    runBrowserHost({
      socketPath: SOCKET,
      keyFile,
      input,
      output,
      exit,
      retryMs: 1000,
      connect: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket as unknown as net.Socket;
      },
    });
    return { input, out: messages, sockets, exit };
  };

  it('pipes the extension to Relay and back once Relay answers', () => {
    const { input, out, sockets } = start();
    expect(out).toEqual([{ type: 'relay', connected: false }]);

    // Before Relay answers, what the extension says is dropped.
    input.emit('data', encodeNative({ type: 'hello', version: '0.1.0' }));
    expect(sockets[0].written).toEqual([]);

    // Connected, but not proven yet: still not there for the extension.
    sockets[0].emit('connect');
    expect(out.at(-1)).toEqual({ type: 'relay', connected: false });

    challenge(sockets[0]);
    expect(out.at(-1)).toEqual({ type: 'relay', connected: true });
    // The challenge isn't passed to the extension.
    expect(out).not.toContainEqual(expect.objectContaining({ nonce: NONCE }));
    input.emit('data', encodeNative({ type: 'hello', version: '0.1.0' }));
    expect(sockets[0].written).toEqual([
      `${JSON.stringify({ type: 'proof', proof: proofOf(KEY, NONCE) })}\n`,
      '{"type":"hello","version":"0.1.0"}\n',
    ]);
    expect(sockets[0].written.join('')).not.toContain(KEY);

    sockets[0].emit('data', Buffer.from('{"type":"call","id":1}\n'));
    expect(out.at(-1)).toEqual({ type: 'call', id: 1 });
    vi.useRealTimers();
  });

  it('drops a socket that isn’t Relay with this launch’s key, and tries again', () => {
    const { out, sockets } = start();
    // Not a challenge first.
    sockets[0].emit('connect');
    sockets[0].emit('data', Buffer.from('{"type":"call","id":1}\n'));
    expect(sockets[0].written).toEqual([]);
    expect(out).toEqual([{ type: 'relay', connected: false }]);
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);

    // No key file for this socket (Relay quit, or crashed): no answer.
    rmSync(keyFile);
    challenge(sockets[1]);
    expect(sockets[1].written).toEqual([]);
    expect(out).toEqual([{ type: 'relay', connected: false }]);
    vi.useRealTimers();
  });

  it('says when Relay goes, and connects again', () => {
    const { out, sockets } = start();
    challenge(sockets[0]);
    sockets[0].emit('close');
    expect(out.at(-1)).toEqual({ type: 'relay', connected: false });
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    vi.useRealTimers();
  });

  it('exits when the extension sends a length past the cap', () => {
    const { input, exit } = start();
    const head = Buffer.alloc(4);
    head.writeUInt32LE(0xffffffff);
    input.emit('data', head);
    expect(exit).toHaveBeenCalledWith(1);
    vi.useRealTimers();
  });

  it('exits when Chrome closes its input', () => {
    const { input, exit, sockets } = start();
    input.end();
    input.emit('end');
    expect(exit).toHaveBeenCalledWith(0);
    vi.advanceTimersByTime(5000);
    expect(sockets).toHaveLength(1);
    vi.useRealTimers();
  });
});
