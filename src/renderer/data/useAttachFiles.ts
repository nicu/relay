import { isImage } from '../../shared/attachments';
import { adfToEditor, type RichNode } from '../../shared/rich-text';

/**
 * Files pasted or dropped into an issue's rich text: each is attached to the
 * issue (through the outbox, so offline too) and stands in the text as a
 * reference by its local id, which becomes Jira's media when the text is
 * sent after the file (docs/data-layer.md › Rich text).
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
        await window.jiraAssistant.data.mutate('issueAttachmentAdd', {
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
