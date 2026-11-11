// @vitest-environment node
// Doc sources end to end, nothing faked but the network: a fetch through a
// stand-in for `outbound.download`, the snapshot into the knowledge log,
// the index run, and the reads MCP and the rail use.
import { describe, expect, it, vi } from 'vitest';
import { normalizeDocUrl } from '../../../shared/docs/model';
import { TEXT_EXTRACTORS } from '../../../shared/knowledge/extractors';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { createDocMutations } from '../../data/doc-mutations';
import { createDocQueries } from '../../data/doc-queries';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import { createDocRepository } from '../../db/docs';
import { createKnowledgeRepository } from '../../db/knowledge';
import { seedDocs } from '../../demo/docs';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import type { Fetched } from '../../outbound/outbound';
import { fetchDoc, type DocFetchDeps } from '../fetch';
import { storeSnapshot } from '../snapshots';

const NOW = Date.parse('2026-11-10T09:00:00Z');
const URL_ = 'https://docs.example.com/supplier-portal';

const page = (html: string, status = 200): Fetched => ({
  status,
  body: (async function* () {
    yield new TextEncoder().encode(html);
  })(),
});

const SPEC = `<html><head><title>Supplier portal spec</title></head><body>
<nav>Home</nav>
<main><h1>Supplier portal</h1>
<h2>Rollout</h2><p>Behind the supplier-portal-v3 flag, first for five suppliers.</p>
<h2>Secrets</h2><p>api_key = sk-live-abcdefghijklmnopqrstuvwx</p>
</main></body></html>`;

function setup(download: DocFetchDeps['download']) {
  const db = testDatabase();
  const log = createKnowledgeRepository(db, testKnowledgeIndex());
  const docs = createDocRepository(db);
  const deps: DocFetchDeps = {
    download,
    readFile: vi.fn(async () => '# Local notes\n\nA file.'),
    attachment: vi.fn(async () => ({
      filename: 'runbook.md',
      bytes: new TextEncoder().encode(
        '# Runbook\n\n## Restart\n\nRestart the importer.',
      ),
    })),
  };
  const index = () =>
    createKnowledgeIndexer({
      repository: log,
      extractors: TEXT_EXTRACTORS,
      now: () => NOW,
    }).run();
  const knowledge = createKnowledgeQueries({ repository: log });
  const reads = createDocQueries({ docs, log, details: () => null });
  return { db, log, docs, deps, index, knowledge, reads };
}

