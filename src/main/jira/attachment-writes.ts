// Attachment uploads, for the outbox (sync/outbox.ts), and what rich text
// needs to show an uploaded image inline: its media id.

import type { JiraClient } from './client';
import type { AttachmentDto } from './issue-details';
import { watchRedirect } from './requests';

/** Uploads one file to the issue; Jira's record of it. */
export async function uploadAttachment(
  client: JiraClient,
  key: string,
  file: { name: string; type: string; bytes: Uint8Array },
): Promise<AttachmentDto> {
  const answer = (await client.issueAttachments.addAttachment({
    issueIdOrKey: key,
    attachments: {
      filename: file.name,
      content: new Blob([file.bytes as Uint8Array<ArrayBuffer>], {
        type: file.type || 'application/octet-stream',
      }),
    },
  })) as AttachmentDto[];
  const uploaded = answer[0];
  if (!uploaded?.id) throw new Error('Jira took the file but returned no id.');
  return uploaded;
}

export async function deleteAttachment(
  client: JiraClient,
  id: string,
): Promise<void> {
  await client.issueAttachments.removeAttachment({ id });
}

/**
 * The media id rich text refers to an attachment by (`media.attrs.id`):
 * Jira's attachment content redirects to the media store at
 * `…/file/<media id>/binary`. Null when it doesn't say.
 */
export async function attachmentMediaId(
  client: JiraClient,
  id: string,
): Promise<string | null> {
  const path = `/attachment/content/${id}`;
  const location = await watchRedirect(path, () =>
    client.issueAttachments.getAttachmentContent({ id }),
  );
  return (
    /\/file\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i.exec(
      location ?? '',
    )?.[1] ?? null
  );
}
