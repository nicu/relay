// What Gmail's answers mean to the sync core, pure: labels as folders, a
// message's metadata as an envelope (its headers decoded by postal-mime),
// a message's parts as its text (body.ts, as IMAP's were), and a page of
// history as the messages it touched.

import PostalMime, { type Address } from 'postal-mime';
import {
  GMAIL_SYSTEM_LABELS,
  type MailAddress,
  type MailServerFolder,
} from '../../../shared/mail';
import type { BodyInput } from '../../db/mail';
import {
  bodyParts,
  decodePart,
  joinTexts,
  PART_MAX_BYTES,
  type StructureNode,
} from '../body';
import type { MailEnvelope } from '../core';
import { messageIdOf, messageIds } from '../threading';
import type {
  GmailHistoryRecord,
  GmailLabel,
  GmailMessage,
  GmailPart,
} from './api';

export const INBOX = 'INBOX';
export const SENT = 'SENT';

/**
 * The labels the Watch picker offers: Inbox, Starred, Important, then the
 * user's own by name. Sent isn't one: the user's replies are always read
 * from it.
 */
export function labelFolders(labels: GmailLabel[]): MailServerFolder[] {
  const system = Object.keys(GMAIL_SYSTEM_LABELS)
    .filter((id) => labels.some((l) => l.id === id))
    .map((id) => ({
      path: id,
      name: GMAIL_SYSTEM_LABELS[id],
      ...(id === INBOX ? { specialUse: '\\Inbox' } : {}),
    }));
  const own = labels
    .filter((l) => l.type === 'user')
    .map((l) => ({ path: l.name, name: l.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...system, ...own];
}

/** A watched name's label: system labels by id (`INBOX`), the user's by name. */
export function labelNamed(
  labels: GmailLabel[],
  name: string,
): GmailLabel | undefined {
  const upper = name.toUpperCase();
  return (
    labels.find((l) => l.type !== 'user' && l.id === upper) ??
    labels.find((l) => l.name === name) ??
    labels.find((l) => l.name.toLowerCase() === name.toLowerCase())
  );
}

const toAddress = (value: { name?: string; address?: string }) => {
  const at = value.address?.trim().toLowerCase();
  if (!at) return null;
  const name = value.name?.trim();
  return name && name.toLowerCase() !== at
    ? { name, address: at }
    : { address: at };
};

/** Addresses with groups (`Team: a@x, b@y;`) flattened. */
const addressesOf = (list: Address[] | Address | undefined): MailAddress[] =>
  (Array.isArray(list) ? list : list ? [list] : [])
    .flatMap((a) => (a.group ? a.group : [a]))
    .map(toAddress)
    .filter((a): a is MailAddress => a !== null);

/** One header line: no line break can sneak in another. */
const headerLine = (name: string, value: string) =>
  `${name.replace(/[^A-Za-z0-9-]/g, '')}: ${value.replace(/[\r\n]+/g, ' ')}`;

/**
 * A message's envelope from `format=metadata`: its headers parsed as a
 * message of headers only, so encoded words and address lists decode as
 * any mail's would. Date: the header's, else when Gmail got it.
 */
export async function envelopeOf(message: GmailMessage): Promise<MailEnvelope> {
  const headers = message.payload?.headers ?? [];
  const block = `${headers.map((h) => headerLine(h.name, h.value)).join('\r\n')}\r\n\r\n`;
  const email = await PostalMime.parse(new TextEncoder().encode(block));
  const header = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name)?.value;
  const parsedDate = email.date ? Date.parse(email.date) : NaN;
  const received = Number(message.internalDate);
  const from = addressesOf(email.from)[0];
  const messageId = messageIdOf(email.messageId);
  const replyTo = email.inReplyTo
    ? (messageIds(email.inReplyTo)[0] ?? messageIdOf(email.inReplyTo))
    : undefined;
  return {
    ...(messageId ? { messageId } : {}),
    ...(replyTo ? { inReplyTo: replyTo } : {}),
    references: messageIds(email.references ?? header('references')),
    ...(from ? { from } : {}),
    to: addressesOf(email.to),
    cc: addressesOf(email.cc),
    subject: email.subject?.trim() ?? '',
    date: Number.isFinite(parsedDate)
      ? parsedDate
      : Number.isFinite(received) && received > 0
        ? received
        : Date.now(),
    ...(message.sizeEstimate !== undefined
      ? { size: message.sizeEstimate }
      : {}),
    threadId: message.threadId,
  };
}

const headerOf = (part: GmailPart, name: string) =>
  part.headers?.find((h) => h.name.toLowerCase() === name)?.value;

/** `text/plain; charset="utf-8"` as its parameters. */
function parameters(value: string | undefined): Record<string, string> {
  const params: Record<string, string> = {};
  for (const piece of (value ?? '').split(';').slice(1)) {
    const at = piece.indexOf('=');
    if (at < 0) continue;
    const name = piece.slice(0, at).trim().toLowerCase();
    const raw = piece.slice(at + 1).trim();
    if (name) params[name] = raw.replace(/^"(.*)"$/, '$1');
  }
  return params;
}

/** Gmail's part tree as the body structure body.ts reads (IMAP's shape). */
function structureOf(part: GmailPart): StructureNode {
  const disposition = headerOf(part, 'content-disposition');
  return {
    part: part.partId || '1',
    type: (part.mimeType ?? 'text/plain').toLowerCase(),
    parameters: parameters(headerOf(part, 'content-type')),
    // Gmail has undone the transfer encoding already.
    encoding: 'binary',
    size: part.body?.size ?? 0,
    ...(disposition
      ? {
          disposition: disposition.split(';')[0].trim().toLowerCase(),
          dispositionParameters: {
            ...parameters(disposition),
            ...(part.filename ? { filename: part.filename } : {}),
          },
        }
      : part.filename
        ? { dispositionParameters: { filename: part.filename } }
        : {}),
    ...(part.parts?.length ? { childNodes: part.parts.map(structureOf) } : {}),
  };
}

const partsById = (part: GmailPart, found = new Map<string, GmailPart>()) => {
  found.set(part.partId || '1', part);
  for (const child of part.parts ?? []) partsById(child, found);
  return found;
};

/**
 * A message's text from `format=full`: its text parts only (HTML ones when
 * it has no plain text, through html-text), each cut at `PART_MAX_BYTES`,
 * charsets decoded by postal-mime; its attachments listed by name and
 * size. Gmail gives an attachment only as an id, so none is downloaded.
 */
export async function bodyOf(message: GmailMessage): Promise<BodyInput> {
  if (!message.payload) return { text: '', size: 0, attachments: [] };
  const { texts, attachments } = bodyParts(structureOf(message.payload));
  const byId = partsById(message.payload);
  const decoded: string[] = [];
  let size = 0;
  for (const text of texts) {
    // A text part Gmail sent as an attachment (very large) isn't read.
    const data = byId.get(text.part)?.body?.data;
    if (!data) continue;
    const raw = Buffer.from(data, 'base64url').subarray(0, PART_MAX_BYTES);
    size += raw.length;
    decoded.push(await decodePart(text, raw));
  }
  return { text: joinTexts(decoded), size, attachments };
}

/** What history says became of one message, after every record read. */
export interface MessageChange {
  id: string;
  threadId: string;
  deleted: boolean;
  /** Its labels after the last change; absent when no record said. */
  labelIds?: string[];
}

/**
 * The messages a page (or pages) of history touched, each with its state
 * after the last record that names it. Deleted stays deleted: an id never
 * comes back.
 */
export function historyChanges(
  records: GmailHistoryRecord[],
  known: Map<string, MessageChange> = new Map(),
): Map<string, MessageChange> {
  /**
   * The message's labels as the record gives them; else the last known
   * ones with the record's change applied; else unknown (the sync asks).
   */
  const seen = (
    message: { id: string; threadId: string; labelIds?: string[] },
    change?: { add?: string[]; remove?: string[] },
    deleted = false,
  ) => {
    const before = known.get(message.id);
    let labelIds = message.labelIds;
    if (!labelIds && before?.labelIds) {
      const next = new Set(before.labelIds);
      for (const id of change?.add ?? []) next.add(id);
      for (const id of change?.remove ?? []) next.delete(id);
      labelIds = [...next];
    }
    known.set(message.id, {
      id: message.id,
      threadId: message.threadId,
      deleted: deleted || !!before?.deleted,
      ...(labelIds ? { labelIds } : {}),
    });
  };
  // Records come oldest first; within one, the changes in Gmail's order.
  for (const record of records) {
    for (const added of record.messagesAdded ?? []) seen(added.message);
    for (const change of record.labelsAdded ?? [])
      seen(change.message, { add: change.labelIds ?? [] });
    for (const change of record.labelsRemoved ?? [])
      seen(change.message, { remove: change.labelIds ?? [] });
    for (const gone of record.messagesDeleted ?? [])
      seen(gone.message, undefined, true);
  }
  return known;
}
