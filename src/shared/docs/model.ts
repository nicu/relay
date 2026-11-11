// Doc sources (docs/plans/doc-sources.md): the documentation a project, an
// epic or an issue lists, and what an issue sees of it. Pure, so main, MCP,
// the renderer and tests resolve docs the same way.

import type { IssueDetails } from '../data/issue-models';
import type { Attachment, IssueWebLink } from '../data/models';
import { issueTypeKind } from '../workflow';

/** Where a doc is listed: on an issue, on an epic (its issues see it), on a project (all its issues do). */
export type DocScopeKind = 'issue' | 'epic' | 'project';

export interface DocScope {
  kind: DocScopeKind;
  /** The issue's or epic's key, or the project's. */
  key: string;
}

/**
 * How a doc came to be listed: attached in Jira (a remote link), added in
 * Relay (a local web link), a project's doc (Relay only), or a Markdown or
 * text file attached in Jira.
 */
export type DocOrigin = 'jira' | 'local' | 'project' | 'attachment';

/** Where a doc's latest fetch left it. */
export type DocFetchStatus =
  /** Fetched: a snapshot is in the knowledge log. */
  | 'ok'
  /** The fetch failed (offline, refused, not found): `error` says why. */
  | 'failed'
  /** Not something Relay reads (a PDF, an image, a sign-in page). */
  | 'unsupported'
  /** Demo mode: nothing was fetched, the request was recorded. */
  | 'recorded';

/** A doc's last fetch, and its snapshot when there is one. */
export interface DocSnapshotInfo {
  url: string;
  status: DocFetchStatus;
  /** When it was last tried (epoch ms). */
  triedAt: number;
  /** Why it failed or isn't read. */
  error: string | null;
  /** The latest snapshot's title and when it was taken; null: none yet. */
  title: string | null;
  fetchedAt: number | null;
  /** How many different versions were kept. */
  versions: number;
}

/** A project's doc, as stored (Relay only). */
export interface ProjectDoc {
  id: string;
  project: string;
  url: string;
  title: string;
  createdAt: number;
}

/** A doc an issue sees, with where it's listed and its snapshot. */
export interface ResolvedDoc {
  /** The doc's id: its normalised address (`docs_read`'s `docId`). */
  url: string;
  title: string;
  host: string;
  origin: DocOrigin;
  scope: DocScope;
  /** The web link's id (`jira:…`, `local:…`), the project doc's, or the attachment's. */
  linkId: string;
  snapshot: DocSnapshotInfo | null;
}

/** What an issue sees: its own docs, those it inherits, and links in its text that could be docs. */
export interface IssueDocs {
  key: string;
  attached: ResolvedDoc[];
  inherited: ResolvedDoc[];
  /** Links found in its description or comments, not docs yet: one click attaches them. */
  found: { url: string; title: string; host: string }[];
}

/** File types a doc is read from; anything else is unsupported. */
const TEXT_FILE = /\.(?:md|mdx|markdown|txt|text|html?)$/i;
const UNSUPPORTED_FILE =
  /\.(?:pdf|docx?|pptx?|xlsx?|odt|rtf|png|jpe?g|gif|webp|svg|zip|mp4|mov)$/i;

/** A Jira attachment as a doc's address. */
export const attachmentDocUrl = (id: string) => `jira-attachment:${id}`;

/** A Markdown or text attachment: read as a doc. */
export function isTextAttachment(attachment: Attachment): boolean {
  return (
    /^text\/(?:markdown|x-markdown|plain)$/i.test(attachment.mimeType) ||
    /\.(?:md|markdown|txt)$/i.test(attachment.filename)
  );
}

/**
 * A doc's id from what was typed or linked: a web address (fragment
 * dropped, host lower case), a local file (`file:///…`, or an absolute
 * path), or a Jira attachment (`jira-attachment:<id>`). Null when it's none
 * of those.
 */
export function normalizeDocUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  if (/^jira-attachment:\d+$/.test(text)) return text;
  if (text.startsWith('/') && !text.startsWith('//')) {
    return `file://${encodeURI(text)}`;
  }
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol === 'file:') return url.href;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  url.hash = '';
  return url.href;
}

/** What a doc's address is read as, before anything is fetched. */
export type DocAddressKind = 'web' | 'file' | 'attachment' | 'unsupported';

export function docAddressKind(url: string): DocAddressKind {
  if (url.startsWith('jira-attachment:')) return 'attachment';
  const path = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return '';
    }
  })();
  if (UNSUPPORTED_FILE.test(path)) return 'unsupported';
  if (url.startsWith('file:')) {
    return TEXT_FILE.test(path) ? 'file' : 'unsupported';
  }
  return /^https?:/.test(url) ? 'web' : 'unsupported';
}

