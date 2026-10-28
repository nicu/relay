import {
  createReadStream,
  mkdirSync,
  existsSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import {
  open,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
  type FileHandle,
} from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  app,
  clipboard,
  ClipboardItem,
  nativeImage,
  net,
  protocol,
  type CustomScheme,
  type NativeImage,
} from 'electron';
import {
  ATTACHMENT_SCHEME,
  MAX_VIDEO_BYTES,
  MAX_VIEWED_BYTES,
  isImage,
  isVideo,
  parseAttachmentUrl,
  viewerKind,
  isLocalAttachment,
  type AttachmentVariant,
  type ImageType,
  type VideoType,
} from '../../shared/attachments';
import { AVATAR_SCHEME } from '../../shared/avatars';
import type { Attachment } from '../../shared/data/models';
import { topics, type Topic } from '../../shared/data/topics';
import { keepWindow } from '../../shared/settings';
import type { AppContext } from '../core/context';
import type { IssueDetailsRepository } from '../db/issue-details';
import { takeBody } from '../jira/requests';
import type { PendingFileStore } from '../sync/pending-files';
import type { JiraService } from './jira-connection';

export interface AttachmentsFeature {
  /** What the cache holds on disk. */
  cacheStats(): { bytes: number; files: number };
  /** Deletes every cached file (Clear data). */
  clearAll(): void;
  /**
   * Fetch Everything: puts an image attachment's thumbnail and full file
   * (a video's thumbnail only) in the cache unless they're there already.
   * False when it isn't an image or video we show, or the cache is off.
   */
  cache(id: string): Promise<boolean>;
}

const DAY = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;
/** Thumbnails are asked for at this size; Jira keeps the aspect ratio. */
const THUMB = { width: 640, height: 480 };
/** An image with no thumbnail is shown whole when it's no bigger than this. */
const THUMB_FALLBACK_BYTES = 5 * MB;
/** "Clear older than 7 days" and "Clear over 5 MB" in Settings. */
const OLD_AFTER = 7 * DAY;
const LARGE_FROM = 5 * MB;
/** The cache is checked against the limits this long after a write. */
const PRUNE_DELAY = 30_000;
/** Enough of a file to tell PNG, JPEG, GIF, WebP, MP4 and WebM apart. */
const SNIFF_BYTES = 12;
/** While Jira ignores `Range`: how often a request checks the download's progress. */
const PART_POLL_MS = 200;
/** A download in progress: never counted, served or cleared. */
const PART = '.part';
/** A video too big for the cache plays from a temporary file, removed once unwatched this long. */
const TEMP_KEEP = 60 * 60 * 1000;

/**
 * Whether this session's Jira ignores `Range` on attachment content (answers
 * a partial range with 200 and the whole file). Once seen, videos wait for
 * their download again instead of asking Jira for ranges.
 */
let rangeIgnored = false;
/** The first answer to a ranged request is logged, so Jira's behaviour shows in the terminal. */
let rangeLogged = false;

/**
 * Must run before the app is ready, once for every scheme (`others`: the
 * renderer bundle's, windows/app-url.ts): attachments and
 * avatars (features/avatars.ts) serve images to `<img>` like any secure
 * origin's, and nothing else (no fetch, no service workers). Attachments
 * also stream videos to `<video>`, which needs `stream`.
 */
