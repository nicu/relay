// An issue's web links, as the issue page lists them: links attached in Jira
// (`issue_remote_links`), links the user added in the app
// (`issue_local_links`), and http(s) links found in its description and
// comments. Pure: the query passes the stored rows and text in.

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

/** `[text](url)`; the text may hold escaped characters (`\]`). */
const MARKDOWN_LINK = /\[((?:\\.|[^\]\\])*)\]\((https?:\/\/[^\s)]+)\)/gi;
/** A bare URL in running text. */
const BARE_URL = /https?:\/\/[^\s<>()[\]"'`]+/gi;
/** Punctuation that ends a sentence rather than the URL. */
const TRAILING = /[.,;:!?*_~]+$/;

/**
 * http(s) links in Markdown, in order, without hosts in `skipHosts` (the
 * Jira site, Atlassian's media store). Titled by the link's text, else by
 * the URL.
 */
export function textLinks(
  markdown: string[],
  skipHosts: string[],
): { url: URL; title?: string }[] {
  const skip = new Set(skipHosts.map((host) => host.toLowerCase()));
  const found: { url: URL; title?: string }[] = [];
  const add = (href: string, label?: string) => {
    const url = webUrl(href);
    if (!url || skip.has(url.hostname.toLowerCase())) return;
    const title = label?.replace(/\\(.)/g, '$1').trim();
    // Smart links come out as `[url](url)`: no title of their own.
    found.push({
      url,
      title: title && webUrl(title)?.href !== url.href ? title : undefined,
    });
  };
  for (const text of markdown) {
    const rest = text.replace(MARKDOWN_LINK, (_, label: string, href) => {
      add(href as string, label);
      return ' ';
    });
    for (const match of rest.matchAll(BARE_URL)) {
      add(match[0].replace(TRAILING, ''));
    }
  }
  return found;
}

/**
 * The page's list: local links, then Jira's, then those found in text, each
 * address once (the first source wins).
 */
export function mergeLinks(sources: {
  local: { id: string; url: string; title: string }[];
  jira: { id: string; url: string; title: string }[];
  text: { url: URL; title?: string }[];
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
  for (const link of sources.text)
    add(link.url, {
      id: `text:${link.url.href}`,
      title: link.title,
      source: 'text',
    });
  return [...links.values()];
}
