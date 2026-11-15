// An issue's web links, as the issue page lists them: links attached in Jira
// (`issue_remote_links`) and links the user added in the app
// (`issue_local_links`). Links in its description or comments aren't
// listed: out of their sentence they say nothing. Pure: the query passes
// the stored rows in.

import type { IssueWebLink } from '../../shared/data/models';

/** Longest title made from a URL (host and path) before it's cut. */
const TITLE_MAX = 80;

/** The URL if it's an absolute http(s) URL, normalised; else null. */
export function webUrl(input: string): URL | null {
  try {
    const url = new URL(input.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** `figma.com` for `https://www.figma.com/file/…`. */
export const linkHost = (url: URL) => url.hostname.replace(/^www\./i, '');

/** A title from the URL alone: host and path, without a trailing slash. */
export function urlTitle(url: URL) {
  const path = decodeSafely(url.pathname).replace(/\/+$/, '');
  const title = `${linkHost(url)}${path}`;
  return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1)}…` : title;
}

function decodeSafely(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Two spellings of one address share a key (case of the host, trailing slash). */
const urlKey = (url: URL) => url.href.replace(/\/+$/, '');

/**
 * The page's list: local links, then Jira's, each address once (the first
 * source wins).
 */
export function mergeLinks(sources: {
  local: { id: string; url: string; title: string }[];
  jira: { id: string; url: string; title: string }[];
}): IssueWebLink[] {
  const links = new Map<string, IssueWebLink>();
  const add = (
    url: URL | null,
    link: Omit<IssueWebLink, 'host' | 'url' | 'title'> & { title?: string },
  ) => {
    if (!url || links.has(urlKey(url))) return;
    links.set(urlKey(url), {
      ...link,
      url: url.href,
      title: link.title?.trim() || urlTitle(url),
      host: linkHost(url),
    });
  };
  for (const row of sources.local)
    add(webUrl(row.url), {
      id: `local:${row.id}`,
      title: row.title,
      source: 'local',
    });
  for (const row of sources.jira)
    add(webUrl(row.url), {
      id: `jira:${row.id}`,
      title: row.title,
      source: 'jira',
    });
  return [...links.values()];
}
