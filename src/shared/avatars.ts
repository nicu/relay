// People's avatars (docs/data-layer.md): served by main from a disk cache of
// its own, so they show offline and never count against the attachment
// cache's limits.

/** `jira-avatar://img/<the Jira avatar URL, base64url>`. */
export const AVATAR_SCHEME = 'jira-avatar';

const AVATAR_HOST = 'img';

/**
 * Where an avatar may come from: Atlassian's avatar stores, the site
 * itself, and Gravatar (with the redirects it uses). Anything else stays
 * initials, so the scheme can't be used to fetch other pages.
 */
const AVATAR_HOSTS = [
  'atl-paas.net',
  'atlassian.com',
  'atlassian.net',
  'gravatar.com',
  'wp.com',
];

export function isAvatarHost(url: string) {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'https:' &&
      AVATAR_HOSTS.some(
        (host) => hostname === host || hostname.endsWith(`.${host}`),
      )
    );
  } catch {
    return false;
  }
}

const toBase64Url = (text: string) =>
  btoa(String.fromCodePoint(...new TextEncoder().encode(text)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

/** The app's URL for a Jira avatar; other URLs are left as they are. */
export const avatarUrl = (url: string) =>
  isAvatarHost(url)
    ? `${AVATAR_SCHEME}://${AVATAR_HOST}/${toBase64Url(url)}`
    : url;

/** The Jira avatar URL an app URL asks for; null for anything else. */
export function parseAvatarUrl(url: string): string | null {
  const match = new RegExp(
    `^${AVATAR_SCHEME}://${AVATAR_HOST}/([A-Za-z0-9_-]+)$`,
  ).exec(url);
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(
      atob(match[1].replaceAll('-', '+').replaceAll('_', '/')),
      (char) => char.codePointAt(0) ?? 0,
    );
    const decoded = new TextDecoder().decode(bytes);
    return isAvatarHost(decoded) ? decoded : null;
  } catch {
    return null;
  }
}
