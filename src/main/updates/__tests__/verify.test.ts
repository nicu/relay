// @vitest-environment node
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeManifest, type ReleaseManifest } from '../manifest';
import { parseReleases } from '../squirrel';
import {
  manifestEntry,
  sha256File,
  UpdateRefused,
  verifyFile,
  verifyManifest,
} from '../verify';

vi.mock('electron', () => {
  throw new Error('Checking a release needs no Electron.');
});

/** A throwaway Ed25519 pair: the private key and the public one as the app lists it. */
function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const spki = publicKey
    .export({ type: 'spki', format: 'der' })
    .toString('base64');
  return { privateKey, spki };
}

const signed = (bytes: Uint8Array, key: KeyObject) =>
  sign(null, bytes, key).toString('base64');

const expected = { version: '1.2.0', platform: 'darwin', arch: 'arm64' };

let folder: string;
let zip: string;
let manifest: ReleaseManifest;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'relay-verify-'));
  zip = path.join(folder, 'Relay-darwin-arm64-1.2.0.zip');
  await writeFile(zip, 'the app');
  manifest = {
    ...expected,
    files: [
      {
        name: 'Relay-darwin-arm64-1.2.0.zip',
        size: 7,
        sha256: await sha256File(zip),
      },
    ],
  };
});
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('a release’s signed manifest', () => {
  it('is taken when one of the keys signed exactly its bytes', () => {
    const { privateKey, spki } = keyPair();
    const bytes = Buffer.from(serializeManifest(manifest));
    expect(
      verifyManifest(bytes, signed(bytes, privateKey), [spki], expected),
    ).toEqual(manifest);
  });

  it('is refused when signed by a key the app doesn’t hold', () => {
    const { spki } = keyPair();
    const other = keyPair();
    const bytes = Buffer.from(serializeManifest(manifest));
    expect(() =>
      verifyManifest(bytes, signed(bytes, other.privateKey), [spki], expected),
    ).toThrow(UpdateRefused);
  });

  it('is refused when a byte changed after signing', () => {
    const { privateKey, spki } = keyPair();
    const bytes = Buffer.from(serializeManifest(manifest));
    const signature = signed(bytes, privateKey);
    const tampered = Buffer.from(
      serializeManifest({
        ...manifest,
        files: [{ ...manifest.files[0], sha256: '0'.repeat(64) }],
      }),
    );
    expect(() => verifyManifest(tampered, signature, [spki], expected)).toThrow(
      'isn’t signed by Relay’s release key',
    );
  });

  it('is refused for another version or platform, though signed', () => {
    const { privateKey, spki } = keyPair();
    const old = Buffer.from(
      serializeManifest({ ...manifest, version: '1.1.0' }),
    );
    expect(() =>
      verifyManifest(old, signed(old, privateKey), [spki], expected),
    ).toThrow('is for Relay 1.1.0, not 1.2.0');
    const intel = Buffer.from(serializeManifest({ ...manifest, arch: 'x64' }));
    expect(() =>
      verifyManifest(intel, signed(intel, privateKey), [spki], expected),
    ).toThrow('another platform');
  });

  it('is refused with a malformed signature or none of the keys', () => {
    const { privateKey, spki } = keyPair();
    const bytes = Buffer.from(serializeManifest(manifest));
    expect(() =>
      verifyManifest(bytes, 'not base64!', [spki], expected),
    ).toThrow('malformed');
    expect(() =>
      verifyManifest(bytes, signed(bytes, privateKey), [], expected),
    ).toThrow(UpdateRefused);
  });

  it('takes either key while rotating', () => {
    const current = keyPair();
    const next = keyPair();
    const keys = [current.spki, next.spki];
    const bytes = Buffer.from(serializeManifest(manifest));
    for (const { privateKey } of [current, next]) {
      expect(
        verifyManifest(bytes, signed(bytes, privateKey), keys, expected)
          .version,
      ).toBe('1.2.0');
    }
  });
});

describe('a downloaded file', () => {
  it('passes when its size and SHA-256 are the manifest’s', async () => {
    await expect(
      verifyFile(zip, manifestEntry(manifest, manifest.files[0].name)),
    ).resolves.toBeUndefined();
  });

  it('is refused when tampered, though the same size', async () => {
    await writeFile(zip, 'the bad');
    await expect(verifyFile(zip, manifest.files[0])).rejects.toThrow(
      'doesn’t match its signed checksum',
    );
  });

  it('is refused at the wrong size', async () => {
    await writeFile(zip, 'the app, and more');
    await expect(verifyFile(zip, manifest.files[0])).rejects.toThrow(
      'isn’t the size',
    );
  });

  it('is refused when the manifest doesn’t list it', () => {
    expect(() => manifestEntry(manifest, 'Relay-darwin-x64-1.2.0.zip')).toThrow(
      'isn’t in the update’s signed file list',
    );
  });
});

describe('Squirrel’s RELEASES', () => {
  it('names each package with its SHA-1 and size', () => {
    expect(
      parseReleases(`﻿${'A'.repeat(40)} relay-1.2.0-full.nupkg 1234\r\n`),
    ).toEqual([
      { sha1: 'a'.repeat(40), name: 'relay-1.2.0-full.nupkg', size: 1234 },
    ]);
  });

  it('refuses a package name that leaves its folder', () => {
    expect(() => parseReleases(`${'a'.repeat(40)} ../outside.nupkg 1`)).toThrow(
      UpdateRefused,
    );
    expect(() => parseReleases('')).toThrow(UpdateRefused);
  });
});
