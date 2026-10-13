import {
  createReadStream,
  mkdirSync,
  existsSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { open, utimes, writeFile, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { net, protocol } from 'electron';
import {
  ATTACHMENT_SCHEME,
  MAX_VIEWED_BYTES,
  isImage,
  parseAttachmentUrl,
  type AttachmentVariant,
  type ImageType,
} from '../../shared/attachments';
import { AVATAR_SCHEME } from '../../shared/avatars';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { JiraService } from './jira-connection';

export interface AttachmentsFeature {
  /** What the cache holds on disk. */
  cacheStats(): { bytes: number; files: number };
  /** Deletes every cached file (Clear data). */
  clearAll(): void;
  /**
   * Fetch Everything: puts an image attachment's thumbnail and full file in
   * the cache unless they're there already. False when it isn't an image we
   * show, or the cache is off.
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
/** Enough of a file to tell PNG, JPEG, GIF and WebP apart. */
const SNIFF_BYTES = 12;

/**
 * Must run before the app is ready, once for every scheme: attachments and
 * avatars (features/avatars.ts) serve images to `<img>` like any secure
 * origin's, and nothing else (no fetch, no service workers).
 */
export function registerImageSchemes() {
  protocol.registerSchemesAsPrivileged([
    { scheme: ATTACHMENT_SCHEME, privileges: { standard: true, secure: true } },
    { scheme: AVATAR_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

/** The image type the bytes really are, whatever Jira says; null if none we draw. */
export function sniff(bytes: Uint8Array): ImageType | null {
  const at = (offset: number, ...expected: number[]) =>
    expected.every((byte, i) => bytes[offset + i] === byte);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50))
    return 'image/webp';
  return null;
}

const refuse = (status: number) => new Response(null, { status });

/**
 * Attachments (docs/data-layer.md): serves image attachments to the
 * renderer on `jira-attachment://file/<id>/<thumb|full>`, from a disk cache in
 * the account folder's `attachments` or else from Jira. Only PNG, JPEG, GIF and WebP are
 * ever served, checked by their bytes. Other files never leave Jira except
 * through the browser (`attachments.openInJira`). The cache follows the
 * Data settings (keep for, size limit) and is emptied on disconnect.
 */
export function registerAttachments(
  context: AppContext,
  {
    jira,
    issueDetails,
    changed,
  }: {
    jira: JiraService;
    issueDetails: IssueDetailsRepository;
    /** Announces changed topics (sync.changed): the Settings cache size. */
    changed: (topics: Topic[]) => void;
  },
): AttachmentsFeature {
  const { commands, stores, settings } = context;
  const dir = path.join(context.accounts.dataDir, 'attachments');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const prefs = () => stores.get('app.preferences');

  // ---- Disk cache ---------------------------------------------------------

  // `<id>-<variant>`: built from a numeric id only, so never a path.
  const fileOf = (id: string, variant: AttachmentVariant) =>
    path.join(dir, `${id}-${variant}`);

  /** Cached files; their modified time is when they were last viewed. */
  const scan = () => {
    const files: { file: string; size: number; viewedAt: number }[] = [];
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      return files;
    }
    for (const name of names) {
      try {
        const stat = statSync(path.join(dir, name));
        if (stat.isFile()) {
          files.push({
            file: path.join(dir, name),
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
      rmSync(entry.file, { force: true });
      removed++;
    }
    if (removed > 0) settingsChanged();
  };

  const clearAll = () => remove(() => false);

  /** Applies the Data settings: nothing older than "remove after", nothing over the limit. */
  const prune = () => {
    const { cacheAttachments, attachmentsKeepDays, attachmentsMaxMB } = prefs();
    if (!cacheAttachments) return clearAll();
    const now = Date.now();
    const oldest =
      attachmentsKeepDays > 0 ? now - attachmentsKeepDays * DAY : 0;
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
      rmSync(entry.file, { force: true });
      removed++;
    }
    if (removed > 0) settingsChanged();
  };

  let pruneTimer: ReturnType<typeof setTimeout> | undefined;
  const pruneSoon = () => {
    pruneTimer ??= setTimeout(() => {
      pruneTimer = undefined;
      prune();
      settingsChanged();
    }, PRUNE_DELAY);
  };

  // ---- Loading ------------------------------------------------------------

  const download = async (
    id: string,
    variant: AttachmentVariant,
    size: number,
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
      if (size > THUMB_FALLBACK_BYTES) throw error;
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

  const fromJira = (id: string, variant: AttachmentVariant, size: number) => {
    const file = fileOf(id, variant);
    const pending = loading.get(file);
    if (pending) return pending;
    const work = (async () => {
      const fetched = await download(id, variant, size);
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

  protocol.handle(ATTACHMENT_SCHEME, async (request) => {
    if (request.method !== 'GET') return refuse(405);
    const asked = parseAttachmentUrl(request.url);
    if (!asked) return refuse(404);
    const { id, variant } = asked;
    // Only files Jira listed on an issue the app has stored, and only images.
    const attachment = issueDetails.attachment(id);
    if (!attachment || !isImage(attachment)) return refuse(404);
    if (variant === 'full' && attachment.size > MAX_VIEWED_BYTES) {
      return refuse(413);
    }
    let found: { type: ImageType; body: BodyInit } | null;
    try {
      found = await fromDisk(fileOf(id, variant));
      if (!found) {
        const bytes = await fromJira(id, variant, attachment.size);
        const type = bytes && sniff(bytes);
        found =
          bytes && type
            ? { type, body: bytes as Uint8Array<ArrayBuffer> }
            : null;
      }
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
    const { cacheAttachments, attachmentsKeepDays, attachmentsMaxMB } = prefs();
    const next = `${cacheAttachments}:${attachmentsKeepDays}:${attachmentsMaxMB}`;
    if (next === limits) return;
    limits = next;
    prune();
  };
  stores.subscribe((id) => {
    if (id === 'app.preferences') applyLimits();
  });
  setTimeout(applyLimits, PRUNE_DELAY);

  commands.handle('attachments.openInJira', async ({ id }) => {
    const site = settings.get('jira.site');
    const attachment = issueDetails.attachment(id);
    if (!site || !attachment) return;
    await commands.run('app.openExternal', {
      url: `${site.url}/secure/attachment/${encodeURIComponent(attachment.id)}/${encodeURIComponent(attachment.filename)}`,
    });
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
      if (!attachment || !isImage(attachment) || !prefs().cacheAttachments) {
        return false;
      }
      const variants: AttachmentVariant[] =
        attachment.size > MAX_VIEWED_BYTES ? ['thumb'] : ['thumb', 'full'];
      for (const variant of variants) {
        if (existsSync(fileOf(id, variant))) continue;
        await fromJira(id, variant, attachment.size);
      }
      return true;
    },
  };
}
