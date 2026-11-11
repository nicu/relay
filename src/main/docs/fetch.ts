// Fetching a doc (docs/plans/doc-sources.md › Engine): a public web page
// through `context.outbound` (demo mode records it and fetches nothing), a
// Markdown or text attachment through the Jira client, or a local file a
// project lists. Electron-free: everything it reaches is passed in.

import { looksLikeHtml, htmlToMarkdown } from '../../shared/docs/html';
import {
  docAddressKind,
  docTitleOf,
  type DocFetchStatus,
} from '../../shared/docs/model';
import type { Fetched } from '../outbound/outbound';
import { isLocalHost } from '../outbound/links';

/** Larger than any doc worth reading: a page this big is something else. */
export const MAX_DOC_BYTES = 4 * 1024 * 1024;
/** How long a fetch may take. */
const FETCH_MS = 20_000;

export type DocFetchOutcome =
  | { status: 'ok'; title: string; markdown: string }
  | {
      status: Exclude<DocFetchStatus, 'ok'>;
      error: string | null;
    };

export interface DocFetchDeps {
  /** `outbound.download`: null when demo mode recorded it instead. */
  download(
    url: string,
    request: {
      from: number;
      allowRedirect: (to: string) => boolean;
      signal: AbortSignal;
    },
  ): Promise<Fetched | null>;
  /** A local file's text (a project's doc only). */
  readFile(path: string): Promise<string>;
  /** A Jira attachment's name and bytes; null when Jira can't be reached. */
  attachment(
    id: string,
  ): Promise<{ filename: string; bytes: Uint8Array } | null>;
}

/** A web address Relay may fetch: http(s), no credentials, no host on this machine or network. */
export function fetchableWeb(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password &&
      !isLocalHost(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/** A body's bytes, at most `MAX_DOC_BYTES`; null past it. */
async function bytesOf(
  body: AsyncIterable<Uint8Array>,
): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > MAX_DOC_BYTES) return null;
    chunks.push(chunk);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/** Text from bytes: UTF-8, or not text at all (a NUL in it). */
function textOf(bytes: Uint8Array): string | null {
  const text = new TextDecoder('utf-8').decode(bytes);
  return text.includes('\u0000') ? null : text;
}

/** A body read as a doc: HTML reduced to Markdown, anything else as written. */
export function readBody(
  text: string,
  url: string,
  name = docTitleOf(url),
): DocFetchOutcome {
  if (looksLikeHtml(text)) {
    const page = htmlToMarkdown(text, url);
    if (page.signIn)
      return {
        status: 'unsupported',
        error: 'It asks to sign in: Relay reads public pages only.',
      };
    if (!page.markdown)
      return { status: 'unsupported', error: 'No readable text on the page.' };
    return { status: 'ok', title: page.title || name, markdown: page.markdown };
  }
  const markdown = text.trim();
  if (!markdown) return { status: 'unsupported', error: 'It’s empty.' };
  const heading = /^#{1,6}[ \t]+(.+)$/m.exec(markdown)?.[1]?.trim();
  return { status: 'ok', title: heading || name, markdown };
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Fetches one doc. `allowFiles`: a local file may be read (a project's
 * doc, which the user added in Relay); never one Jira's text or links name.
 */
export async function fetchDoc(
  url: string,
  { allowFiles }: { allowFiles: boolean },
  deps: DocFetchDeps,
): Promise<DocFetchOutcome> {
  const kind = docAddressKind(url);
  try {
    switch (kind) {
      case 'unsupported':
        return {
          status: 'unsupported',
          error:
            'Relay reads web pages, Markdown and text; not this kind of file.',
        };
      case 'attachment': {
        const id = url.slice('jira-attachment:'.length);
        const file = await deps.attachment(id);
        if (!file) return { status: 'failed', error: 'Jira can’t be reached.' };
        if (file.bytes.byteLength > MAX_DOC_BYTES)
          return { status: 'unsupported', error: 'The file is too large.' };
        const text = textOf(file.bytes);
        if (text === null)
          return { status: 'unsupported', error: 'The file isn’t text.' };
        return readBody(text, url, file.filename);
      }
      case 'file': {
        if (!allowFiles)
          return {
            status: 'unsupported',
            error: 'Local files are read only as a project’s docs.',
          };
        const text = await deps.readFile(decodeURI(new URL(url).pathname));
        if (text.length > MAX_DOC_BYTES)
          return { status: 'unsupported', error: 'The file is too large.' };
        return readBody(text, url);
      }
      case 'web': {
        if (!fetchableWeb(url))
          return {
            status: 'unsupported',
            error: 'Relay doesn’t fetch addresses on this computer or network.',
          };
        const response = await deps.download(url, {
          from: 0,
          allowRedirect: fetchableWeb,
          signal: AbortSignal.timeout(FETCH_MS),
        });
        if (!response) return { status: 'recorded', error: null };
        if (response.status < 200 || response.status >= 300)
          return {
            status: 'failed',
            error: `The site answered ${response.status}.`,
          };
        const bytes = await bytesOf(response.body);
        if (!bytes)
          return { status: 'unsupported', error: 'The page is too large.' };
        const text = textOf(bytes);
        if (text === null)
          return { status: 'unsupported', error: 'The page isn’t text.' };
        return readBody(text, url);
      }
    }
  } catch (error) {
    return { status: 'failed', error: messageOf(error) };
  }
}
