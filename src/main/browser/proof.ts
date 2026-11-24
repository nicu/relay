// How a native host proves to Relay that it may use the browser bridge
// (docs/security.md › Browser bridge): main writes a fresh key per launch to a
// file only this user can read, sends every connection a nonce, and takes
// nothing from it until it answers HMAC(key, nonce). The key never crosses the
// socket. Shared by both sides; Electron-free.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { processAlive, proofOf } from '../mcp/bridge';

/** The key file's name, beside the socket (in `userData`). */
export const BROWSER_KEY_FILE = 'browser.json';

/** How long a connection has to prove itself before it's dropped. */
export const PROOF_MS = 3000;

/** At most this much from a connection before it has proven itself. */
export const PROOF_BYTES = 4096;

/** What main writes for hosts while it listens, mode `0600`. */
export interface BrowserKeyFile {
  /** The socket (or pipe) the key is for. */
  socket: string;
  /** Relay's main process: the file is stale once it has exited. */
  pid: number;
  /** A fresh secret per launch; a host proves it holds it. */
  key: string;
}

/** Main → host, first on every connection. */
export interface Challenge {
  type: 'challenge';
  nonce: string;
}

/** Host → main, its answer, before anything else. */
export interface Proof {
  type: 'proof';
  proof: string;
}

/**
 * Where the key file for this socket is: beside it, in `userData`; a pipe
 * has no folder, so on Windows it's in this user's temp folder, named after
 * the pipe.
 */
export function browserKeyFile(
  socketPath: string,
  platform: NodeJS.Platform = process.platform,
) {
  if (platform !== 'win32')
    return path.join(path.dirname(socketPath), BROWSER_KEY_FILE);
  return path.join(tmpdir(), `${path.win32.basename(socketPath)}.json`);
}

export const freshKey = () => randomBytes(32).toString('hex');

/** Writes the key file, readable and writable by this user only. */
export function writeBrowserKeyFile(file: string, contents: BrowserKeyFile) {
  // A file left by a crashed launch goes first, so the mode is ours.
  rmSync(file, { force: true });
  writeFileSync(file, JSON.stringify(contents), { mode: 0o600 });
  chmodSync(file, 0o600);
}

/** The key file at this path, or null when it's missing or malformed. */
export function readBrowserKeyFile(file: string): BrowserKeyFile | null {
  try {
    const { socket, pid, key } = JSON.parse(readFileSync(file, 'utf8')) as {
      socket?: unknown;
      pid?: unknown;
      key?: unknown;
    };
    if (typeof socket !== 'string' || !Number.isInteger(pid)) return null;
    if (typeof key !== 'string' || !key) return null;
    return { socket, pid: pid as number, key };
  } catch {
    return null;
  }
}

/** Removes the key file if it still holds this key (not a later launch's). */
export function removeBrowserKeyFile(file: string, key: string) {
  if (readBrowserKeyFile(file)?.key === key) rmSync(file, { force: true });
}

/**
 * The key a host should prove with: the file's, when it's for this socket and
 * its Relay still runs; a stale one (a crash) is removed.
 */
export function liveBrowserKey(file: string, socketPath: string) {
  const contents = readBrowserKeyFile(file);
  if (!contents || contents.socket !== socketPath) return null;
  if (!processAlive(contents.pid)) {
    rmSync(file, { force: true });
    return null;
  }
  return contents.key;
}

export const challenge = (): Challenge => ({
  type: 'challenge',
  nonce: randomBytes(32).toString('hex'),
});

/** The host's answer to a challenge, or null when it isn't one. */
export function answer(key: string, message: unknown): Proof | null {
  const nonce = (message as Partial<Challenge> | null)?.nonce;
  if ((message as Partial<Challenge> | null)?.type !== 'challenge') return null;
  if (typeof nonce !== 'string' || !/^[0-9a-f]{16,128}$/.test(nonce))
    return null;
  return { type: 'proof', proof: proofOf(key, nonce) };
}

/** Whether `message` is the right answer to `nonce`, compared in constant time. */
export function proves(key: string, nonce: string, message: unknown) {
  if (!message || typeof message !== 'object') return false;
  const { type, proof } = message as Partial<Proof>;
  if (type !== 'proof' || typeof proof !== 'string') return false;
  const got = Buffer.from(proof);
  const want = Buffer.from(proofOf(key, nonce));
  return got.length === want.length && timingSafeEqual(got, want);
}