export function registerImageSchemes(others: CustomScheme[] = []) {
  protocol.registerSchemesAsPrivileged([
    ...others,
    {
      scheme: ATTACHMENT_SCHEME,
      privileges: { standard: true, secure: true, stream: true },
    },
    { scheme: AVATAR_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

const matches = (bytes: Uint8Array, offset: number, ...expected: number[]) =>
  expected.every((byte, i) => bytes[offset + i] === byte);

/** The image type the bytes really are, whatever Jira says; null if none we draw. */
export function sniff(bytes: Uint8Array): ImageType | null {
  const at = (offset: number, ...expected: number[]) =>
    matches(bytes, offset, ...expected);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50))
    return 'image/webp';
  return null;
}

/** ISO BMFF (MP4) and QuickTime files open with one of these boxes. */
const MP4_BOXES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free']);

/**
 * The video type the bytes really are: MP4 for MP4 and QuickTime (served as
 * MP4, which Chromium's demuxer reads either way), WebM for WebM and
 * Matroska (EBML); null for anything else.
 */
export function sniffVideo(bytes: Uint8Array): VideoType | null {
  if (MP4_BOXES.has(String.fromCharCode(...bytes.subarray(4, 8)))) {
    return 'video/mp4';
  }
  if (matches(bytes, 0, 0x1a, 0x45, 0xdf, 0xa3)) return 'video/webm';
  return null;
}

/**
 * The part of a file of `size` bytes a `Range` header asks for: one range,
 * `bytes=a-b`, `bytes=a-` or `bytes=-n`. Null without a header (the whole
 * file); 'invalid' for anything else or a range past the end.
 */
export function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | null | 'invalid' {
  if (header === null) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return 'invalid';
  const [, from, to] = match;
  let start: number;
  let end = size - 1;
  if (!from) {
    // The last n bytes.
    const last = Number(to);
    if (last === 0) return 'invalid';
    start = Math.max(0, size - last);
  } else {
    start = Number(from);
    if (to) {
      if (Number(to) < start) return 'invalid';
      end = Math.min(Number(to), end);
    }
  }
  return start < size ? { start, end } : 'invalid';
}

/** A `Content-Range: bytes a-b/size` answer; null for anything else. */
export function parseContentRange(
  header: string | null,
): { start: number; end: number; size: number } | null {
  const match = header && /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header.trim());
  if (!match) return null;
  const [start, end, size] = match.slice(1).map(Number);
  return start <= end && end < size ? { start, end, size } : null;
}

/** What a video is served as before its bytes are seen: QuickTime as MP4. */
const typeOfLabel = (attachment: Attachment): VideoType =>
  attachment.mimeType.toLowerCase() === 'video/webm'
    ? 'video/webm'
    : 'video/mp4';

/** Headers for every video answer. `no-store`: Chromium's HTTP cache keeps no copy. */
const videoHeaders = (type: VideoType) => ({
  'Content-Type': type,
  'Accept-Ranges': 'bytes',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

/**
 * Re-streams `reader` (after the chunks already read from it, `head`),
 * exactly `length` bytes: fewer or more is an error. Pulled, so it reads
 * from Jira only as fast as the player takes it; cancelling it (the player
 * dropped the request) cancels the download.
 */
const relay = (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  head: Uint8Array[],
  length: number,
) => {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let chunk = head.shift();
      if (!chunk) {
        const { done, value } = await reader.read();
        if (done) {
          if (sent < length) controller.error(new Error('range cut short'));
          else controller.close();
          return;
        }
        chunk = value;
      }
      sent += chunk.byteLength;
      if (sent > length) {
        controller.error(new Error('more than the range asked for'));
        await reader.cancel().catch(() => undefined);
        return;
      }
      controller.enqueue(chunk);
    },
    cancel: (reason) => reader.cancel(reason),
  });
};

const refuse = (status: number) => new Response(null, { status });

/** Deletes a file; false when it can't go now (on Windows, while it plays). */
const removeFile = (file: string) => {
  try {
    rmSync(file, { force: true });
    return true;
  } catch {
    return false;
  }
};

/**
 * Attachments (docs/data-layer.md): serves image and video attachments to
 * the renderer on `jira-attachment://file/<id>/<thumb|full>`, from a disk
 * cache in the account folder's `attachments` or else from Jira. Only PNG,
 * JPEG, GIF, WebP, MP4 and WebM are ever served, checked by their bytes.
 * Other files never leave Jira except through the browser
 * (`attachments.openInJira`). The cache follows the Data settings (keep for,
 * size limit) and is emptied on disconnect.
 */
