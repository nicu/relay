import { existsSync } from 'node:fs';
import {
  isImage,
  isVideo,
  parseAttachmentUrl,
  viewerKind,
  type AttachmentVariant,
} from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { PendingFileStore } from '../sync/pending-files';
import { imageHeaders } from './bytes';
import type { AttachmentCache } from './cache';
import { createImageSource, type FileSources } from './images';
import { createVideoSource, refuse } from './videos';

/**
 * What the attachment scheme answers (docs/data-layer.md). Only PNG, JPEG,
 * GIF, WebP, MP4 and WebM are ever served, checked by their bytes; only files
 * Jira listed on a stored issue, or held in the app; ids are numeric or
 * `local:<uuid>` (`parseAttachmentUrl`); every answer carries `nosniff`.
 */
export function createAttachmentServer({
  issueDetails,
  pendingFiles,
  ...sources
}: Omit<FileSources, 'cache'> & {
  cache: AttachmentCache;
  issueDetails: Pick<IssueDetailsRepository, 'attachment'>;
  pendingFiles: Pick<PendingFileStore, 'pathOf' | 'held'>;
}) {
  const images = createImageSource({
    ...sources,
    pendingPath: (id) => pendingFiles.pathOf(id),
  });
  const videos = createVideoSource(sources);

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

  const serveVideo = async (attachment: Attachment, request: Request) => {
    const { id } = attachment;
    try {
      // Throws while its failed download still holds.
      if (videos.refused(id)) return refuse(404);
      return await videos.serve(
        attachment,
        request.headers.get('Range'),
        request.signal,
      );
    } catch (error) {
      // The player dropped the request (a seek): nothing went wrong.
      if (request.signal.aborted) return refuse(502);
      console.warn(
        `Video ${id} could not be loaded: ${error instanceof Error ? error.message : String(error)}`,
      );
      return refuse(502);
    }
  };

  return {
    known,
    image: images.image,
    forget: images.forget,

    /** Answers one request on the scheme. */
    async handle(request: Request): Promise<Response> {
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
        return serveVideo(attachment, request);
      }
      let found: Awaited<ReturnType<typeof images.image>>;
      try {
        found = await images.image(attachment, variant);
      } catch (error) {
        console.warn(
          `Attachment ${id} (${variant}) could not be loaded: ${error instanceof Error ? error.message : String(error)}`,
        );
        return refuse(502);
      }
      if (!found) return refuse(404);
      // `no-store`: Chromium keeps no copy in its own HTTP cache, which the
      // cleanup settings wouldn't reach.
      return new Response(found.body, { headers: imageHeaders(found.type) });
    },

    /**
     * Fetch Everything: puts an image attachment's thumbnail and full file
     * (a video's thumbnail only) in the cache unless they're there already.
     * False when it isn't an image or video we show, or the cache is off.
     */
    async fill(id: string) {
      const attachment = issueDetails.attachment(id);
      if (!attachment || !sources.prefs().cacheAttachments) return false;
      if (!isImage(attachment) && !isVideo(attachment)) return false;
      // Videos download only when played.
      const variants: AttachmentVariant[] =
        viewerKind(attachment) === 'image' ? ['thumb', 'full'] : ['thumb'];
      for (const variant of variants) {
        if (existsSync(sources.cache.fileOf(id, variant))) continue;
        await images.fromJira(attachment, variant);
      }
      return true;
    },
  };
}
