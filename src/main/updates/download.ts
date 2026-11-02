// Downloads a release's assets (docs/updates.md › Signing): only from
// GitHub's release hosts over https, every redirect checked, always into a
// fresh `.partial` file whose size and SHA-256 are checked before it takes
// its name. Electron-free: main hands in the request (`Fetcher`).

import { createHash } from 'node:crypto';
import { open, rename, rm } from 'node:fs/promises';
import { UpdateRefused } from './verify';

/** Where a release asset may come from: its page, then GitHub's file hosts. */
const ASSET_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

/** Small files (a manifest, its signature, RELEASES) are never bigger. */
const SMALL_MAX_BYTES = 256 * 1024;

/** A response: its status and its body, chunk by chunk. */
export interface Fetched {
  status: number;
  body: AsyncIterable<Uint8Array>;
}

/**
 * A GET of `url` that asks `allowRedirect` before following each redirect
 * and fails when it says no.
 */
export type Fetcher = (
  url: string,
  allowRedirect: (to: string) => boolean,
) => Promise<Fetched>;

/** https on one of GitHub's release hosts, default port, no user name. */
export function isReleaseAssetUrl(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === 'https:' &&
    ASSET_HOSTS.has(parsed.hostname) &&
    !parsed.port &&
    !parsed.username &&
    !parsed.password
  );
}

async function get(fetcher: Fetcher, url: string) {
  if (!isReleaseAssetUrl(url))
    throw new UpdateRefused('The update isn’t on GitHub’s release hosts.');
  const response = await fetcher(url, isReleaseAssetUrl);
  if (response.status !== 200)
    throw new Error(`GitHub answered ${response.status}.`);
  return response.body;
}

/** A small asset, whole, in memory; refused past `SMALL_MAX_BYTES`. */
export async function fetchSmall(fetcher: Fetcher, url: string) {
  const chunks: Uint8Array[] = [];
  let received = 0;
  for await (const chunk of await get(fetcher, url)) {
    received += chunk.byteLength;
    if (received > SMALL_MAX_BYTES)
      throw new UpdateRefused('A file of the update is too big.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * `url` to `file`: streamed into a fresh `<file>.partial` (one left by an
 * earlier try is removed, never resumed or trusted), refused the moment it
 * passes `expected.size`, then checked whole (size, and SHA-256 when the
 * signed manifest gave one). `prepare` runs on the checked partial file
 * (the quarantine flag) before it is renamed to `file`. On any failure
 * nothing is left behind.
 */
export async function downloadAsset(options: {
  fetcher: Fetcher;
  url: string;
  file: string;
  expected: { size: number; sha256?: string };
  onProgress?: (fraction: number) => void;
  prepare?: (partial: string) => Promise<void>;
}) {
  const { fetcher, url, file, expected, onProgress, prepare } = options;
  const partial = `${file}.partial`;
  await rm(partial, { force: true });
  try {
    const body = await get(fetcher, url);
    // `wx`: a file that appeared since is someone else's, not resumed.
    const out = await open(partial, 'wx');
    const hash = createHash('sha256');
    let received = 0;
    try {
      for await (const chunk of body) {
        received += chunk.byteLength;
        if (received > expected.size)
          throw new UpdateRefused(
            'The update is bigger than its release says.',
          );
        hash.update(chunk);
        await out.write(chunk);
        onProgress?.(expected.size ? received / expected.size : 1);
      }
    } finally {
      await out.close();
    }
    if (received !== expected.size)
      throw new UpdateRefused('The update arrived incomplete.');
    if (expected.sha256 && hash.digest('hex') !== expected.sha256)
      throw new UpdateRefused('The update doesn’t match its signed checksum.');
    await prepare?.(partial);
    await rename(partial, file);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}
