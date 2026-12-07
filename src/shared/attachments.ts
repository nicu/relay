// Attachments (docs/data-layer.md): how rich text refers to them, which ones
// the app shows itself, and the URLs main serves their images and videos on.

import type { Attachment } from './data/models';

/**
 * Main serves attachment images and videos on `jira-attachment://file/<id>/<variant>`,
 * from its disk cache or Jira. The renderer never sees a Jira URL or
 * credentials. The id goes in the path: as a host, Chromium would read a
 * number as an IPv4 address.
 */
export const ATTACHMENT_SCHEME = 'jira-attachment';

const ATTACHMENT_HOST = 'file';

export type AttachmentVariant = 'thumb' | 'full';

export const attachmentUrl = (id: string, variant: AttachmentVariant) =>
  `${ATTACHMENT_SCHEME}://${ATTACHMENT_HOST}/${id}/${variant}`;

/**
 * A file added in the app that Jira doesn't have yet (`local:<uuid>`): it
 * shows from disk until uploaded (docs/data-layer.md › Outbox).
 */
export const LOCAL_ATTACHMENT = /^local:[0-9a-f-]{36}$/;
export const isLocalAttachment = (id: string) => LOCAL_ATTACHMENT.test(id);

/** The id and variant an attachment URL asks for; null for anything else. */
export function parseAttachmentUrl(
  url: string,
): { id: string; variant: AttachmentVariant } | null {
  const match = new RegExp(
    `^${ATTACHMENT_SCHEME}://${ATTACHMENT_HOST}/(\\d+|local:[0-9a-f-]{36})/(thumb|full)$`,
  ).exec(url);
  return match
    ? { id: match[1], variant: match[2] as AttachmentVariant }
    : null;
}

/**
 * The images the app draws. Besides these and the videos below, every file
 * (SVG, HTML, PDF, archives, executables) opens in Jira in the browser, never
 * in the app.
 */
export const IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const;

export type ImageType = (typeof IMAGE_TYPES)[number];

export const isImage = (attachment: Pick<Attachment, 'mimeType'>) =>
  (IMAGE_TYPES as readonly string[]).includes(
    attachment.mimeType.toLowerCase(),
  );

/** Images the clipboard takes as a picture (`attachments.copyImage`). */
export const copyableImage = (attachment: Pick<Attachment, 'mimeType'>) =>
  ['image/png', 'image/jpeg'].includes(attachment.mimeType.toLowerCase());

/** Images larger than this open in Jira instead of the viewer. */
export const MAX_VIEWED_BYTES = 25 * 1024 * 1024;

/**
 * Videos the viewer plays (MP4 and QuickTime's H.264/AAC, WebM). Whether one
 * really plays is only known when it loads: a codec Chromium lacks (HEVC,
 * ProRes) shows the viewer's failure state instead.
 */
export const VIDEO_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
] as const;

/** What main serves a video as, from its bytes: QuickTime files as MP4. */
export type VideoType = 'video/mp4' | 'video/webm';

export const isVideo = (attachment: Pick<Attachment, 'mimeType'>) =>
  (VIDEO_TYPES as readonly string[]).includes(
    attachment.mimeType.toLowerCase(),
  );

/**
 * Videos larger than this open in Jira instead of the viewer. Main downloads
 * the whole file to disk while it plays (ranges come from Jira meanwhile).
 */
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

/** How the viewer shows an attachment; null when it opens in Jira instead. */
export function viewerKind(
  attachment: Pick<Attachment, 'mimeType' | 'size'>,
): 'image' | 'video' | null {
  if (isImage(attachment)) {
    return attachment.size <= MAX_VIEWED_BYTES ? 'image' : null;
  }
  if (isVideo(attachment)) {
    return attachment.size <= MAX_VIDEO_BYTES ? 'video' : null;
  }
  return null;
}

// Rich text names an embedded file by its file name (Jira's ADF gives a
// media id the REST API can't look up): `![name](attachment:<name>)` for a
// block, `[name](attachment:<name>)` inline. The name is percent-encoded,
// parentheses too, so the link always parses.

const PREFIX = 'attachment:';

export const attachmentHref = (name: string) =>
  PREFIX +
  encodeURIComponent(name).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** The file name an `attachment:` href names; null for any other href. */
export function attachmentName(href: string): string | null {
  if (!href.startsWith(PREFIX)) return null;
  try {
    return decodeURIComponent(href.slice(PREFIX.length)) || null;
  } catch {
    return null;
  }
}

/**
 * The issue's attachment a reference names. Pasted files can share a name,
 * so the one added closest to `near` (the comment's time) wins; without it,
 * the newest.
 */
export function findAttachment(
  attachments: Attachment[],
  name: string,
  near?: number,
): Attachment | null {
  let best: Attachment | null = null;
  for (const attachment of attachments) {
    if (attachment.filename !== name) continue;
    const better =
      !best ||
      (near === undefined
        ? attachment.createdAt > best.createdAt
        : Math.abs(attachment.createdAt - near) <
          Math.abs(best.createdAt - near));
    if (better) best = attachment;
  }
  return best;
}

/**
 * The attachment cache's size: images and videos viewed stay for offline
 * use up to it, the least recently viewed going first; those never viewed
 * go after `CLEANUP_AFTER`.
 */
export const ATTACHMENT_CACHE_MB = 500;