/** The host as a row shows it (`docs.example.com`), the file's name, or the attachment. */
export function docHost(url: string): string {
  if (url.startsWith('jira-attachment:')) return 'Jira attachment';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') return 'Local file';
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** The title a doc gets before it's fetched: the last part of its path, else its host. */
export function docTitleOf(url: string): string {
  try {
    const parsed = new URL(url);
    const last = decodeURIComponent(
      parsed.pathname.split('/').filter(Boolean).pop() ?? '',
    );
    return last || parsed.hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}

/** The knowledge log's item id of a doc's snapshots. */
export const docItemId = (url: string) => `doc:${url}`;

/** A doc's url from a knowledge item id, or null for any other item. */
export const docUrlOfItem = (itemId: string) =>
  itemId.startsWith('doc:') ? itemId.slice('doc:'.length) : null;

/** What `resolveDocs` reads about an issue. */
export interface DocsInput {
  issue: {
    key: string;
    projectKey: string;
    /** Its epic's key, when it has one. */
    epicKey?: string;
    /** It is an epic itself: its docs are its issues' too. */
    isEpic: boolean;
  };
  /** The issue's web links (Jira's, Relay's, and those found in its text). */
  links: readonly IssueWebLink[];
  attachments: readonly Attachment[];
  /** The epic's web links; empty without one. */
  epicLinks: readonly IssueWebLink[];
  projectDocs: readonly ProjectDoc[];
  snapshots: readonly DocSnapshotInfo[];
}

/**
 * The docs an issue sees (docs/plans/doc-sources.md › Rules): its own (web
 * links attached in Jira or added in Relay, and Markdown or text
 * attachments), its epic's, then its project's. A doc listed at several
 * levels shows once, at the nearest. Links found in its text that aren't
 * docs yet are `found`.
 */
export function resolveDocs(input: DocsInput): IssueDocs {
  const { issue } = input;
  const snapshots = new Map(input.snapshots.map((one) => [one.url, one]));
  const seen = new Set<string>();
  const doc = (
    rawUrl: string,
    title: string,
    origin: DocOrigin,
    scope: DocScope,
    linkId: string,
  ): ResolvedDoc[] => {
    const url = normalizeDocUrl(rawUrl);
    if (!url || seen.has(url)) return [];
    seen.add(url);
    return [
      {
        url,
        title: title.trim() || docTitleOf(url),
        host: docHost(url),
        origin,
        scope,
        linkId,
        snapshot: snapshots.get(url) ?? null,
      },
    ];
  };
  const linkDocs = (links: readonly IssueWebLink[], scope: DocScope) =>
    links.flatMap((link) =>
      link.source === 'text'
        ? []
        : doc(link.url, link.title, link.source, scope, link.id),
    );

  const own: DocScope = {
    kind: issue.isEpic ? 'epic' : 'issue',
    key: issue.key,
  };
  const attached = [
    ...linkDocs(input.links, own),
    ...input.attachments
      .filter(isTextAttachment)
      .flatMap((one) =>
        doc(attachmentDocUrl(one.id), one.filename, 'attachment', own, one.id),
      ),
  ];
  const inherited = [
    ...(issue.epicKey && !issue.isEpic
      ? linkDocs(input.epicLinks, { kind: 'epic', key: issue.epicKey })
      : []),
    ...input.projectDocs
      .filter((one) => one.project === issue.projectKey)
      .flatMap((one) =>
        doc(
          one.url,
          one.title,
          'project',
          { kind: 'project', key: one.project },
          one.id,
        ),
      ),
  ];
  const found = input.links.flatMap((link) => {
    const url = normalizeDocUrl(link.url);
    if (link.source !== 'text' || !url || seen.has(url)) return [];
    seen.add(url);
    return [{ url, title: link.title || docTitleOf(url), host: docHost(url) }];
  });
  return { key: issue.key, attached, inherited, found };
}

/** Every doc an issue sees, nearest first. */
export const allDocs = (docs: IssueDocs) => [
  ...docs.attached,
  ...docs.inherited,
];

/** How a scope reads in a row: `This issue`, `Epic NW-100`, `Project NW`. */
export function scopeLabel(scope: DocScope, own: string): string {
  if (scope.key === own)
    return scope.kind === 'epic' ? 'This epic' : 'This issue';
  return scope.kind === 'project'
    ? `Project ${scope.key}`
    : `Epic ${scope.key}`;
}

/**
 * The docs an issue sees, from its details as stored, its epic's (null
 * without one, or not stored yet) and the project docs and fetches.
 */
export function issueDocsOf(
  details: IssueDetails,
  epic: IssueDetails | null,
  sources: {
    projectDocs: readonly ProjectDoc[];
    snapshots: readonly DocSnapshotInfo[];
  },
): IssueDocs {
  const { issue } = details;
  return resolveDocs({
    issue: {
      key: issue.key,
      projectKey: issue.projectKey,
      epicKey: issue.epic?.key,
      isEpic: issueTypeKind(issue.type) === 'epic',
    },
    links: details.links,
    attachments: details.attachments,
    epicLinks: epic?.links ?? [],
    projectDocs: sources.projectDocs,
    snapshots: sources.snapshots,
  });
}
