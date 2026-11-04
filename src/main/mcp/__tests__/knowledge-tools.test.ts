// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
} from '../../../test/knowledge/fixture';
import { createKnowledgeMutations } from '../../data/knowledge-mutations';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import type { Mutations } from '../../data/mutations';
import type { Queries } from '../../data/queries';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createMcpToolset } from '../tools';
import { compact } from '../tools/knowledge';
import { data, READER, WRITER } from './harness';

const NOW = Date.parse('2026-11-04T10:00:00Z');

/** The knowledge tools over the fixture, indexed on the real schema. */
function setup(askFirst = false) {
  const db = testDatabase();
  const repository = createKnowledgeRepository(db);
  const indexer = createKnowledgeIndexer({
    repository,
    extractors: FIXTURE_EXTRACTORS,
    now: () => NOW,
  });
  repository.appendItems(FIXTURE_ITEMS, NOW);
  indexer.run();
  const mutations = createKnowledgeMutations({
    repository,
    reindex: () => void indexer.run(),
    now: () => NOW,
    me: () => 'acc-sofia',
    newId: () => 'correction-1',
  }) as unknown as Mutations;
  const toolset = createMcpToolset({
    queries: createKnowledgeQueries({
      repository,
      now: () => NOW,
    }) as unknown as Queries,
    mutations,
    commands: { run: async () => undefined } as never,
    stores: {
      get: () => ({ mcpMode: 'read-write', mcpAskBeforeWrite: askFirst }),
    } as never,
    sync: {
      read: async () => undefined,
      refresh: async () => undefined,
      status: () => [],
      changed: () => undefined,
    } as never,
    requests: createMcpRequestRepository(db, { now: () => NOW }),
    now: () => NOW,
    newId: () => 'request-1',
  });
  const call = (
    name: string,
    args: Record<string, unknown> = {},
    caller = WRITER,
  ) =>
    toolset
      .tools()
      .find((tool) => tool.name === name)!
      .run(args, caller);
  return { call, repository };
}

describe('the knowledge tools', () => {
  it('answer a question with its citations, compact', async () => {
    const { call } = setup();
    const answer = data(
      await call(
        'knowledge_ask',
        { question: 'How much does travel protection cost?' },
        READER,
      ),
    );
    expect(answer.result).toBe('answered');
    expect(answer.lead).toEqual([
      {
        text: '“Travel protection must cost 4% of the booking.” (TRV-52, Done, in 2.2.0).',
        cites: [2],
      },
      {
        text: 'Code: calls sendPaymentReceipt() (TravelProtectionService.ts:3).',
        cites: [1],
      },
    ]);
    const cited = (
      answer.groups as unknown as { items: Record<string, unknown>[] }[]
    ).flatMap((group) => group.items);
    expect(cited.find((one) => one.n === 2)).toMatchObject({
      quote: 'Travel protection must cost 4% of the booking.',
      source: {
        kind: 'issue',
        label: 'TRV-52 · Acceptance criteria',
        issueKey: 'TRV-52',
      },
    });
    expect(cited.every((one) => !('highlight' in one))).toBe(true);
  });

  it('read concepts by id or name, and say which they don’t know', async () => {
    const { call } = setup();
    const concepts = data(await call('knowledge_concepts', {}, READER))
      .concepts as unknown as { id: string }[];
    expect(concepts.map((one) => one.id)).toEqual([
      'concept:3ds',
      'concept:travel-protection',
    ]);
    const page = data(
      await call('knowledge_concept', { id: 'Travel protection' }, READER),
    );
    expect(page.concept).toMatchObject({ id: 'concept:travel-protection' });
    expect(
      data(
        await call(
          'knowledge_history',
          { id: 'concept:travel-protection' },
          READER,
        ),
      ).groups,
    ).toBeDefined();
    expect(
      await call('knowledge_concept', { id: 'Teleportation' }, READER),
    ).toEqual({
      ok: false,
      error: 'No concept Teleportation. knowledge_concepts lists them.',
    });
    expect(data(await call('knowledge_conflicts', {}, READER))).toEqual({
      conflicts: [],
    });
  });

  it('open evidence an answer cites, and say when it’s gone', async () => {
    const { call } = setup();
    const page = data(
      await call(
        'knowledge_concept',
        { id: 'concept:travel-protection' },
        READER,
      ),
    ) as unknown as {
      now: { statements?: { id: string }[] }[];
    };
    const id = page.now[0].statements![0].id;
    expect(
      data(await call('knowledge_evidence', { id }, READER)).statement,
    ).toMatchObject({ id });
    expect(
      (await call('knowledge_evidence', { id: 'statement:gone' }, READER)).ok,
    ).toBe(false);
  });

  it('record an answer through a correction, for writers only', async () => {
    const { call, repository } = setup();
    const args = {
      question: 'Is travel protection sold in Canada?',
      text: 'Not until the insurer is licensed there.',
      concepts: ['Travel protection'],
      source: 'Sofia confirmed in Teams, Nov 4',
      status: 'rejected',
    };
    expect((await call('knowledge_record_answer', args, READER)).ok).toBe(
      false,
    );
    expect(data(await call('knowledge_record_answer', args))).toMatchObject({
      status: 'done',
    });
    expect(repository.corrections()).toEqual([
      {
        id: 'correction-1',
        at: NOW,
        by: 'acc-sofia',
        body: {
          kind: 'answer',
          ...args,
          concepts: ['concept:travel-protection'],
        },
      },
    ]);
    const answer = data(
      await call(
        'knowledge_ask',
        { question: 'Is travel protection sold in Canada?' },
        READER,
      ),
    );
    expect(answer.groups).toContainEqual(
      expect.objectContaining({
        group: 'recorded',
        items: [
          expect.objectContaining({
            quote: args.text,
            source: { kind: 'recorded', label: args.source },
          }),
        ],
      }),
    );
  });

  it('ask first when approval is on', async () => {
    const { call, repository } = setup(true);
    const result = data(
      await call('knowledge_record_answer', {
        question: 'Q?',
        text: 'A.',
        concepts: ['concept:3ds'],
        source: 'Liam',
        status: 'shipped',
      }),
    );
    expect(result).toMatchObject({ status: 'pending', requestId: 'request-1' });
    expect(repository.corrections()).toEqual([]);
  });
});

describe('compact views', () => {
  it('drop highlights, empty lists and absent values, and keep the rest', () => {
    expect(
      compact({
        a: 1,
        highlight: [[0, 1]],
        b: [],
        c: null,
        d: [{ e: 'x', highlight: [] }],
      }),
    ).toEqual({
      a: 1,
      d: [{ e: 'x' }],
    });
  });
});
