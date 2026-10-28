// A picked message's body (docs/plans/email.md › Sync): its text parts
// from the body structure, HTML ones only when it has no plain text, never
// an attachment's content; attachments are listed by name, size and part.
// postal-mime decodes each part's transfer encoding and charset.

import PostalMime from 'postal-mime';
import type { MailAttachment } from '../../shared/mail';
import { htmlToText } from './html-text';

/** The body structure as imapflow gives it (`MessageStructureObject`). */
export interface StructureNode {
  part?: string;
  type: string;
  parameters?: Record<string, string>;
  encoding?: string;
  size?: number;
  disposition?: string;
  dispositionParameters?: Record<string, string>;
  childNodes?: StructureNode[];
}

export interface TextPart {
  /** The IMAP part to fetch: `1.2`; `1` for a message of one part. */
  part: string;
  html: boolean;
  /** Content-Type with its parameters, Content-Transfer-Encoding. */
  type: string;
  parameters: Record<string, string>;
  encoding: string;
  size: number;
}

/** At most this much of one part is fetched: a mail, not a book. */
export const PART_MAX_BYTES = 1024 * 1024;
/** And at most this many text parts. */
const MAX_PARTS = 8;
/** A body's stored text is cut here. */
const TEXT_MAX_CHARS = 200_000;

const fileName = (node: StructureNode) =>
  node.dispositionParameters?.filename ?? node.parameters?.name;

const isAttachment = (node: StructureNode) =>
  node.disposition?.toLowerCase() === 'attachment' ||
  (!!fileName(node) && !node.type.toLowerCase().startsWith('text/'));

/**
 * The parts to read and the attachments to list. Text parts are the plain
 * ones; only when there are none, the HTML ones. A forwarded message
 * (`message/rfc822`) is listed as an attachment, not read.
 */
export function bodyParts(root: StructureNode): {
  texts: TextPart[];
  attachments: MailAttachment[];
} {
  const plain: TextPart[] = [];
  const html: TextPart[] = [];
  const attachments: MailAttachment[] = [];
  const walk = (node: StructureNode) => {
    const type = node.type.toLowerCase();
    if (node.childNodes?.length && type.startsWith('multipart/')) {
      for (const child of node.childNodes) walk(child);
      return;
    }
    const part = node.part ?? '1';
    if (isAttachment(node) || type === 'message/rfc822') {
      attachments.push({
        name:
          fileName(node) ??
          (type === 'message/rfc822' ? 'message.eml' : 'attachment'),
        size: node.size ?? 0,
        part,
      });
      return;
    }
    if (type !== 'text/plain' && type !== 'text/html') return;
    (type === 'text/plain' ? plain : html).push({
      part,
      html: type === 'text/html',
      type,
      parameters: node.parameters ?? {},
      encoding: node.encoding ?? '7bit',
      size: node.size ?? 0,
    });
  };
  walk(root);
  return {
    texts: (plain.length > 0 ? plain : html).slice(0, MAX_PARTS),
    attachments,
  };
}

const quoted = (value: string) => `"${value.replace(/["\\\r\n]/g, '')}"`;

/** One part's raw bytes as text: its encoding and charset undone by postal-mime. */
export async function decodePart(
  part: TextPart,
  raw: Uint8Array,
): Promise<string> {
  const params = Object.entries(part.parameters)
    .filter(([name]) => /^[a-z][a-z0-9-]*$/i.test(name))
    .map(([name, value]) => `; ${name}=${quoted(value)}`)
    .join('');
  const header = new TextEncoder().encode(
    `Content-Type: ${part.type}${params}\r\n` +
      `Content-Transfer-Encoding: ${part.encoding.replace(/[^a-z0-9-]/gi, '')}\r\n\r\n`,
  );
  const message = new Uint8Array(header.length + raw.length);
  message.set(header);
  message.set(raw, header.length);
  const email = await PostalMime.parse(message, {
    attachmentEncoding: 'arraybuffer',
  });
  return part.html ? htmlToText(email.html ?? '') : (email.text ?? '');
}

/** The parts' texts as one: CRLF as LF, cut at the limit. */
export function joinTexts(texts: string[]): string {
  const text = texts
    .map((t) => t.replace(/\r\n?/g, '\n').trim())
    .filter(Boolean)
    .join('\n\n');
  return text.length > TEXT_MAX_CHARS ? text.slice(0, TEXT_MAX_CHARS) : text;
}
