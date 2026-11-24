// @vitest-environment node
import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proofOf } from '../../mcp/bridge';
import { admit, BrowserBridge } from '../bridge';
import {
  answer,
  browserKeyFile,
  liveBrowserKey,
  PROOF_BYTES,
  proves,
  readBrowserKeyFile,
  removeBrowserKeyFile,
  writeBrowserKeyFile,
} from '../proof';

const KEY = 'a'.repeat(64);

/** A socket as `admit` sees it: records what's written, says when closed. */
class FakeSocket extends EventEmitter {
  written: string[] = [];
  destroyed = false;
  write(line: string) {
    this.written.push(line);
    return true;
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit('close');
  }
  /** The challenge Relay sent first. */
  get nonce(): string {
    return JSON.parse(this.written[0]).nonce;
  }
  say(message: unknown) {
    this.emit('data', Buffer.from(`${JSON.stringify(message)}\n`));
  }
}

const gate = (timeoutMs = 1000) => {
  const socket = new FakeSocket();
  const received: unknown[] = [];
  const onAdmit = vi.fn(() => (message: unknown) => received.push(message));
  admit(socket, { key: KEY, timeoutMs, onAdmit });
  return { socket, received, onAdmit };
};

describe('the bridge’s handshake', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks every connection to prove itself first', () => {
    const { socket } = gate();
    expect(JSON.parse(socket.written[0])).toEqual({
      type: 'challenge',
      nonce: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    // The key itself never goes on the socket.
    expect(socket.written.join('')).not.toContain(KEY);
  });

  it('admits a connection with the right proof, and passes on what follows', () => {
    const { socket, received, onAdmit } = gate();
    socket.say(answer(KEY, JSON.parse(socket.written[0])));
    socket.say({ type: 'hello', version: '0.1.0' });
    expect(onAdmit).toHaveBeenCalledTimes(1);
    expect(received).toEqual([{ type: 'hello', version: '0.1.0' }]);
    vi.advanceTimersByTime(5000);
    expect(socket.destroyed).toBe(false);
  });

  it('takes the proof and what follows in one chunk', () => {
    const { socket, received } = gate();
    const proof = answer(KEY, JSON.parse(socket.written[0]));
    socket.emit(
      'data',
      Buffer.from(`${JSON.stringify(proof)}\n{"type":"hello","version":"1"}\n`),
    );
    expect(received).toEqual([{ type: 'hello', version: '1' }]);
  });

  it('closes a wrong proof, and never delivers a message', () => {
    const { socket, received, onAdmit } = gate();
    socket.say({ type: 'proof', proof: proofOf('b'.repeat(64), socket.nonce) });
    socket.say({ type: 'hello', version: '0.1.0' });
    expect(socket.destroyed).toBe(true);
    expect(onAdmit).not.toHaveBeenCalled();
    expect(received).toEqual([]);
  });

  it('closes a connection that says anything else first', () => {
    const { socket, received, onAdmit } = gate();
    socket.say({ type: 'hello', version: '0.1.0' });
    socket.say(answer(KEY, JSON.parse(socket.written[0])));
    expect(socket.destroyed).toBe(true);
    expect(onAdmit).not.toHaveBeenCalled();
    expect(received).toEqual([]);
  });

  it('closes a connection that never answers', () => {
    const { socket, onAdmit } = gate(1000);
    vi.advanceTimersByTime(999);
    expect(socket.destroyed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(socket.destroyed).toBe(true);
    expect(onAdmit).not.toHaveBeenCalled();
  });

  it('closes a late proof, and never delivers a message', () => {
    const { socket, received, onAdmit } = gate(1000);
    vi.advanceTimersByTime(1000);
    socket.say(answer(KEY, JSON.parse(socket.written[0])));
    socket.say({ type: 'hello', version: '0.1.0' });
    expect(socket.destroyed).toBe(true);
    expect(onAdmit).not.toHaveBeenCalled();
    expect(received).toEqual([]);
  });

  it('closes a connection that sends a lot without proving itself', () => {
    const { socket, onAdmit } = gate();
    socket.emit('data', Buffer.alloc(PROOF_BYTES + 1, 'x'));
    expect(socket.destroyed).toBe(true);
    expect(onAdmit).not.toHaveBeenCalled();
  });

  it('answers only a challenge, and checks proofs exactly', () => {
    const nonce = 'f'.repeat(64);
    expect(answer(KEY, { type: 'call', nonce })).toBeNull();
    expect(answer(KEY, { type: 'challenge', nonce: 'not hex' })).toBeNull();
    const proof = answer(KEY, { type: 'challenge', nonce });
    expect(proves(KEY, nonce, proof)).toBe(true);
    expect(proves(KEY, 'e'.repeat(64), proof)).toBe(false);
    expect(proves(KEY, nonce, { type: 'proof', proof: 'short' })).toBe(false);
    expect(proves(KEY, nonce, null)).toBe(false);
  });
});

