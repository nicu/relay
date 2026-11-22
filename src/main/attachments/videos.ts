import { existsSync } from 'node:fs';
import {
  open,
  rename,
  rm,
  stat,
  utimes,
  type FileHandle,
} from 'node:fs/promises';
import { Readable } from 'node:stream';
import { MAX_VIDEO_BYTES, type VideoType } from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import { takeBody } from '../jira/requests';
import { DAY } from '../sync/read-cache';
import {
  SNIFF_BYTES,
  judgeRangeAnswer,
  parseRange,
  sniffVideo,
  typeOfLabel,
  videoHeaders,
  videoRangeHeaders,
} from './bytes';
import { MB, PART } from './cache';
import type { AttachmentCache } from './cache';
import type { FileSources } from './images';

/** While Jira ignores `Range`: how often a request checks the download's progress. */
const PART_POLL_MS = 200;

export const refuse = (status: number) => new Response(null, { status });

/**
 * Re-streams `reader` (after the chunks already read from it, `head`),
 * exactly `length` bytes: fewer or more is an error. Pulled, so it reads
 * from Jira only as fast as the player takes it; cancelling it (the player
 * dropped the request) cancels the download.
 */
export const relay = (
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

/** Writes a download to `file`, never past the largest video we play. */
export async function save(body: ReadableStream<Uint8Array>, file: string) {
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
}

/** The video type of an open file, by its first bytes. */
const videoTypeOf = async (handle: FileHandle) => {
  const head = new Uint8Array(SNIFF_BYTES);
  await handle.read(head, 0, SNIFF_BYTES, 0);
  return sniffVideo(head);
};

/**
 * A video on disk, whole or the one byte range asked for, streamed rather
 * than read into memory, so `<video>` can seek. Null when the file is gone.
 */
async function serveVideo(file: string, range: string | null) {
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
    const asked = parseRange(range, size);
    if (asked === 'invalid') {
      return new Response(null, {
        status: 416,
        headers: { ...videoHeaders(type), 'Content-Range': `bytes */${size}` },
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
      headers: videoRangeHeaders(type, { start, end, size }, Boolean(asked)),
    });
  } finally {
    if (!streaming) await handle.close();
  }
}

/** What's asked of Jira for a video's bytes. */
function createVideoRequests({
  client,
  online,
}: Pick<FileSources, 'client' | 'online'>) {
  /**
   * Downloads a whole file to `file`, streamed to disk rather than held in
   * memory (`takeBody`, jira/requests.ts). False offline or signed out.
   */
  const downloadTo = async (id: string, file: string) => {
    const jira = client();
    if (!jira || !online()) return false;
    const taken: { body?: ReadableStream<Uint8Array> } = {};
    await takeBody(
      `/attachment/content/${id}`,
      (response) => {
        taken.body = response.body;
      },
      () => jira.issueAttachments.getAttachmentContent({ id, redirect: false }),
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
    const jira = client();
    if (!jira || !online()) return null;
    const taken: {
      response?: Response & { body: ReadableStream<Uint8Array> };
    } = {};
    await takeBody(
      `/attachment/content/${id}`,
      (response) => {
        taken.response = response;
      },
      () =>
        jira.sendRequest<unknown>({
          url: `/rest/api/3/attachment/content/${encodeURIComponent(id)}`,
          searchParams: { redirect: false },
          headers: { Range: `bytes=${start}-${end}` },
          signal,
        }),
    );
    return taken.response ?? null;
  };

  return { downloadTo, fetchRange };
}

type VideoRequests = ReturnType<typeof createVideoRequests>;

/**
 * The one download of each video to disk, and what it has written so far.
 * Nothing but a video we play, by its bytes, is ever kept.
 */
function createVideoDownloads(
  {
    prefs,
    cache,
    reads,
  }: Pick<FileSources, 'prefs' | 'reads'> & { cache: AttachmentCache },
  { downloadTo }: Pick<VideoRequests, 'downloadTo'>,
) {
  // One download per video at a time, however many requests ask for it.
  const videos = new Map<string, Promise<string | null>>();
  // Those downloads' `.part` files, by id: what's written is served from it.
  const parts = new Map<string, string>();
  const readId = (id: string) => `file:${id}:video`;
  /** Bytes that aren't a video we play: not asked again for a day. */
  const notVideo = (id: string) => reads.mark(readId(id));
  // What a video's first bytes said it is, this session.
  const videoTypes = new Map<string, VideoType>();

  /** The whole video, when it's on disk: cached or temporary. */
  const onDisk = (id: string) => {
    const cached = cache.fileOf(id, 'full');
    if (existsSync(cached)) return cached;
    const temp = cache.tempFile(id);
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
    const found = onDisk(id);
    if (found) return Promise.resolve(found);
    const pending = videos.get(id);
    if (pending) return pending;
    const { cacheAttachments, attachmentsMaxMB } = prefs();
    const file =
      cacheAttachments && size <= (attachmentsMaxMB * MB) / 2
        ? cache.fileOf(id, 'full')
        : cache.tempFile(id);
    const part = file + PART;
    parts.set(id, part);
    const work = (async () => {
      try {
        if (reads.held(readId(id), DAY)) return null;
        if (!(await downloadTo(id, part))) return null;
        const handle = await open(part, 'r');
        const type = await videoTypeOf(handle).finally(() => handle.close());
        // Never keep (or serve) what isn't a video we play.
        if (!type) {
          notVideo(id);
          await rm(part, { force: true });
          return null;
        }
        videoTypes.set(id, type);
        await rename(part, file);
      } catch (error) {
        reads.fail(readId(id), error);
        await rm(part, { force: true }).catch(() => undefined);
        throw error;
      }
      cache.pruneSoon();
      return file;
    })().finally(() => {
      videos.delete(id);
      parts.delete(id);
    });
    videos.set(id, work);
    return work;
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
        headers: videoRangeHeaders(
          type,
          { start: asked.start, end, size },
          true,
        ),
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
   * True: its bytes weren't a video we play. Throws while a failed download
   * holds, so the player's every range isn't another try.
   */
  const refused = (id: string) =>
    !onDisk(id) && reads.held(readId(id), DAY) !== null;

  return {
    notVideo,
    refused,
    videoTypes,
    onDisk,
    videoFile,
    servePart,
    reached,
  };
}

type VideoDownloads = ReturnType<typeof createVideoDownloads>;

/** The file's first bytes, read off `reader` and checked like a download's. */
async function checkHead(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  length: number,
) {
  const head: Uint8Array[] = [];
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
  return { head, type: sniffVideo(bytes) };
}

/** Ranges straight from Jira, while the whole file isn't on disk yet. */
function createVideoProxy(
  {
    fetchRange,
    reads,
  }: Pick<VideoRequests, 'fetchRange'> & Pick<FileSources, 'reads'>,
  { notVideo, videoTypes }: Pick<VideoDownloads, 'notVideo' | 'videoTypes'>,
) {
  /**
   * Whether this Jira ignores `Range` on attachment content (answers a
   * partial range with 200 and the whole file): kept a day, restarts or
   * not. Meanwhile videos wait for their download instead of asking.
   */
  const IGNORED = 'ranges-ignored';
  const rangeFailed = (id: string) => `file:${id}:range`;
  /** Whether a range isn't to be asked for: ignored, or it just failed. */
  const skipsRanges = (id: string) =>
    reads.holds(IGNORED, DAY) || reads.holds(rangeFailed(id));
  /** The first answer to a ranged request is logged, so Jira's behaviour shows in the terminal. */
  let rangeLogged = false;

  /**
   * The byte range the player asks for, straight from Jira while the whole
   * file isn't on disk yet: streamed through, never held in memory. Jira's
   * answer must be the range asked for (`judgeRangeAnswer`); anything else
   * is null, and the caller waits for the download instead. A 200 to a
   * partial range means Jira ignores `Range`: remembered for the session.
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
      reads.fail(rangeFailed(id), error);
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
    const answer = judgeRangeAnswer(
      { status: response.status, contentRange, contentLength },
      { start, end, size },
    );
    if (answer !== 'fits') {
      if (answer === 'ignored') reads.mark(IGNORED);
      else reads.mark(rangeFailed(id));
      await response.body.cancel().catch(() => undefined);
      return null;
    }
    const length = end - start + 1;
    const reader = response.body.getReader();
    let head: Uint8Array[] = [];
    let type = videoTypes.get(id) ?? typeOfLabel(attachment);
    if (start === 0) {
      const checked = await checkHead(reader, length);
      head = checked.head;
      if (!checked.type) {
        notVideo(id);
        await reader.cancel().catch(() => undefined);
        return refuse(404);
      }
      type = checked.type;
      videoTypes.set(id, type);
    }
    return new Response(relay(reader, head, length), {
      status: asked ? 206 : 200,
      headers: videoRangeHeaders(type, { start, end, size }, Boolean(asked)),
    });
  };

  return { proxyVideo, skipsRanges };
}

/**
 * Videos: the one download of each to disk, with what it has written served
 * as it goes, and ranges past that from Jira. Nothing but a video we play,
 * by its bytes, is ever kept or served.
 */
export function createVideoSource(
  sources: FileSources & { cache: AttachmentCache },
) {
  const requests = createVideoRequests(sources);
  const downloads = createVideoDownloads(sources, requests);
  const { refused, onDisk, videoFile, servePart, reached } = downloads;
  const { proxyVideo, skipsRanges } = createVideoProxy(
    { ...requests, reads: sources.reads },
    downloads,
  );

  return {
    refused,

    /**
     * Answers a request for a video; throws when loading fails. Not whole on
     * disk yet: the one download of the whole file runs; what it has written
     * is served from its `.part`, and only a range past that comes from Jira
     * (or, when Jira ignores ranges, waits for the download to reach it).
     */
    async serve(
      attachment: Attachment,
      range: string | null,
      signal: AbortSignal,
    ): Promise<Response> {
      const { id } = attachment;
      if (!onDisk(id)) {
        videoFile(attachment).catch((error: unknown) => {
          console.warn(
            `Video ${id} could not be downloaded: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
        const written = await servePart(attachment, range);
        if (written) return written;
        if (!skipsRanges(id)) {
          const proxied = await proxyVideo(attachment, range, signal);
          if (proxied) return proxied;
        }
        const asked = parseRange(range, attachment.size);
        if (asked && asked !== 'invalid') {
          await reached(id, asked.start, signal);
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
    },
  };
}
