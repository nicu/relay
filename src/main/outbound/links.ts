// What may be handed to the system to open (docs/security.md): the one
// allow-list for every link that leaves the app, whoever asks (Jira's text,
// the Assistant, main itself). Electron-free.

import { isIP } from 'node:net';
import { domainToUnicode } from 'node:url';

/** Why a link asks before it opens; null: it opens at once. */
export type LinkConcern = 'local' | 'lookalike' | 'insecure';

declare const checked: unique symbol;

/**
 * A link `checkLink` let through, as parsed and re-serialised: the only
 * thing `Outbound.open` takes, so nothing opens without the check.
 */
export interface SafeLink {
  readonly href: string;
  readonly concern: LinkConcern | null;
  /** The host as people read it (an IDN's Unicode), for the question. */
  readonly shownHost: string;
  readonly [checked]: true;
}

/** Longer than any real link: a page of text, not an address. */
const MAX_LENGTH = 8192;

/** What a mail link may fill in; `attach` and other client extras are refused. */
const MAIL_FIELDS = new Set(['to', 'cc', 'bcc', 'subject', 'body']);

/** Loopback, link-local, private (RFC 1918, ULA, carrier-grade NAT, benchmarking) or `.local` hosts. */
export function isLocalHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local')
  ) {
    return true;
  }
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      // 100.64.0.0/10 (carrier-grade NAT, Tailscale), 198.18.0.0/15.
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (version === 6) {
    if (host === '::' || host === '::1') return true;
    // An IPv4 address written as IPv6 (::ffff:7f00:1).
    if (host.startsWith('::ffff:')) return true;
    const first = parseInt(host.split(':')[0] || '0', 16);
    // fc00::/7 (unique local), fe80::/10 (link-local).
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return false;
}

/** An international (punycode) label: it may imitate another site's name. */
const isLookalike = (hostname: string) =>
  hostname.split('.').some((label) => label.startsWith('xn--'));

const concernOf = (url: URL): LinkConcern | null => {
  if (isLocalHost(url.hostname)) return 'local';
  if (isLookalike(url.hostname)) return 'lookalike';
  return url.protocol === 'http:' ? 'insecure' : null;
};

const safe = (url: URL, concern: LinkConcern | null) =>
  ({
    href: url.href,
    concern,
    shownHost: url.hostname
      ? domainToUnicode(url.hostname) || url.hostname
      : '',
  }) as SafeLink;

/**
 * Whether `url` may be opened outside the app, and how. Parsed the way a
 * browser does (WHATWG: whitespace and controls trimmed, the scheme lower
 * case, `\` as `/` in web links, IDNs as punycode, IPs in one form), and
 * the parsed link is what opens, never the text as given.
 *
 * - https opens; http, an address on this machine or the local network,
 *   or an international host name ask first (`concern`).
 * - mailto opens, filling only to, cc, bcc, subject and body.
 * - `schemes`: more a caller may open (the AI apps' `claude:`, `codex:`,
 *   built by Relay itself, never taken from text).
 * - Anything else is null: `javascript:`, `file:`, `data:`, `vbscript:`,
 *   `ms-msdt:` and every other scheme, UNC paths, text that isn't a URL,
 *   and any link carrying a user name or password.
 */
export function checkLink(
  url: unknown,
  { schemes = [] }: { schemes?: readonly string[] } = {},
): SafeLink | null {
  if (typeof url !== 'string' || url.length > MAX_LENGTH) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (parsed.protocol === 'mailto:') {
    const fields = [...parsed.searchParams.keys()];
    const known = fields.every((name) => MAIL_FIELDS.has(name.toLowerCase()));
    return known ? safe(parsed, null) : null;
  }
  if (schemes.includes(parsed.protocol)) return safe(parsed, null);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname) return null;
  return safe(parsed, concernOf(parsed));
}

/**
 * A web page's link (http or https) as `checkLink` lets it through, for
 * what loads it in a browser rather than handing it to the system (the
 * browser bridge's `browser.open`): mail and every other scheme are null.
 */
export function checkWebLink(url: unknown): SafeLink | null {
  const link = checkLink(url);
  return link && /^https?:/.test(link.href) ? link : null;
}