export function registerAttachments(
  context: AppContext,
  {
    jira,
    issueDetails,
    changed,
    pendingFiles,
  }: {
    jira: JiraService;
    issueDetails: IssueDetailsRepository;
    /** Files added in the app, served from disk until uploaded. */
    pendingFiles: Pick<PendingFileStore, 'pathOf' | 'held'>;
    /** Announces changed topics (sync.changed): the Settings cache size. */
    changed: (topics: Topic[]) => void;
  },
): AttachmentsFeature {
  const { commands, stores, settings } = context;
  const dir = path.join(context.accounts.dataDir, 'attachments');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Videos too big for the cache, while they're watched. Never kept across
  // launches.
  const tempDir = path.join(dir, 'playing');
  const dropTemp = () => {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // In use (Windows): the next launch tries again.
    }
  };
  dropTemp();
  mkdirSync(tempDir, { recursive: true, mode: 0o700 });
  app.on('will-quit', dropTemp);
  const prefs = () => stores.get('app.preferences');

  // ---- Disk cache ---------------------------------------------------------

  // `<id>-<variant>`: built from a numeric id only, so never a path.
  const fileOf = (id: string, variant: AttachmentVariant) =>
    path.join(dir, `${id}-${variant}`);

  /**
   * Cached files (or, in `folder`, temporary ones); their modified time is
   * when they were last viewed. Downloads in progress aren't listed.
   */
  const scan = (folder = dir) => {
    const files: { file: string; size: number; viewedAt: number }[] = [];
    let names: string[] = [];
    try {
      names = readdirSync(folder);
    } catch {
      return files;
    }
    for (const name of names) {
      if (name.endsWith(PART)) continue;
      try {
        const stat = statSync(path.join(folder, name));
        if (stat.isFile()) {
          files.push({
            file: path.join(folder, name),
            size: stat.size,
            viewedAt: stat.mtimeMs,
          });
        }
      } catch {
        // Deleted meanwhile.
      }
    }
    return files;
  };

  const settingsChanged = () => changed([topics.settings()]);

  const remove = (
    keep: (entry: { size: number; viewedAt: number }) => boolean,
  ) => {
    let removed = 0;
    for (const entry of scan()) {
      if (keep(entry)) continue;
      if (removeFile(entry.file)) removed++;
    }
    if (removed > 0) settingsChanged();
  };

  /** Temporary videos not watched since `before`. */
  const removeTemp = (before: number) => {
    for (const entry of scan(tempDir)) {
      if (entry.viewedAt < before) removeFile(entry.file);
    }
  };

  const clearAll = () => {
    remove(() => false);
    removeTemp(Infinity);
  };

  /** Applies the settings: nothing unviewed past "Keep history for", nothing over the limit. */
  const prune = () => {
    removeTemp(Date.now() - TEMP_KEEP);
    const { cacheAttachments, attachmentsMaxMB } = prefs();
    if (!cacheAttachments) return remove(() => false);
    const now = Date.now();
    const oldest = now - keepWindow(prefs());
    // Newest views first: what fits under the limit stays.
    const files = scan().sort((a, b) => b.viewedAt - a.viewedAt);
    let total = 0;
    const keep = new Set<string>();
    for (const entry of files) {
      if (entry.viewedAt < oldest) continue;
      total += entry.size;
      if (total <= attachmentsMaxMB * MB) keep.add(entry.file);
    }
    let removed = 0;
    for (const entry of files) {
      if (keep.has(entry.file)) continue;
      if (removeFile(entry.file)) removed++;
    }
    if (removed > 0) settingsChanged();
  };

  /** For timers: a failure is logged, never thrown. */
  const pruneSafely = () => {
    try {
      prune();
    } catch (error) {
      console.warn('Attachment cache could not be pruned:', error);
    }
  };

  let pruneTimer: ReturnType<typeof setTimeout> | undefined;
  const pruneSoon = () => {
    pruneTimer ??= setTimeout(() => {
      pruneTimer = undefined;
      pruneSafely();
      settingsChanged();
    }, PRUNE_DELAY);
  };

  // ---- Images -------------------------------------------------------------

  /**
   * A file's bytes, in memory. A thumbnail Jira can't make falls back to the
   * full file only when `fallback` allows (a small image, never a video).
   */
  const download = async (
    id: string,
    variant: AttachmentVariant,
    fallback: boolean,
  ) => {
    const client = jira.client();
    if (!client || !net.isOnline()) return null;
    const full = () =>
      client.issueAttachments.getAttachmentContent({ id, redirect: false });
    if (variant === 'full') return full();
    try {
      return await client.issueAttachments.getAttachmentThumbnail({
        id,
        redirect: false,
        fallbackToDefault: false,
        ...THUMB,
      });
    } catch (error) {
      // Some images (animated GIFs, odd sizes) have no thumbnail.
      if (!fallback) throw error;
      return full();
    }
  };

  /**
   * A cached file, streamed from disk rather than read into memory: only its
   * first bytes are read here, to know its type. Viewing it marks it used.
   */
  const fromDisk = async (file: string) => {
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
  };

  // One download per file at a time, however many <img> ask for it. The
  // bytes are dropped once it settles; later views stream from disk.
  const loading = new Map<string, Promise<Uint8Array | null>>();
  // Videos Jira made no thumbnail for, this session: not asked again.
  const noThumbnail = new Set<string>();

  /** An image, or a video's thumbnail, from Jira (and into the cache). */
  const fromJira = (attachment: Attachment, variant: AttachmentVariant) => {
    const { id } = attachment;
    const file = fileOf(id, variant);
    const pending = loading.get(file);
    if (pending) return pending;
    const video = isVideo(attachment);
    if (video && noThumbnail.has(id)) return Promise.resolve(null);
    const fallback = !video && attachment.size <= THUMB_FALLBACK_BYTES;
    const work = (async () => {
      const fetched = await download(id, variant, fallback).catch(
        (error: unknown) => {
          if (!video) throw error;
          noThumbnail.add(id);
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
      if (bytes.length > MAX_VIEWED_BYTES || !sniff(bytes)) return null;
      if (prefs().cacheAttachments) {
        await writeFile(file, bytes, { mode: 0o600 });
        pruneSoon();
      }
      return bytes;
    })().finally(() => loading.delete(file));
    loading.set(file, work);
    return work;
  };

  // ---- Videos -------------------------------------------------------------

  /** Writes a download to `file`, never past the largest video we play. */
  const save = async (body: ReadableStream<Uint8Array>, file: string) => {
    let handle: FileHandle;
    try {
      handle = await open(file, 'w', 0o600);
    } catch (error) {
      await body.cancel().catch(() => undefined);
      throw error;
    }
    const reader = body.getReader();
    let written = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        written += value.byteLength;
        if (written > MAX_VIDEO_BYTES) {
          throw new Error('larger than any video the app plays');
        }
        await handle.write(value);
      }
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      await handle.close();
    }
  };

  /**
   * Downloads a whole file to `file`, streamed to disk rather than held in
   * memory (`takeBody`, jira/requests.ts). False offline or signed out.
   */
  const downloadTo = async (id: string, file: string) => {
    const client = jira.client();
    if (!client || !net.isOnline()) return false;
    const taken: { body?: ReadableStream<Uint8Array> } = {};
    await takeBody(
      `/attachment/content/${id}`,
      (response) => {
        taken.body = response.body;
      },
      () =>
        client.issueAttachments.getAttachmentContent({ id, redirect: false }),
    );
    if (!taken.body) return false;
    await save(taken.body, file);
    return true;
  };

  /**
   * Bytes `start`-`end` of a file from Jira: the response, its body unread.
   * jira.js's getAttachmentContent takes no headers, so this is the same
   * request through the client's `sendRequest` with a `Range` header; auth,
   * token refresh and retries stay jira.js's (`takeBody` only takes the
   * body). Null offline or signed out.
   */
  const fetchRange = async (
    id: string,
    start: number,
    end: number,
    signal: AbortSignal,
  ) => {
    const client = jira.client();
    if (!client || !net.isOnline()) return null;
    const taken: {
      response?: Response & { body: ReadableStream<Uint8Array> };
    } = {};
    await takeBody(
      `/attachment/content/${id}`,
      (response) => {
        taken.response = response;
      },
      () =>
        client.sendRequest<unknown>({
          url: `/rest/api/3/attachment/content/${encodeURIComponent(id)}`,
          searchParams: { redirect: false },
          headers: { Range: `bytes=${start}-${end}` },
          signal,
        }),
    );
    return taken.response ?? null;
  };

  /** The video type of an open file, by its first bytes. */
  const videoTypeOf = async (handle: FileHandle) => {
    const head = new Uint8Array(SNIFF_BYTES);
    await handle.read(head, 0, SNIFF_BYTES, 0);
    return sniffVideo(head);
  };

  // One download per video at a time, however many requests ask for it.
  const videos = new Map<string, Promise<string | null>>();
  // Those downloads' `.part` files, by id: what's written is served from it.
  const parts = new Map<string, string>();
  // Videos whose bytes turned out not to be one we play, this session.
  const notVideos = new Set<string>();
  // What a video's first bytes said it is, this session.
  const videoTypes = new Map<string, VideoType>();

  /** The whole video, when it's on disk: cached or temporary. */
  const videoOnDisk = (id: string) => {
    const cached = fileOf(id, 'full');
    if (existsSync(cached)) return cached;
    const temp = path.join(tempDir, id);
    return existsSync(temp) ? temp : null;
  };

  /**
   * The whole video on disk, downloaded first when it isn't: the cache's
   * `<id>-full` when caching is on and it takes at most half the cache, else
   * a temporary file. Null when it can't be had (offline, not a video).
   * Downloads go to a `.part` file, renamed once whole and checked.
   */
  const videoFile = (attachment: Attachment): Promise<string | null> => {
    const { id, size } = attachment;
    const onDisk = videoOnDisk(id);
    if (onDisk) return Promise.resolve(onDisk);
    const pending = videos.get(id);
    if (pending) return pending;
    const { cacheAttachments, attachmentsMaxMB } = prefs();
    const file =
      cacheAttachments && size <= (attachmentsMaxMB * MB) / 2
        ? fileOf(id, 'full')
        : path.join(tempDir, id);
    const part = file + PART;
    parts.set(id, part);
    const work = (async () => {
      try {
        if (!(await downloadTo(id, part))) return null;
        const handle = await open(part, 'r');
        const type = await videoTypeOf(handle).finally(() => handle.close());
        // Never keep (or serve) what isn't a video we play.
        if (!type) {
          notVideos.add(id);
          await rm(part, { force: true });
          return null;
        }
        videoTypes.set(id, type);
        await rename(part, file);
      } catch (error) {
        await rm(part, { force: true }).catch(() => undefined);
        throw error;
      }
      pruneSoon();
      return file;
    })().finally(() => {
      videos.delete(id);
      parts.delete(id);
    });
    videos.set(id, work);
    return work;
  };

  /**
   * A video on disk, whole or the one byte range asked for, streamed rather
   * than read into memory, so `<video>` can seek. Null when the file is gone.
   */
  const serveVideo = async (file: string, range: string | null) => {
    let handle: FileHandle;
    try {
      handle = await open(file, 'r');
    } catch {
      return null;
    }
    let streaming = false;
    try {
      const type = await videoTypeOf(handle);
      if (!type) return refuse(404);
      const { size } = await handle.stat();
      const headers = videoHeaders(type);
      const asked = parseRange(range, size);
      if (asked === 'invalid') {
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'Content-Range': `bytes */${size}` },
        });
      }
      const { start, end } = asked ?? { start: 0, end: size - 1 };
      const now = new Date();
      void utimes(file, now, now).catch(() => undefined);
      // The stream closes the file when it ends or the request is dropped.
      const body = Readable.toWeb(
        handle.createReadStream({ start, end }),
      ) as ReadableStream;
      streaming = true;
      return new Response(body, {
        status: asked ? 206 : 200,
        headers: {
          ...headers,
          'Content-Length': String(end - start + 1),
          ...(asked && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
        },
      });
    } finally {
      if (!streaming) await handle.close();
    }
  };

  /**
   * The asked range's bytes the download in progress has already written,
   * from its `.part`: a 206 that may end before what was asked (the player
   * asks again for the rest), so watching never fetches a byte twice. Null
   * when the range starts past what's written, or there's no download.
   */
  const servePart = async (
    attachment: Attachment,
    range: string | null,
  ): Promise<Response | null> => {
    const { id, size } = attachment;
    const part = parts.get(id);
    const asked = parseRange(range, size);
    // Only ranges: a whole-file request waits for the whole file.
    if (!part || !asked || asked === 'invalid') return null;
    let handle: FileHandle;
    try {
      handle = await open(part, 'r');
    } catch {
      return null;
    }
    let streaming = false;
    try {
      const written = (await handle.stat()).size;
      if (written < SNIFF_BYTES || asked.start >= written) return null;
      // Checked again, whole, when the download ends.
      const type = videoTypes.get(id) ?? (await videoTypeOf(handle));
      if (!type) return null;
      const end = Math.min(asked.end, written - 1);
      const body = Readable.toWeb(
        handle.createReadStream({ start: asked.start, end }),
      ) as ReadableStream;
      streaming = true;
      return new Response(body, {
        status: 206,
        headers: {
          ...videoHeaders(type),
          'Content-Length': String(end - asked.start + 1),
          'Content-Range': `bytes ${asked.start}-${end}/${size}`,
        },
      });
    } finally {
      if (!streaming) await handle.close();
    }
  };

  /**
   * Waits until the download has written past byte `start` (or ended), for a
   * range Jira won't send on its own (`rangeIgnored`).
   */
  const reached = async (id: string, start: number, signal: AbortSignal) => {
    while (!signal.aborted && videos.has(id)) {
      const part = parts.get(id);
      const written = part
        ? await stat(part).then(
            (info) => info.size,
            () => 0,
          )
        : 0;
      if (written > start) return;
      await new Promise((done) => setTimeout(done, PART_POLL_MS));
    }
  };

  /**
   * The byte range the player asks for, straight from Jira while the whole
   * file isn't on disk yet: streamed through, never held in memory. Jira's
   * answer must be the range asked for (206 with a matching Content-Range,
   * or 200 when the whole file was asked for) of a file the size Jira listed;
   * anything else is null, and the caller waits for the download instead.
   * A 200 to a partial range means Jira ignores `Range`: remembered for the
   * session (`rangeIgnored`).
   */
  const proxyVideo = async (
    attachment: Attachment,
    range: string | null,
    signal: AbortSignal,
  ): Promise<Response | null> => {
    const { id, size } = attachment;
    const asked = parseRange(range, size);
    if (asked === 'invalid') return null;
    const { start, end } = asked ?? { start: 0, end: size - 1 };
    let response: Awaited<ReturnType<typeof fetchRange>>;
    try {
      response = await fetchRange(id, start, end, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      // Jira refused the range (416, an error page): the download may not.
      console.warn(
        `Video ${id}: range from Jira failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
    if (!response) return null;
    const contentRange = response.headers.get('Content-Range');
    const contentLength = response.headers.get('Content-Length');
    if (!rangeLogged) {
      rangeLogged = true;
      console.debug(
        `[jira] attachment range: asked bytes=${start}-${end} of ${size}, got ${response.status}, content-range ${contentRange ?? 'none'}, content-length ${contentLength ?? 'none'}`,
      );
    }
    const whole = start === 0 && end === size - 1;
    const got =
      response.status === 206
        ? parseContentRange(contentRange)
        : response.status === 200 && whole
          ? { start, end, size }
          : null;
    const length = end - start + 1;
    const fits =
      got !== null &&
      got.start === start &&
      got.end === end &&
      got.size === size &&
      (contentLength === null || Number(contentLength) === length);
    if (!fits) {
      if (response.status === 200 && !whole) rangeIgnored = true;
      await response.body.cancel().catch(() => undefined);
      return null;
    }
    const reader = response.body.getReader();
    const head: Uint8Array[] = [];
    let type = videoTypes.get(id) ?? typeOfLabel(attachment);
    if (start === 0) {
      // The file's first bytes: checked like a download's.
      let read = 0;
      while (read < Math.min(SNIFF_BYTES, length)) {
        const { done, value } = await reader.read();
        if (done) break;
        head.push(value);
        read += value.byteLength;
      }
      const bytes = new Uint8Array(read);
      let offset = 0;
      for (const chunk of head) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const sniffed = sniffVideo(bytes);
      if (!sniffed) {
        notVideos.add(id);
        await reader.cancel().catch(() => undefined);
        return refuse(404);
      }
      type = sniffed;
      videoTypes.set(id, type);
    }
    return new Response(relay(reader, head, length), {
      status: asked ? 206 : 200,
      headers: {
        ...videoHeaders(type),
        'Content-Length': String(length),
        ...(asked && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
      },
    });
  };

  // ---- Serving ------------------------------------------------------------

  /**
   * Only files Jira listed on an issue the app has stored (or one held for
   * text being written).
   */
  const known = (id: string): Attachment | null => {
    const held = pendingFiles.held(id);
    return (
      issueDetails.attachment(id) ??
      (held
        ? {
            id,
            filename: held.name,
            mimeType: held.type,
            size: held.size,
            createdAt: 0,
          }
        : null)
    );
  };

  /** An image's bytes, from the cache or Jira; null when it isn't one we draw. */
  const image = async (
    attachment: Attachment,
    variant: AttachmentVariant,
  ): Promise<{ type: ImageType; body: BodyInit } | null> => {
    const { id } = attachment;
    // A file added in the app: from disk only (Jira doesn't have it yet).
    const pending = pendingFiles.pathOf(id);
    const found = await fromDisk(pending ?? fileOf(id, variant));
    if (found || pending) return found;
    const bytes = await fromJira(attachment, variant);
    const type = bytes && sniff(bytes);
    return bytes && type
      ? { type, body: bytes as Uint8Array<ArrayBuffer> }
      : null;
  };

  protocol.handle(ATTACHMENT_SCHEME, async (request) => {
    if (request.method !== 'GET') return refuse(405);
    const asked = parseAttachmentUrl(request.url);
    if (!asked) return refuse(404);
    const { id, variant } = asked;
    // Only images and videos.
    const attachment = known(id);
    if (!attachment || (!isImage(attachment) && !isVideo(attachment))) {
      return refuse(404);
    }
    if (variant === 'full' && !viewerKind(attachment)) return refuse(413);
    if (variant === 'full' && isVideo(attachment)) {
      if (notVideos.has(id)) return refuse(404);
      const range = request.headers.get('Range');
      try {
        // Not whole on disk yet: the one download of the whole file runs;
        // what it has written is served from its `.part`, and only a range
        // past that comes from Jira (or, when Jira ignores ranges, waits for
        // the download to reach it).
        if (!videoOnDisk(id)) {
          videoFile(attachment).catch((error: unknown) => {
            console.warn(
              `Video ${id} could not be downloaded: ${error instanceof Error ? error.message : String(error)}`,
            );
          });
          const written = await servePart(attachment, range);
          if (written) return written;
          if (!rangeIgnored) {
            const proxied = await proxyVideo(attachment, range, request.signal);
            if (proxied) return proxied;
          }
          const asked = parseRange(range, attachment.size);
          if (asked && asked !== 'invalid') {
            await reached(id, asked.start, request.signal);
            const later = await servePart(attachment, range);
            if (later) return later;
          }
        }
        // Twice: a cached file can be pruned between finding and opening it.
        for (let attempt = 0; attempt < 2; attempt++) {
          const file = await videoFile(attachment);
          if (!file) return refuse(404);
          const served = await serveVideo(file, range);
          if (served) return served;
        }
        return refuse(404);
      } catch (error) {
        // The player dropped the request (a seek): nothing went wrong.
        if (request.signal.aborted) return refuse(502);
        console.warn(
          `Video ${id} could not be loaded: ${error instanceof Error ? error.message : String(error)}`,
        );
        return refuse(502);
      }
    }
    let found: { type: ImageType; body: BodyInit } | null;
    try {
      found = await image(attachment, variant);
    } catch (error) {
      console.warn(
        `Attachment ${id} (${variant}) could not be loaded: ${error instanceof Error ? error.message : String(error)}`,
      );
      return refuse(502);
    }
    if (!found) return refuse(404);
    // `no-store`: Chromium keeps no copy in its own HTTP cache, which the
    // cleanup settings wouldn't reach.
    return new Response(found.body, {
      headers: {
        'Content-Type': found.type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });

  // ---- Settings and commands ----------------------------------------------

  // The limits apply soon after launch and whenever they change.
  let limits = '';
  const applyLimits = () => {
    const { cacheAttachments, keepDays, attachmentsMaxMB } = prefs();
    const next = `${cacheAttachments}:${keepDays}:${attachmentsMaxMB}`;
    if (next === limits) return;
    limits = next;
    pruneSafely();
  };
  stores.subscribe((id) => {
    if (id === 'app.preferences') applyLimits();
  });
  setTimeout(applyLimits, PRUNE_DELAY);

  commands.handle('attachments.openInJira', async ({ id }) => {
    const site = settings.get('jira.site');
    const attachment = issueDetails.attachment(id);
    if (!site || !attachment) return;
    // Not uploaded yet: Jira has no page for it.
    if (isLocalAttachment(id)) {
      stores.set('app.toast', {
        id: Date.now(),
        message: `${attachment.filename} isn’t in Jira yet: it opens there once it’s uploaded.`,
      });
      return;
    }
    await commands.run('app.openExternal', {
      url: `${site.url}/secure/attachment/${encodeURIComponent(attachment.id)}/${encodeURIComponent(attachment.filename)}`,
    });
  });

  // The whole image as the clipboard's picture, as PNG (what every app
  // pastes). Electron decodes PNG and JPEG only, so the menus offer it for
  // those (`copyableImage`).
  commands.handle('attachments.copyImage', async ({ id }) => {
    const attachment = known(id);
    if (!attachment || !isImage(attachment)) return;
    let picture: NativeImage | null = null;
    try {
      const found = await image(attachment, 'full');
      if (found) {
        const bytes = await new Response(found.body).arrayBuffer();
        picture = nativeImage.createFromBuffer(Buffer.from(bytes));
      }
    } catch (error) {
      console.warn(
        `Attachment ${id} could not be copied: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!picture || picture.isEmpty()) {
      stores.set('app.toast', {
        id: Date.now(),
        message: `${attachment.filename} couldn’t be copied: only PNG and JPEG images can be, once they’ve loaded.`,
      });
      return;
    }
    const png = new Blob([new Uint8Array(picture.toPNG())], {
      type: 'image/png',
    });
    await clipboard.write([new ClipboardItem({ 'image/png': png })]);
  });

  commands.handle('attachments.clearOld', () => {
    const before = Date.now() - OLD_AFTER;
    remove((entry) => entry.viewedAt >= before);
  });
  commands.handle('attachments.clearLarge', () =>
    remove((entry) => entry.size <= LARGE_FROM),
  );
  commands.handle('attachments.clearAll', () => clearAll());

  return {
    cacheStats() {
      const files = scan();
      return {
        bytes: files.reduce((sum, entry) => sum + entry.size, 0),
        files: files.length,
      };
    },
    clearAll,
    async cache(id) {
      const attachment = issueDetails.attachment(id);
      if (!attachment || !prefs().cacheAttachments) return false;
      if (!isImage(attachment) && !isVideo(attachment)) return false;
      // Videos download only when played.
      const variants: AttachmentVariant[] =
        viewerKind(attachment) === 'image' ? ['thumb', 'full'] : ['thumb'];
      for (const variant of variants) {
        if (existsSync(fileOf(id, variant))) continue;
        await fromJira(attachment, variant);
      }
      return true;
    },
  };
}