describe('the key file', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'relay-browser-key-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is beside the socket, or in the temp folder for a Windows pipe', () => {
    expect(browserKeyFile('/u/Relay/browser.sock', 'darwin')).toBe(
      '/u/Relay/browser.json',
    );
    expect(
      browserKeyFile('\\\\.\\pipe\\relay-browser-0123456789abcdef', 'win32'),
    ).toBe(path.join(tmpdir(), 'relay-browser-0123456789abcdef.json'));
  });

  it('is the user’s only, and only this launch removes it', () => {
    const file = path.join(dir, 'browser.json');
    // A crashed launch's, readable by anyone: replaced, with our mode.
    writeFileSync(file, '{}', { mode: 0o644 });
    const socket = path.join(dir, 'browser.sock');
    writeBrowserKeyFile(file, { socket, pid: process.pid, key: KEY });
    if (process.platform !== 'win32')
      expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readBrowserKeyFile(file)).toEqual({
      socket,
      pid: process.pid,
      key: KEY,
    });

    removeBrowserKeyFile(file, 'another launch’s key');
    expect(existsSync(file)).toBe(true);
    removeBrowserKeyFile(file, KEY);
    expect(existsSync(file)).toBe(false);
  });

  it('gives the key only for this socket while its Relay runs', () => {
    const file = path.join(dir, 'browser.json');
    const socket = path.join(dir, 'browser.sock');
    writeBrowserKeyFile(file, { socket, pid: process.pid, key: KEY });
    expect(liveBrowserKey(file, socket)).toBe(KEY);
    expect(liveBrowserKey(file, path.join(dir, 'other.sock'))).toBeNull();
    expect(liveBrowserKey(path.join(dir, 'missing.json'), socket)).toBeNull();
  });

  it('ignores and removes a stale file (its Relay has exited)', () => {
    const file = path.join(dir, 'browser.json');
    const socket = path.join(dir, 'browser.sock');
    // No process has id 0x7ffffffe.
    writeBrowserKeyFile(file, { socket, pid: 0x7ffffffe, key: KEY });
    expect(liveBrowserKey(file, socket)).toBeNull();
    expect(existsSync(file)).toBe(false);
  });

  it('is written as the bridge starts and removed as it stops', async () => {
    const socket = path.join(dir, 'browser.sock');
    const file = path.join(dir, 'browser.json');
    // A crashed launch's.
    writeBrowserKeyFile(file, { socket, pid: 0x7ffffffe, key: KEY });
    const bridge = new BrowserBridge({ socketPath: socket });
    try {
      await bridge.start();
    } catch (error) {
      // This sandbox may refuse to listen (EPERM): the key file must go too.
      expect(existsSync(file)).toBe(false);
      expect(String(error)).toMatch(/EPERM|EACCES/);
      return;
    }
    const written = readBrowserKeyFile(file);
    expect(written).toMatchObject({ socket, pid: process.pid });
    expect(written?.key).not.toBe(KEY);
    if (process.platform !== 'win32')
      expect(statSync(file).mode & 0o777).toBe(0o600);
    await bridge.stop();
    expect(existsSync(file)).toBe(false);
  });
});
