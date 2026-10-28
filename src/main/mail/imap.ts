// The IMAP connection (imapflow), read-only: TLS only and verified (no
// STARTTLS, never "accept invalid certificates"), folders opened with
// EXAMINE so nothing is marked read, logger off so no line can carry the
// password. Everything Relay asks a server is here; sync.ts decides when.

import {
  ImapFlow,
  type FetchMessageObject,
  type MessageAddressObject,
} from 'imapflow';
import type { MailAddress, MailServerFolder } from '../../shared/mail';
import { APP_NAME } from '../app-name';
import {
  bodyParts,
  decodePart,
  joinTexts,
  PART_MAX_BYTES,
  type StructureNode,
} from './body';
import type { BodyInput } from '../db/mail';
import { headerValue, messageIdOf, messageIds } from './threading';

export interface ImapAccount {
  host: string;
  port: number;
  user: string;
}

/** An envelope as fetched, before threading. */
export interface FetchedEnvelope {
  uid: number;
  messageId?: string;
  inReplyTo?: string;
  references: string[];
  from?: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  /** The Date header, else when the server got it. */
  date: number;
  size?: number;
  /** Gmail's X-GM-THRID, or OBJECTID's THREADID. */
  threadId?: string;
}

/** Envelopes are fetched this many at a time. */
const FETCH_CHUNK = 200;

export function createClient(account: ImapAccount, password: string) {
  return new ImapFlow({
    host: account.host,
    port: account.port,
    secure: true,
    // Node's defaults verify the certificate and host name; only the
    // oldest protocol versions are refused on top.
    tls: { minVersion: 'TLSv1.2' },
    auth: { user: account.user, pass: password },
    logger: false,
    clientInfo: { name: APP_NAME },
    connectionTimeout: 30_000,
    // IDLE restarts before the inactivity timeout, which servers and NATs
    // would otherwise cut first.
    maxIdleTime: 4 * 60_000,
    // A server may be hostile: no line, literal or response is allowed to
    // fill memory.
    maxLineLength: 4 * 1024 * 1024,
    maxLiteralSize: 32 * 1024 * 1024,
    maxResponseSize: 64 * 1024 * 1024,
  });
}

/** Every folder, with its special use (`\Sent`). */
export async function listFolders(
  client: ImapFlow,
): Promise<MailServerFolder[]> {
  const list = await client.list();
  return list
    .filter((folder) => !folder.flags.has('\\Noselect'))
    .map((folder) => ({
      path: folder.path,
      name: folder.name,
      ...(folder.specialUse ? { specialUse: folder.specialUse } : {}),
    }));
}

