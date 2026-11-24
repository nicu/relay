import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { net, protocol } from 'electron';
import {
  AVATAR_SCHEME,
  isAvatarHost,
  parseAvatarUrl,
} from '../../shared/avatars';
import type { AppContext } from '../core/context';
import { sniff } from '../attachments/bytes';
import { DAY, type ReadCache } from '../sync/read-cache';
import { errorMessage } from '../../shared/errors';

/** An avatar is a small picture: anything bigger isn't one. */
const MAX_AVATAR_BYTES = 1024 * 1024;

export interface AvatarsFeature {
  /** Puts a Jira avatar in the cache unless it's there; false if it can't be. */
  cache(url: string): Promise<boolean>;
  /** What the cache holds on disk. */
  cacheStats(): { bytes: number; files: number };
  /** Deletes every cached avatar (Clear data). */
  clearAll(): void;
}

const refuse = (status: number) => new Response(null, { status });

/**
 * Avatars (docs/data-layer.md): serves people's pictures on
 * `jira-avatar://img/<url>`, from the account folder's `avatars` or else
 * from Jira's avatar hosts. A folder of its own, outside the attachment
 * cache's size and age limits: avatars are few and small, and offline a
 * missing one is a face gone from every thread. Only PNG, JPEG, GIF and
 * WebP, checked by their bytes; anything else shows initials, and isn't
 * asked again for a day (a failure: for Sync every).
 */
export function registerAvatars(
  context: AppContext,
  reads: ReadCache,
): AvatarsFeature {
  const dir = path.join(context.accounts.dataDir, 'avatars');
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  // Named by the URL's hash: never a path, whatever the URL holds.
  const fileOf = (url: string) =>
    path.join(dir, createHash('sha256').update(url).digest('hex'));

  // One download per avatar at a time, however many <img> ask for it.
  const loading = new Map<string, Promise<Uint8Array | null>>();

  const fromJira = (url: string) => {
    const file = fileOf(url);
    const pending = loading.get(file);
    if (pending) return pending;
    const read = `avatar:${path.basename(file)}`;
    const work = (async () => {
      if (!net.isOnline()) return null;
      if (reads.held(read, DAY)) return null;
      try {
        const response = await net.fetch(url, { credentials: 'omit' });
        // The source was checked (isAvatarHost, its Gravatar fallback too);
        // `response.url` stays empty in Electron, so there's nothing after.
        if (!response.ok) {
          if (response.status >= 500 || response.status === 429)
            throw new Error(`It answered ${response.status}.`);
          reads.mark(read);
          return null;
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > MAX_AVATAR_BYTES || !sniff(bytes)) {
          reads.mark(read);
          return null;
        }
        await writeFile(file, bytes, { mode: 0o600 });
        return bytes;
      } catch (error) {
        // Offline says nothing about the picture.
        if (net.isOnline()) reads.fail(read, error);
        throw error;
      }
    })();
    loading.set(file, work);
    const settled = () => void loading.delete(file);
    work.then(settled, settled);
    return work;
  };

  const load = async (url: string) => {
    try {
      const bytes = await readFile(fileOf(url));
      return new Uint8Array(bytes);
    } catch {
      return fromJira(url);
    }
  };

  context.scope.add(() => protocol.unhandle(AVATAR_SCHEME));
  protocol.handle(AVATAR_SCHEME, async (request) => {
    if (request.method !== 'GET') return refuse(405);
    const url = parseAvatarUrl(request.url);
    if (!url) return refuse(404);
    let bytes: Uint8Array | null;
    try {
      bytes = await load(url);
    } catch (error) {
      console.warn(`Avatar not loaded: ${errorMessage(error)}`);
      return refuse(502);
    }
    const type = bytes && sniff(bytes);
    if (!bytes || !type) return refuse(404);
    return new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });

  const files = () => {
    try {
      return readdirSync(dir).map((name) => path.join(dir, name));
    } catch {
      return [];
    }
  };

  return {
    async cache(url) {
      if (!isAvatarHost(url)) return false;
      if (existsSync(fileOf(url))) return true;
      return (await fromJira(url)) !== null;
    },
    cacheStats() {
      const all = files();
      let bytes = 0;
      for (const file of all) {
        try {
          bytes += statSync(file).size;
        } catch {
          // Deleted meanwhile.
        }
      }
      return { bytes, files: all.length };
    },
    clearAll() {
      for (const file of files()) rmSync(file, { force: true });
      reads.forgetPrefix('avatar:');
    },
  };
}
