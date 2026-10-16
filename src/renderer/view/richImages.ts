// Where an image in rich text is drawn from: a media node (by its id and
// file name) → the attachment scheme's address, for the editor.

import {
  attachmentUrl,
  findAttachment,
  isImage,
  isLocalAttachment,
} from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import type { RichNode } from '../../shared/rich-text';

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
    const found = name ? findAttachment(attachments, name, near) : null;
    return found && isImage(found) ? attachmentUrl(found.id, 'thumb') : null;
  };
}
