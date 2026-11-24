// Rich text that shows a file added in the app: its media nodes name the
// file's local id until the file is in Jira.

import type { JiraClient } from '../../jira/client';
import { attachmentMediaId } from '../../jira/attachment-writes';
import { isObject } from '../../data/derive/issue-fields';
import type { OpContext } from './types';
import { errorMessage } from '../../../shared/errors';
import { errorRefs } from '../../errors/log';

/** A node of Jira's rich text, as resolveMedia walks it. */
interface AdfNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
  marks?: unknown[];
  text?: string;
}

const isAdfNode = (value: unknown): value is AdfNode =>
  isObject(value) && typeof value.type === 'string';

/** The files added in the app (`local:` ids) that rich text shows. */
export function localMediaIds(value: unknown): Set<string> {
  const ids = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const { type, attrs } = node as {
      type?: unknown;
      attrs?: { id?: unknown };
    };
    if (
      type === 'media' &&
      typeof attrs?.id === 'string' &&
      attrs.id.startsWith('local:')
    )
      ids.add(attrs.id);
    for (const child of Object.values(node)) walk(child);
  };
  walk(value);
  return ids;
}

/**
 * Rich text that shows a file added in the app (a media node naming its
 * local id): at push time the file is in Jira (its op went first), so
 * the node takes the file's media id; failing that, a link to the file.
 */
export async function resolveMedia<T>(
  { outbox, siteUrl, errors }: Pick<OpContext, 'outbox' | 'siteUrl' | 'errors'>,
  client: JiraClient,
  doc: T,
): Promise<T> {
  if (!isAdfNode(doc)) return doc;
  const site = siteUrl();
  const fix = async (node: AdfNode): Promise<AdfNode[]> => {
    const media = (
      node.type === 'mediaSingle' || node.type === 'mediaGroup'
        ? (node.content ?? [])
        : []
    ).find((child) => String(child.attrs?.id ?? '').startsWith('local:'));
    if (media) {
      const local = String(media.attrs?.id);
      const name = String(media.attrs?.alt ?? 'file');
      const jiraId = outbox.jiraId(local);
      const mediaId = jiraId
        ? await attachmentMediaId(client, jiraId).catch((error: unknown) => {
            errors?.record({
              source: 'sync',
              command: 'attachment media id',
              message: `${name}’s media id couldn’t be read, so the text links to it instead: ${errorMessage(error)}`,
              ref: errorRefs.attachment(jiraId),
            });
            return null;
          })
        : null;
      if (mediaId) {
        return [
          {
            ...node,
            content: (node.content ?? []).map((child) =>
              child === media
                ? {
                    ...child,
                    attrs: { ...child.attrs, id: mediaId, collection: '' },
                  }
                : child,
            ),
          },
        ];
      }
      const href =
        jiraId && site
          ? `${site}/secure/attachment/${jiraId}/${encodeURIComponent(name)}`
          : null;
      return [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: name,
              ...(href ? { marks: [{ type: 'link', attrs: { href } }] } : {}),
            },
          ],
        },
      ];
    }
    if (!node.content) return [node];
    const content: AdfNode[] = [];
    for (const child of node.content) content.push(...(await fix(child)));
    return [{ ...node, content }];
  };
  // The same document, its media nodes changed: still the caller's shape.
  return (await fix(doc))[0] as T;
}
