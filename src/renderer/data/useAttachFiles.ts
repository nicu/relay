import { isImage } from '../../shared/attachments';
import { useMutation } from './useMutation';
import { adfToEditor, type RichNode } from '../../shared/rich-text';

/**
 * Files pasted or dropped into an issue's rich text: each is held (kept and
 * shown, not attached) and stands in the text as a reference by its local
 * id. Saving the text attaches the files it still shows, through the
 * outbox, before the text, whose reference becomes Jira's media when it's
 * sent; a file whose text is never saved never reaches Jira
 * (docs/data-layer.md › Rich text).
 */
export function useAttachFiles(issueKey: string) {
  return async (files: File[]): Promise<RichNode[]> => {
    const nodes: RichNode[] = [];
    for (const file of files) {
      const id = `local:${crypto.randomUUID()}`;
      const data = new Uint8Array(await file.arrayBuffer());
      // Only a file the app kept goes into the text: a reference to one it
      // couldn't keep would never reach Jira.
      try {
        await window.relay.data.mutate('issueAttachmentHold', {
          key: issueKey,
          id,
          name: file.name || 'pasted-image.png',
          type: file.type,
          data,
        });
      } catch (error) {
        console.warn('A file could not be attached', error);
        continue;
      }
      const media = {
        type: 'media',
        attrs: { type: 'file', id, alt: file.name, collection: '' },
      };
      // An image shows in the text; any other file as an attached file.
      const block = isImage({ mimeType: file.type })
        ? { type: 'mediaSingle', attrs: { layout: 'center' }, content: [media] }
        : { type: 'mediaGroup', content: [media] };
      nodes.push(
        ...(adfToEditor({ type: 'doc', version: 1, content: [block] })
          .content ?? []),
      );
    }
    return nodes;
  };
}

/**
 * Files attached to an issue as they are (picked, dropped on it), not shown
 * in any text: each goes through the outbox (offline too, a draft's on
 * Publish) and is its own undo step.
 */
export function useAttachToIssue() {
  const attach = useMutation('issueAttachmentAdd');
  return async (issueKey: string, files: File[]) => {
    for (const file of files) {
      await attach.run({
        key: issueKey,
        id: `local:${crypto.randomUUID()}`,
        name: file.name || 'file',
        type: file.type,
        data: new Uint8Array(await file.arrayBuffer()),
      });
    }
  };
}
