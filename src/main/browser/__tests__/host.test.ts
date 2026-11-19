// @vitest-environment node
import { EventEmitter } from 'node:events';
import type net from 'node:net';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import {
  browserSocketPath,
  encodeNative,
  LineDecoder,
  NativeDecoder,
  runBrowserHost,
} from '../host';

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
  const start = () => {
    const input = new PassThrough();
    const { output, messages } = extensionSide();
    const sockets: FakeSocket[] = [];
    const exit = vi.fn();
    vi.useFakeTimers();
    runBrowserHost({
      socketPath: '/x/browser.sock',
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

    sockets[0].emit('connect');
    expect(out.at(-1)).toEqual({ type: 'relay', connected: true });
    input.emit('data', encodeNative({ type: 'hello', version: '0.1.0' }));
    expect(sockets[0].written).toEqual([
      '{"type":"hello","version":"0.1.0"}\n',
    ]);

    sockets[0].emit('data', Buffer.from('{"type":"call","id":1}\n'));
    expect(out.at(-1)).toEqual({ type: 'call', id: 1 });
    vi.useRealTimers();
  });

  it('says when Relay goes, and connects again', () => {
    const { out, sockets } = start();
    sockets[0].emit('connect');
    sockets[0].emit('close');
    expect(out.at(-1)).toEqual({ type: 'relay', connected: false });
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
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
