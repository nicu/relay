// Checks a release before anything installs (docs/updates.md › Signing): its
// manifest is signed by a key the app holds, says this version and platform,
// and each downloaded file is the size and SHA-256 it lists. Electron-free.

import {
  createHash,
  createPublicKey,
  verify,
  type KeyObject,
} from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import {
  parseManifest,
  type ManifestFile,
  type ReleaseManifest,
} from './manifest';

/** What a check refused, said so the update's line can show it. */
export class UpdateRefused extends Error {}

/** An Ed25519 public key from its SPKI DER in base64, or null if it isn't one. */
export function publicKey(spkiBase64: string): KeyObject | null {
  try {
    const key = createPublicKey({
      key: Buffer.from(spkiBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

/** An Ed25519 signature is 64 bytes; base64 of anything else is refused. */
function signatureBytes(text: string) {
  const trimmed = text.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) return null;
  const bytes = Buffer.from(trimmed, 'base64');
  return bytes.length === 64 ? bytes : null;
}

/**
 * The manifest in `bytes` when `signature` is one of `keys`' over exactly
 * those bytes and it describes `expected`; throws `UpdateRefused` otherwise.
 * Several keys let a new one ship a release before it signs (rotation).
 */
export function verifyManifest(
  bytes: Uint8Array,
  signature: string,
  keys: readonly string[],
  expected: { version: string; platform: string; arch: string },
): ReleaseManifest {
  const sig = signatureBytes(signature);
  if (!sig) throw new UpdateRefused('The update’s signature is malformed.');
  const signed = keys.some((spki) => {
    const key = publicKey(spki);
    return key !== null && verify(null, bytes, key, sig);
  });
  if (!signed)
    throw new UpdateRefused('The update isn’t signed by Relay’s release key.');
  const manifest = parseManifest(Buffer.from(bytes).toString('utf8'));
  if (!manifest)
    throw new UpdateRefused('The update’s file list is malformed.');
  if (manifest.version !== expected.version)
    throw new UpdateRefused(
      `The signed file list is for Relay ${manifest.version}, not ${expected.version}.`,
    );
  if (
    manifest.platform !== expected.platform ||
    manifest.arch !== expected.arch
  )
    throw new UpdateRefused('The signed file list is for another platform.');
  return manifest;
}

/** The manifest's entry for an asset; throws when it lists none. */
export function manifestEntry(manifest: ReleaseManifest, name: string) {
  const entry = manifest.files.find((file) => file.name === name);
  if (!entry)
    throw new UpdateRefused(`${name} isn’t in the update’s signed file list.`);
  return entry;
}

/** SHA-256 of a file, read as a stream. */
export async function sha256File(file: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Throws unless the file on disk is the size and SHA-256 `entry` lists. */
export async function verifyFile(file: string, entry: ManifestFile) {
  const { size } = await stat(file);
  if (size !== entry.size)
    throw new UpdateRefused(`${entry.name} isn’t the size its release lists.`);
  if ((await sha256File(file)) !== entry.sha256)
    throw new UpdateRefused(`${entry.name} doesn’t match its signed checksum.`);
}
