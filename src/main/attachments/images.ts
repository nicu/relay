import { createReadStream } from 'node:fs';
import { open, utimes, writeFile, type FileHandle } from 'node:fs/promises';
import { Readable } from 'node:stream';
import {
  MAX_VIEWED_BYTES,
  isVideo,
  type AttachmentVariant,
  type ImageType,
} from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import type { Preferences } from '../../shared/settings';
import { isRefusal } from '../jira/errors';
import type { ClientSource } from '../sync/deps';
import { DAY, type ReadCache } from '../sync/read-cache';
import { SNIFF_BYTES, sniff } from './bytes';
import { MB, type AttachmentCache } from './cache';

/** Thumbnails are asked for at this size; Jira keeps the aspect ratio. */
const THUMB = { width: 640, height: 480 };
/** An image with no thumbnail is shown whole when it's no bigger than this. */
const THUMB_FALLBACK_BYTES = 5 * MB;
/** With the disk cache off, what's kept in memory of the latest images. */
const MEMORY_BYTES = 32 * MB;

export interface FileSources {
  client: ClientSource;
  online: () => boolean;
  prefs: () => Preferences;
  cache: Pick<AttachmentCache, 'fileOf' | 'pruneSoon'>;
  /** What Jira had no file for, and what failed (sync/read-cache.ts). */
  reads: ReadCache;
}

/**
 * A cached file, streamed from disk rather than read into memory: only its
 * first bytes are read here, to know its type. Viewing it marks it used.
 */
async function fromDisk(file: string) {
  let handle: FileHandle;
  try {
    handle = await open(file, 'r');
  } catch {
    return null;
  }
  try {
    const head = new Uint8Array(SNIFF_BYTES);
    await handle.read(head, 0, SNIFF_BYTES, 0);
    const type = sniff(head);
    if (!type) return null;
    const now = new Date();
    void utimes(file, now, now).catch(() => undefined);
    return {
      type,
      body: Readable.toWeb(createReadStream(file)) as ReadableStream,
    };
  } finally {
    await handle.close();
  }
}

/**
 * Images, and videos' thumbnails: from the cache, else from Jira into it.
 * Nothing but the images we draw is ever cached or served, by their bytes.
 */
export function createImageSource({
  client,
  online,
  prefs,
  cache,
  reads,
  pendingPath,
}: FileSources & {
  /** A file added in the app, on disk until uploaded. */
  pendingPath: (id: string) => string | null | undefined;
}) {
  /**
   * A file's bytes, in memory. A thumbnail Jira can't make falls back to the
   * full file only when `fallback` allows (a small image, never a video).
   */
  const download = async (
    id: string,
    variant: AttachmentVariant,
    fallback: boolean,
  ) => {
    const jira = client();
    if (!jira || !online()) return null;
    const full = () =>
      jira.issueAttachments.getAttachmentContent({ id, redirect: false });
    if (variant === 'full') return full();
    try {
      return await jira.issueAttachments.getAttachmentThumbnail({
        id,
        redirect: false,
        fallbackToDefault: false,
        ...THUMB,
      });
    } catch (error) {
      // Some images (animated GIFs, odd sizes) have no thumbnail.
      if (!fallback || !isRefusal(error)) throw error;
      return full();
    }
  };

  // One download per file at a time, however many <img> ask for it. Later
  // views stream from disk; with that off, the latest are kept in memory.
  const loading = new Map<string, Promise<Uint8Array | null>>();
  const memory = new Map<string, Uint8Array>();
  let held = 0;
  const remember = (file: string, bytes: Uint8Array) => {
    memory.set(file, bytes);
    held += bytes.byteLength;
    for (const [oldest, old] of memory) {
      if (held <= MEMORY_BYTES) break;
      memory.delete(oldest);
      held -= old.byteLength;
    }
  };

  /** An image, or a video's thumbnail, from Jira (and into the cache). */
  const fromJira = (attachment: Attachment, variant: AttachmentVariant) => {
    const { id } = attachment;
    const file = cache.fileOf(id, variant);
    const pending = loading.get(file);
    if (pending) return pending;
    const kept = memory.get(file);
    if (kept) return Promise.resolve(kept);
    const video = isVideo(attachment);
    const fallback = !video && attachment.size <= THUMB_FALLBACK_BYTES;
    const read = `file:${id}:${variant}`;
    const work = (async () => {
      // None we draw holds a day, a failure for Sync every: thrown again.
      if (reads.held(read, DAY)) return null;
      const fetched = await download(id, variant, fallback).catch(
        (error: unknown) => {
          // A video Jira made no thumbnail for; a failure says nothing of it.
          if (video && isRefusal(error)) reads.mark(read);
          else {
            reads.fail(read, error);
            throw error;
          }
          return null;
        },
      );
      if (!fetched) return null;
      const bytes =
        fetched instanceof ArrayBuffer
          ? new Uint8Array(fetched)
          : new Uint8Array(
              fetched.buffer,
              fetched.byteOffset,
              fetched.byteLength,
            );
      // Never cache (or serve) what isn't one of the images we draw.
      if (bytes.length > MAX_VIEWED_BYTES || !sniff(bytes)) {
        reads.mark(read);
        return null;
      }
      if (prefs().cacheAttachments) {
        await writeFile(file, bytes, { mode: 0o600 });
        cache.pruneSoon();
      } else remember(file, bytes);
      return bytes;
    })();
    loading.set(file, work);
    const settled = () => void loading.delete(file);
    work.then(settled, settled);
    return work;
  };

  return {
    fromJira,
    /** Drops what's in memory (the cache was cleared). */
    forget() {
      memory.clear();
      held = 0;
    },

    /** An image's bytes, from the cache or Jira; null when it isn't one we draw. */
    async image(
      attachment: Attachment,
      variant: AttachmentVariant,
    ): Promise<{ type: ImageType; body: BodyInit } | null> {
      const { id } = attachment;
      // A file added in the app: from disk only (Jira doesn't have it yet).
      const pending = pendingPath(id);
      const found = await fromDisk(pending ?? cache.fileOf(id, variant));
      if (found || pending) return found;
      const bytes = await fromJira(attachment, variant);
      const type = bytes && sniff(bytes);
      return bytes && type
        ? { type, body: bytes as Uint8Array<ArrayBuffer> }
        : null;
    },
  };
}