/** Logs in, lists the folders and logs out: `mail.connect`'s test. */
export async function testAccount(
  account: ImapAccount,
  password: string,
): Promise<MailServerFolder[]> {
  const client = createClient(account, password);
  client.on('error', () => {
    // Reported by the rejected call below.
  });
  await client.connect();
  try {
    return await listFolders(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

/** Does the server name threads itself (Gmail, OBJECTID)? */
export const offersThreads = (client: ImapFlow) =>
  client.capabilities.has('X-GM-EXT-1') || client.capabilities.has('OBJECTID');

const address = (value: MessageAddressObject): MailAddress | null => {
  const at = value.address?.trim().toLowerCase();
  if (!at) return null;
  const name = value.name?.trim();
  return name && name.toLowerCase() !== at
    ? { name, address: at }
    : { address: at };
};

const addresses = (list: MessageAddressObject[] | undefined) =>
  (list ?? []).map(address).filter((a): a is MailAddress => a !== null);

function toEnvelope(message: FetchMessageObject): FetchedEnvelope {
  const envelope = message.envelope ?? {};
  const headers = message.headers?.toString('utf8') ?? '';
  const parsed = (value: Date | string | undefined) => {
    const time = value ? new Date(value).getTime() : NaN;
    return Number.isFinite(time) ? time : null;
  };
  const from = addresses(envelope.from)[0];
  return {
    uid: message.uid,
    ...(envelope.messageId
      ? { messageId: messageIdOf(envelope.messageId) }
      : {}),
    ...(envelope.inReplyTo
      ? {
          inReplyTo:
            messageIds(envelope.inReplyTo)[0] ??
            messageIdOf(envelope.inReplyTo),
        }
      : {}),
    references: messageIds(headerValue(headers, 'references')),
    ...(from ? { from } : {}),
    to: addresses(envelope.to),
    cc: addresses(envelope.cc),
    subject: envelope.subject?.trim() ?? '',
    date: parsed(envelope.date) ?? parsed(message.internalDate) ?? Date.now(),
    ...(message.size !== undefined ? { size: message.size } : {}),
    ...(message.threadId ? { threadId: message.threadId } : {}),
  };
}

/**
 * The envelopes of these UIDs in the open folder: From, To, Cc, Subject,
 * Date, Message-ID, In-Reply-To, References (and the server's thread id).
 */
export async function fetchEnvelopes(
  client: ImapFlow,
  uids: number[],
): Promise<FetchedEnvelope[]> {
  const found: FetchedEnvelope[] = [];
  const threads = offersThreads(client);
  for (let at = 0; at < uids.length; at += FETCH_CHUNK) {
    const chunk = uids.slice(at, at + FETCH_CHUNK);
    for await (const message of client.fetch(
      chunk,
      {
        uid: true,
        envelope: true,
        internalDate: true,
        size: true,
        headers: ['references'],
        ...(threads ? { threadId: true } : {}),
      },
      { uid: true },
    )) {
      found.push(toEnvelope(message));
    }
  }
  return found;
}

/**
 * One message's text from the open folder: its text parts only (HTML ones
 * when it has no plain text, reduced to text here), each cut at
 * `PART_MAX_BYTES`, and its attachments listed. Null when it's gone.
 */
export async function fetchBody(
  client: ImapFlow,
  uid: number,
): Promise<BodyInput | null> {
  const shape = await client.fetchOne(
    String(uid),
    { uid: true, bodyStructure: true },
    { uid: true },
  );
  if (!shape || !shape.bodyStructure) return null;
  const { texts, attachments } = bodyParts(
    shape.bodyStructure as StructureNode,
  );
  if (texts.length === 0) return { text: '', size: 0, attachments };
  const message = await client.fetchOne(
    String(uid),
    {
      uid: true,
      bodyParts: texts.map((t) => ({ key: t.part, maxLength: PART_MAX_BYTES })),
    },
    { uid: true },
  );
  if (!message) return null;
  const decoded: string[] = [];
  let size = 0;
  for (const part of texts) {
    // Keyed by the part; some servers' answers carry the partial (`1.2]<0>`).
    const raw =
      message.bodyParts?.get(part.part) ??
      [...(message.bodyParts ?? [])].find(
        ([key]) => key.replace(/[\]<].*$/, '') === part.part,
      )?.[1];
    if (!raw) continue;
    size += raw.length;
    decoded.push(await decodePart(part, raw));
  }
  return { text: joinTexts(decoded), size, attachments };
}

/** Why a connection failed, in words for Settings and the status; never the password. */
export function connectionError(error: unknown, account: ImapAccount): string {
  const e = (error ?? {}) as {
    code?: string;
    authenticationFailed?: boolean;
    message?: string;
  };
  const where = `${account.host}:${account.port}`;
  const code = e.code ?? '';
  const message = e.message ?? '';
  if (e.authenticationFailed) {
    return 'The server refused the user name or app password.';
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `Can’t find ${account.host}. Check the server name, or the connection.`;
  }
  if (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === 'CONNECT_TIMEOUT' ||
    code === 'GREETING_TIMEOUT'
  ) {
    return `Can’t reach ${where}.`;
  }
  if (
    code.startsWith('CERT_') ||
    code.startsWith('ERR_TLS_CERT') ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'
  ) {
    return `${account.host}’s certificate can’t be verified. Relay connects only over verified TLS.`;
  }
  if (code === 'EPROTO' || /wrong version number|ssl/i.test(message)) {
    return `${where} doesn’t answer over TLS. Relay connects over TLS only (usually port 993).`;
  }
  return message
    ? `The mail server failed: ${message.slice(0, 200)}`
    : 'The mail server failed.';
}
