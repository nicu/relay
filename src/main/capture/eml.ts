// An .eml file (RFC 5322 / MIME) read for a capture (docs/plans/capture.md):
// its headers (From, To, Cc, Subject, Date, encoded words decoded) and its
// text: the first text/plain part, else the first text/html one as plain
// text (html.ts). Attachments, images and other parts are skipped. Small
// and dependency-free: quoted-printable, base64 and the charsets
// TextDecoder knows; nothing is fetched and nothing runs.

import { htmlToText } from './html';

export interface ParsedEmail {
  from?: string;
  to?: string;
  cc?: string;
  subject?: string;
  date?: string;
  text: string;
}

interface Part {
  headers: Map<string, string>;
  body: string;
}

/** Bytes as a charset reads them; unknown charsets as UTF-8. */
function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function quotedPrintable(text: string): Uint8Array {
  const joined = text.replace(/=\r?\n/g, '');
  const out: number[] = [];
  for (let at = 0; at < joined.length; at++) {
    const char = joined[at];
    if (char === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(at + 1, at + 3))) {
      out.push(parseInt(joined.slice(at + 1, at + 3), 16));
      at += 2;
    } else {
      // Anything outside Latin-1 (a non-conforming file): as UTF-8.
      const code = char.charCodeAt(0);
      if (code < 0x100) out.push(code);
      else out.push(...new TextEncoder().encode(char));
    }
  }
  return Uint8Array.from(out);
}

const base64 = (text: string) =>
  Uint8Array.from(Buffer.from(text.replace(/\s+/g, ''), 'base64'));

/** RFC 2047 encoded words (`=?utf-8?B?…?=`, `=?iso-8859-1?Q?…?=`) as text. */
export function decodeWords(value: string): string {
  return value
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1')
    .replace(
      /=\?([^?*]+)(?:\*[^?]*)?\?([BbQq])\?([^?]*)\?=/g,
      (_whole, charset: string, encoding: string, data: string) =>
        decodeBytes(
          encoding.toUpperCase() === 'B'
            ? base64(data)
            : quotedPrintable(data.replace(/_/g, ' ')),
          charset,
        ),
    );
}

/** Headers (unfolded, names lower case; the first of each) and the body. */
function splitPart(raw: string): Part {
  const text = raw.replace(/\r\n?/g, '\n');
  const end = text.search(/\n\n/);
  const head = end < 0 ? text : text.slice(0, end);
  const body = end < 0 ? '' : text.slice(end + 2);
  const headers = new Map<string, string>();
  for (const line of head.replace(/\n[ \t]+/g, ' ').split('\n')) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!headers.has(name)) headers.set(name, line.slice(colon + 1).trim());
  }
  return { headers, body };
}

/** A header's parameter: `boundary`, `charset`. */
function parameter(value: string, name: string): string {
  const match = new RegExp(
    `;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`,
    'i',
  ).exec(value);
  return match ? (match[1] ?? match[2] ?? '') : '';
}

/** A leaf part's body as text, by its transfer encoding and charset. */
function partText(part: Part): string {
  const type = part.headers.get('content-type') ?? 'text/plain';
  const charset = parameter(type, 'charset') || 'utf-8';
  const encoding = (part.headers.get('content-transfer-encoding') ?? '')
    .trim()
    .toLowerCase();
  if (encoding === 'base64') return decodeBytes(base64(part.body), charset);
  if (encoding === 'quoted-printable')
    return decodeBytes(quotedPrintable(part.body), charset);
  // 7bit / 8bit / binary: the file was read as UTF-8 text already.
  return part.body;
}

/** The first text part, depth first: plain wins over HTML at any depth. */
function findText(part: Part, depth = 0): { plain?: string; html?: string } {
  const type = (part.headers.get('content-type') ?? 'text/plain').toLowerCase();
  const disposition = (
    part.headers.get('content-disposition') ?? ''
  ).toLowerCase();
  if (disposition.startsWith('attachment')) return {};
  if (type.startsWith('multipart/')) {
    if (depth > 8) return {};
    const boundary = parameter(
      part.headers.get('content-type') ?? '',
      'boundary',
    );
    if (!boundary) return {};
    const found: { plain?: string; html?: string } = {};
    const pieces = part.body.split(`--${boundary}`);
    // The preamble before the first boundary, and the epilogue after `--`.
    for (const piece of pieces.slice(1)) {
      if (piece.startsWith('--')) break;
      const inner = findText(splitPart(piece.replace(/^\n/, '')), depth + 1);
      found.plain ??= inner.plain;
      found.html ??= inner.html;
      if (found.plain) break;
    }
    return found;
  }
  if (type.startsWith('text/html')) return { html: partText(part) };
  if (type.startsWith('text/plain') || !part.headers.has('content-type'))
    return { plain: partText(part) };
  if (type.startsWith('message/rfc822')) {
    return findText(splitPart(partText(part)), depth + 1);
  }
  return {};
}

/** An .eml file's headers and text; its text empty when it has none. */
export function parseEml(raw: string): ParsedEmail {
  const root = splitPart(raw);
  const header = (name: string) => {
    const value = root.headers.get(name);
    return value ? decodeWords(value) : undefined;
  };
  const found = findText(root);
  const text = found.plain ?? (found.html ? htmlToText(found.html) : '');
  const result: ParsedEmail = { text: text.replace(/\r\n?/g, '\n').trim() };
  for (const name of ['from', 'to', 'cc', 'subject', 'date'] as const) {
    const value = header(name);
    if (value) result[name] = value;
  }
  return result;
}
