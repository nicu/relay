// Doc sources (docs/plans/doc-sources.md): `docs.add` lists a doc on an
// issue or epic (its web links, through `issueLinkAdd` and undo) or a
// project (`projectDocAdd`), then fetches it; `docs.remove` takes it off;
// `docs.refresh` fetches again. Each fetch goes through `context.outbound`
// (demo mode records it), is redacted and kept in the knowledge log once
// per version, and product knowledge's index then splits it into passages
// that ⌘K and `docs_search` find. Fetches happen only when asked: nothing
// reaches a doc's site in the background.

import { readFile } from 'node:fs/promises';
import { net } from 'electron';
import type { CommandParams } from '../../shared/commands';
import { topics } from '../../shared/data/topics';
import {
  allDocs,
  normalizeDocUrl,
  type DocScope,
} from '../../shared/docs/model';
import type { DocsFetched } from '../../shared/docs/reads';
import { redactUrl } from '../../shared/errors';
import type { AppContext } from '../core/context';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import { createDocRepository } from '../db/docs';
import { createKnowledgeRepository } from '../db/knowledge';
import { fetchDoc, type DocFetchDeps } from '../docs/fetch';
import { storeSnapshot } from '../docs/snapshots';
import type { JiraService } from './jira-connection';

const bytesOf = (fetched: unknown): Uint8Array | null => {
  if (fetched instanceof ArrayBuffer) return new Uint8Array(fetched);
  if (ArrayBuffer.isView(fetched))
    return new Uint8Array(
      fetched.buffer,
      fetched.byteOffset,
      fetched.byteLength,
    );
  if (typeof fetched === 'string') return new TextEncoder().encode(fetched);
  return null;
};

export function registerDocs(
  context: AppContext,
  {
    write,
    queries,
    jira,
    changed,
  }: {
    write: Write;
    queries: Queries;
    jira: JiraService;
    changed: (touched: ReturnType<typeof topics.knowledge>[]) => void;
  },
) {
  const { commands, outbound, errors, db } = context;
  const docs = createDocRepository(db);
  const log = createKnowledgeRepository(db);

  const fetchDeps: DocFetchDeps = {
    download: (url, request) => outbound.download(url, request),
    readFile: (path) => readFile(path, 'utf8'),
    attachment: async (id) => {
      const client = jira.client();
      if (!client || !net.isOnline()) return null;
      const bytes = bytesOf(
        await client.issueAttachments.getAttachmentContent({
          id,
          redirect: false,
        }),
      );
      return bytes && { filename: `Attachment ${id}`, bytes };
    },
  };

  /** Fetches each doc, keeps what's new, and indexes once if anything was. */
  const fetchAll = async (urls: readonly string[]): Promise<DocsFetched> => {
    const projectUrls = new Set(docs.projectDocs().map((one) => one.url));
    const out: DocsFetched['docs'] = [];
    let fresh = false;
    for (const url of new Set(urls)) {
      const outcome = await fetchDoc(
        url,
        { allowFiles: projectUrls.has(url) },
        fetchDeps,
      );
      fresh = storeSnapshot({ log, docs }, url, outcome, Date.now()) || fresh;
      const error = outcome.status === 'ok' ? null : outcome.error;
      if (outcome.status === 'failed') {
        errors.record({
          source: 'outbound',
          command: 'docs.refresh',
          message: `A doc couldn’t be fetched: ${error ?? 'no answer'}`,
          details: { url: redactUrl(url) },
          ref: `docs:${url}`,
        });
      } else if (outcome.status === 'ok') {
        errors.resolve(`docs:${url}`, 'succeeded');
      }
      out.push({ url, status: outcome.status, error });
    }
    changed([topics.knowledge()]);
    // A new version needs passages: the index runs once for all of them.
    if (fresh)
      void commands.run('knowledge.reindex', undefined).catch(() => undefined);
    return { docs: out };
  };

  /** The issue's or epic's own web link to this doc, as its details list it. */
  const linkOf = (key: string, url: string) => {
    const details = runQuery(queries, 'issueDetails', { key }).data;
    if (!details) throw new Error(`${key} isn’t stored.`);
    return details.links.find(
      (link) => link.source !== 'text' && normalizeDocUrl(link.url) === url,
    );
  };

  const urlOf = (typed: string) => {
    const url = normalizeDocUrl(typed);
    if (!url)
      throw new Error(
        'A doc is a web address, a file path or a Jira attachment.',
      );
    return url;
  };

  const add = (
    { url: typed, scope, title }: CommandParams<'docs.add'>,
    record: boolean,
  ) => {
    const url = urlOf(typed);
    const key = scope.key.trim().toUpperCase();
    if (scope.kind === 'project') {
      write('projectDocAdd', { project: key, url, title }, { record });
      return url;
    }
    if (!/^https?:/.test(url))
      throw new Error(
        'An issue’s or epic’s doc is a web address; a file can be a project’s doc.',
      );
    if (!linkOf(key, url))
      write('issueLinkAdd', { key, url, title }, { record });
    return url;
  };

  const remove = (url: string, scope: DocScope, record: boolean) => {
    const key = scope.key.trim().toUpperCase();
    if (scope.kind === 'project') {
      const doc = docs.projectDocs(key).find((one) => one.url === url);
      if (doc) write('projectDocRemove', { id: doc.id }, { record });
      return;
    }
    const link = linkOf(key, url);
    if (!link) return;
    if (link.source === 'jira')
      throw new Error(`It’s attached to ${key} in Jira: remove it there.`);
    write('issueLinkRemove', { key, id: link.id }, { record });
  };

  commands.handle('docs.add', async (params, origin) => {
    const url = add(params, !!origin.window);
    return fetchAll([url]);
  });

  commands.handle('docs.remove', ({ url, scope }, origin) =>
    remove(urlOf(url), scope, !!origin.window),
  );

  commands.handle('docs.refresh', async (params) => {
    if (params?.url) return fetchAll([urlOf(params.url)]);
    if (params?.key) {
      const seen = runQuery(queries, 'issueDocs', { key: params.key }).data;
      if (!seen) throw new Error(`${params.key} isn’t stored.`);
      return fetchAll(allDocs(seen).map((one) => one.url));
    }
    // Everything listed in Relay, and everything fetched before.
    return fetchAll([
      ...docs.projectDocs().map((one) => one.url),
      ...docs.snapshots().map((one) => one.url),
    ]);
  });

  return { docs, log };
}
