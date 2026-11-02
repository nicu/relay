// Where an image in rich text is drawn from: a media node (by its id and
// file name) → the attachment scheme's address, for the editor.

import {
  attachmentUrl,
  findAttachment,
  isImage,
  isLocalAttachment,
  viewerKind,
} from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import type { RichNode } from '../../shared/rich-text';

/**
 * A file the text embeds by name, among the issue's attachments (`near`:
 * when it was posted, when names repeat): the file, how a viewer shows it,
 * and its thumbnail's address.
 */
export function embeddedFile(
  attachments: Attachment[],
  name: string,
  near?: number,
) {
  const found = findAttachment(attachments, name, near);
  return found
    ? {
        found,
        kind: viewerKind(found),
        thumb: attachmentUrl(found.id, 'thumb'),
      }
    : null;
}

/**
 * An ADF `mediaSingle` → its image's address, or null (not an image, or
 * not among the issue's attachments). A file added in the app is served by
 * its local id until Jira has it; Jira's are found by file name, as reading
 * resolves them (`near`: the comment's time, when names repeat).
 */
export function richImageOf(attachments: Attachment[], near?: number) {
  return (block: RichNode): string | null => {
    if (block.type !== 'mediaSingle') return null;
    const media = block.content?.find((node) => node.type === 'media');
    const id = String(media?.attrs?.id ?? '');
    if (isLocalAttachment(id)) return attachmentUrl(id, 'thumb');
    const name = String(media?.attrs?.alt ?? '');
    const file = name ? embeddedFile(attachments, name, near) : null;
    // Any image, however large, draws in the editor; reading
    // (`attachmentRef`) shows one too large for the viewer as a file.
    return file && isImage(file.found) ? file.thumb : null;
  };
}