describe('fetching a doc', () => {
  it('reads a public page as Markdown, never a host on this machine or network', async () => {
    const download = vi.fn(async () => page(SPEC));
    const { deps } = setup(download);
    const outcome = await fetchDoc(URL_, { allowFiles: false }, deps);
    expect(outcome).toMatchObject({
      status: 'ok',
      title: 'Supplier portal spec',
    });
    expect(download).toHaveBeenCalledTimes(1);
    const allowRedirect = (download.mock.calls[0] as unknown[])[1] as {
      allowRedirect: (to: string) => boolean;
    };
    expect(allowRedirect.allowRedirect('https://docs.example.com/v2')).toBe(
      true,
    );
    expect(allowRedirect.allowRedirect('http://169.254.169.254/latest')).toBe(
      false,
    );
    expect(allowRedirect.allowRedirect('file:///etc/passwd')).toBe(false);

    const local = await fetchDoc(
      'http://192.168.1.10/wiki',
      { allowFiles: false },
      deps,
    );
    expect(local.status).toBe('unsupported');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('says why it didn’t: an error status, a sign-in page, a PDF, demo mode', async () => {
    const answer = vi.fn<DocFetchDeps['download']>();
    const { deps } = setup(answer);
    answer.mockResolvedValueOnce(page('Not found', 404));
    expect(await fetchDoc(URL_, { allowFiles: false }, deps)).toEqual({
      status: 'failed',
      error: 'The site answered 404.',
    });
    answer.mockResolvedValueOnce(
      page('<html><body><form><input type="password"></form></body></html>'),
    );
    expect((await fetchDoc(URL_, { allowFiles: false }, deps)).status).toBe(
      'unsupported',
    );
    expect(
      (await fetchDoc(`${URL_}/spec.pdf`, { allowFiles: false }, deps)).status,
    ).toBe('unsupported');
    // Demo mode: outbound records the request and fetches nothing.
    answer.mockResolvedValueOnce(null);
    expect(await fetchDoc(URL_, { allowFiles: false }, deps)).toEqual({
      status: 'recorded',
      error: null,
    });
  });

  it('reads a local file only as a project’s doc, and a text attachment through Jira', async () => {
    const { deps } = setup(vi.fn());
    const file = normalizeDocUrl('/Users/ana/notes.md')!;
    expect((await fetchDoc(file, { allowFiles: false }, deps)).status).toBe(
      'unsupported',
    );
    expect(deps.readFile).not.toHaveBeenCalled();
    expect(await fetchDoc(file, { allowFiles: true }, deps)).toMatchObject({
      status: 'ok',
      title: 'Local notes',
    });
    expect(deps.readFile).toHaveBeenCalledWith('/Users/ana/notes.md');
    expect(
      await fetchDoc('jira-attachment:10042', { allowFiles: false }, deps),
    ).toMatchObject({ status: 'ok', title: 'Runbook' });
  });
});

describe('a doc’s snapshots', () => {
  it('keeps each version once, redacted, and records every fetch', async () => {
    const { deps, log, docs } = setup(async () => page(SPEC));
    const outcome = await fetchDoc(URL_, { allowFiles: false }, deps);
    expect(storeSnapshot({ log, docs }, URL_, outcome, NOW)).toBe(true);
    // The same text again: no new version, only the fetch's time.
    expect(storeSnapshot({ log, docs }, URL_, outcome, NOW + 1000)).toBe(false);
    const versions = log.itemVersions(`doc:${URL_}`);
    expect(versions).toHaveLength(1);
    const item = versions[0].item;
    expect(item.kind === 'doc.page' && item.content.text).not.toContain(
      'sk-live',
    );
    expect(docs.snapshots()).toEqual([
      {
        url: URL_,
        status: 'ok',
        triedAt: NOW + 1000,
        error: null,
        title: 'Supplier portal spec',
        fetchedAt: NOW,
        versions: 1,
      },
    ]);
    // A failed refresh keeps the snapshot it had.
    storeSnapshot(
      { log, docs },
      URL_,
      { status: 'failed', error: 'offline' },
      NOW + 2000,
    );
    expect(docs.snapshots()[0]).toMatchObject({
      status: 'failed',
      error: 'offline',
      fetchedAt: NOW,
    });
  });

  it('splits snapshots by heading into passages search finds, offline, and reads one by section', async () => {
    const { deps, log, docs, index, knowledge, reads } = setup(async () =>
      page(SPEC),
    );
    storeSnapshot(
      { log, docs },
      URL_,
      await fetchDoc(URL_, { allowFiles: false }, deps),
      NOW,
    );
    index();

    const hits = knowledge.knowledgeDocSearch({
      text: 'five suppliers flag',
    }).data;
    expect(hits[0]).toMatchObject({
      docId: URL_,
      title: 'Supplier portal spec',
      headingPath: ['Rollout'],
      section: 'rollout',
      fetchedAt: NOW,
    });
    // Only the docs asked for.
    expect(
      knowledge.knowledgeDocSearch({
        text: 'suppliers',
        docIds: ['https://elsewhere.example/'],
      }).data,
    ).toEqual([]);
    // ⌘K's search finds it too, as a doc that opens its page.
    const found = knowledge.knowledgeSearch({ text: 'five suppliers' }).data
      .hits;
    expect(found[0].source).toMatchObject({ kind: 'doc', url: URL_ });

    const section = reads.docRead({ docId: URL_, section: 'Rollout' }).data!;
    expect(section.text).toBe(
      '## Rollout\n\nBehind the supplier-portal-v3 flag, first for five suppliers.',
    );
    expect(section.outline.map((one) => one.text)).toEqual([
      'Supplier portal',
      'Rollout',
      'Secrets',
    ]);
    expect(reads.docRead({ docId: 'https://never.example/' }).data).toBeNull();
  });
});

describe('project docs', () => {
  it('adds and removes a project’s doc, each undoable', () => {
    const { db } = setup(vi.fn());
    const docs = createDocRepository(db);
    const mutations = createDocMutations({
      docs,
      newId: () => 'd1',
      now: () => NOW,
    });
    const plan = mutations.projectDocAdd.undoable!({
      project: 'nw',
      url: 'docs.example.com/handbook#reviews',
    })!;
    const revert = plan.capture();
    plan.apply();
    expect(docs.projectDocs('NW')).toEqual([
      {
        id: 'd1',
        project: 'NW',
        url: 'https://docs.example.com/handbook',
        title: 'handbook',
        createdAt: NOW,
      },
    ]);
    // Already listed: nothing to do, nothing on the undo stack.
    expect(
      mutations.projectDocAdd.undoable!({
        project: 'NW',
        url: 'https://docs.example.com/handbook',
      }),
    ).toBeNull();
    revert();
    expect(docs.projectDocs('NW')).toEqual([]);
  });
});

describe('the demo’s docs', () => {
  it('are searchable without fetching anything', () => {
    const { log, docs, index, knowledge, reads } = setup(vi.fn());
    seedDocs({ docs, log }, NOW);
    index();
    expect(reads.docSources({ project: 'NW' }).data.projectDocs).toHaveLength(
      1,
    );
    const hits = knowledge.knowledgeDocSearch({
      text: 'unknown currency',
    }).data;
    expect(hits[0]).toMatchObject({
      title: 'Price list CSV format',
      headingPath: ['Currencies'],
    });
  });
});
