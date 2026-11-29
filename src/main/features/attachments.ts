import path from 'node:path';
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
import { createAttachmentCache, MB, PRUNE_DELAY } from '../attachments/cache';
import { createAttachmentServer } from '../attachments/serve';
import {
  ATTACHMENT_SCHEME,
  isImage,
  isLocalAttachment,
} from '../../shared/attachments';
import { AVATAR_SCHEME } from '../../shared/avatars';
import { CAPTURE_SCHEME } from '../../shared/captures';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { PendingFileStore } from '../sync/pending-files';
import type { ReadCache } from '../sync/read-cache';
import type { JiraService } from './jira-connection';
import { errorMessage } from '../../shared/errors';
import { recordTables } from '../db/tables';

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
/** "Clear older than 7 days" and "Clear over 5 MB" in Settings. */
const OLD_AFTER = 7 * DAY;
const LARGE_FROM = 5 * MB;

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
    // The browser bridge's screenshots (features/browser.ts).
    // Videos stream to `<video>` too.
    {
      scheme: CAPTURE_SCHEME,
      privileges: { standard: true, secure: true, stream: true },
    },
  ]);
}

/**
 * Attachments in the app: the `jira-attachment://file/<id>/<thumb|full>`
 * scheme (attachments/serve.ts, from the disk cache in the account folder's
 * `attachments` or else from Jira), the clipboard, and the Settings and
 * `attachments.*` commands. Other files never leave Jira except through the
 * browser (`attachments.openInJira`). The cache follows the Data settings
 * (keep for, size limit) and is emptied on disconnect.
 */
export function registerAttachments(
  context: AppContext,
  {
    jira,
    issueDetails,
    changed,
    reads,
    pendingFiles,
  }: {
    jira: JiraService;
    /** The cache rule's, for what Jira had no file for. */
    reads: ReadCache;
    issueDetails: IssueDetailsRepository;
    /** Files added in the app, served from disk until uploaded. */
    pendingFiles: Pick<PendingFileStore, 'pathOf' | 'held'>;
    /** Announces changed topics (sync.changed): the Settings cache size. */
    changed: (topics: Topic[]) => void;
  },
): AttachmentsFeature {
  const { commands, stores, settings } = context;
  const prefs = () => stores.get('app.preferences');
  const cache = createAttachmentCache({
    dir: path.join(context.accounts.dataDir, 'attachments'),
    prefs,
    changed: () => {
      changed([topics.settings()]);
      // The cache's size on disk (Settings › Data).
      recordTables(context.db).mark(['files']);
    },
  });
  context.scope.on(app, 'will-quit', cache.dropTemp);
  context.scope.add(cache.dropTemp);
  const server = createAttachmentServer({
    client: () => jira.client(),
    online: () => net.isOnline(),
    prefs,
    cache,
    reads,
    issueDetails,
    pendingFiles,
  });
  const clearAll = () => {
    cache.clearAll();
    server.forget();
    reads.forgetPrefix('file:');
  };
  protocol.handle(ATTACHMENT_SCHEME, server.handle);
  context.scope.add(() => protocol.unhandle(ATTACHMENT_SCHEME));

  // The limits apply soon after launch and whenever they change.
  let limits = '';
  const applyLimits = () => {
    const { cacheAttachments, keepDays, attachmentsMaxMB } = prefs();
    const next = `${cacheAttachments}:${keepDays}:${attachmentsMaxMB}`;
    if (next === limits) return;
    limits = next;
    cache.pruneSafely();
  };
  stores.subscribe((id) => {
    if (id === 'app.preferences') applyLimits();
  });
  context.scope.timeout(applyLimits, PRUNE_DELAY);

  commands.handle('attachments.openInJira', async ({ id }, origin) => {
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
    await commands.run(
      'app.openExternal',
      {
        url: `${site.url}/secure/attachment/${encodeURIComponent(attachment.id)}/${encodeURIComponent(attachment.filename)}`,
      },
      origin.window,
    );
  });

  // The whole image as the clipboard's picture, as PNG (what every app
  // pastes). Electron decodes PNG and JPEG only, so the menus offer it for
  // those (`copyableImage`).
  commands.handle('attachments.copyImage', async ({ id }) => {
    const attachment = server.known(id);
    if (!attachment || !isImage(attachment)) return;
    let picture: NativeImage | null = null;
    try {
      const found = await server.image(attachment, 'full');
      if (found) {
        const bytes = await new Response(found.body).arrayBuffer();
        picture = nativeImage.createFromBuffer(Buffer.from(bytes));
      }
    } catch (error) {
      console.warn(
        `Attachment ${id} could not be copied: ${errorMessage(error)}`,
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
    cache.remove((entry) => entry.viewedAt >= before);
  });
  commands.handle('attachments.clearLarge', () =>
    cache.remove((entry) => entry.size <= LARGE_FROM),
  );
  commands.handle('attachments.clearAll', () => clearAll());

  return {
    cacheStats: cache.stats,
    clearAll,
    cache: server.fill,
  };
}
