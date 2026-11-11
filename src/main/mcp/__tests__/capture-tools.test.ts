// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { TEXT_EXTRACTORS } from '../../../shared/knowledge/extractors';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { knowledgeItem } from '../../capture/commands';
import { createCaptureQueries } from '../../data/capture-queries';
import { makeCapture } from '../../data/capture-mutations';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import type { Mutations } from '../../data/mutations';
import type { Queries } from '../../data/queries';
import { createCaptureRepository } from '../../db/captures';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createMcpToolset } from '../tools';
import { READER } from './harness';

const NOW = Date.parse('2026-11-04T10:00:00Z');

const CHAT = `[10:02] Tom Becker: Lead time shows 0 days for suppliers who never set it (NW-121)
[10:04] Priya Nair: Show "Not set" and keep them out of the average`;

/** The capture tools, and knowledge search, over captures on the real schema. */
function setup() {
  const db = testDatabase();
  const captures = createCaptureRepository(db);
  const chat = makeCapture({ id: 'cap-chat', text: CHAT }, undefined, NOW)!;
  const email = makeCapture(
    {
      id: 'cap-mail',
      eml: 'From: Dana <dana@finance.example>\nSubject: Invoices\n\nTotals off by a cent.',
      issueKey: 'NW-221',
    },
    undefined,
    NOW + 1,
  )!;
  captures.put(chat);
  captures.put(email);
  // Saved to knowledge, then indexed as the worker does.
  const repository = createKnowledgeRepository(db, testKnowledgeIndex());
  repository.appendItems([knowledgeItem(chat)], NOW);
  createKnowledgeIndexer({
    repository,
    extractors: { items: TEXT_EXTRACTORS.items },
    now: () => NOW,
  }).run();
  const toolset = createMcpToolset({
    queries: {
      ...createCaptureQueries({ captures }),
      ...createKnowledgeQueries({ repository }),
    } as unknown as Queries,
    mutations: {} as Mutations,
    commands: { run: async () => undefined } as never,
    stores: {
      get: () => ({ mcpMode: 'read', mcpAskBeforeWrite: false }),
    } as never,
    sync: {
      read: async () => undefined,
      refresh: async () => undefined,
      status: () => [],
      changed: () => undefined,
    } as never,
    requests: createMcpRequestRepository(db, { now: () => NOW }),
    now: () => NOW,
  });
  return (name: string, args: Record<string, unknown> = {}) =>
    toolset
      .tools()
      .find((tool) => tool.name === name)!
      .run(args, READER);
}

describe('the capture tools', () => {
  it('list captures newest first, and those linked to an issue', async () => {
    const call = setup();
    const all = await call('capture_list');
    expect(all).toMatchObject({
      ok: true,
      data: {
        count: 2,
        captures: [
          {
            id: 'cap-mail',
            source: 'email',
            title: 'Invoices',
            issueKey: 'NW-221',
          },
          {
            id: 'cap-chat',
            source: 'chat',
            who: 'Tom Becker, Priya Nair',
            keys: ['NW-121'],
          },
        ],
      },
    });
    expect(await call('capture_list', { issueKey: 'nw-221' })).toMatchObject({
      data: { count: 1, captures: [{ id: 'cap-mail' }] },
    });
  });

  it('read one in full, as a skill reads it', async () => {
    const call = setup();
    const result = await call('capture_get', { id: 'cap-chat' });
    expect(result).toMatchObject({
      ok: true,
      data: {
        id: 'cap-chat',
        source: 'chat',
        meta: {
          speakers: ['Tom Becker', 'Priya Nair'],
          lines: [{ who: 'Tom Becker', at: '10:02' }, { who: 'Priya Nair' }],
        },
        keys: ['NW-121'],
        attribution: expect.stringMatching(
          /^From Chat · Tom Becker, Priya Nair · /,
        ),
        prompt: expect.stringContaining('Issues named: NW-121'),
        actions: [],
      },
    });
    expect(await call('capture_get', { id: 'gone' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('No capture gone'),
    });
  });

  it('are found by knowledge search once saved to knowledge', async () => {
    const call = setup();
    const found = await call('knowledge_search', { text: 'average lead time' });
    expect(found).toMatchObject({ ok: true });
    const hits = (
      found as {
        data: { hits: { source: { kind: string; captureId?: string } }[] };
      }
    ).data.hits;
    expect(hits[0].source).toMatchObject({
      kind: 'capture',
      captureId: 'cap-chat',
    });
  });
});
