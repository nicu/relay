// @vitest-environment node
// The whole pipeline on the demo's data, nothing faked: a real repository
// read by the git source, the demo's Jira items, the extractors, the index
// and the queries.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { knowledgeHash, project } from '../../../shared/knowledge/project';
import type { SourceItem } from '../../../shared/knowledge/types';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createSyncStateRepository } from '../../db/sync-state';
import {
  demoKnowledgeItems,
  seedKnowledgeRepository,
} from '../../demo/knowledge';
import { loadExtractors } from '../extractors';
import { createKnowledgeIndexer } from '../indexer';
import { createGitKnowledgeSource } from '../sources/git';

const NOW = Date.parse('2026-11-04T09:00:00Z');
let dir: string;
let items: SourceItem[];
let queries: ReturnType<typeof createKnowledgeQueries>;
let log: ReturnType<typeof createKnowledgeRepository>;
const DAY = 86_400_000;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-knowledge-'));
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'alex@northwind.example');
  git('config', 'user.name', 'Alex Morgan');
  writeFileSync(path.join(dir, 'CHANGES.md'), 'Initial\n');
  git('add', '.');
  git('commit', '-q', '-m', 'Initial commit');
  expect(seedKnowledgeRepository(dir, NOW)).toBe(true);

  const db = testDatabase();
  log = createKnowledgeRepository(db, testKnowledgeIndex());
  log.appendItems(demoKnowledgeItems(NOW), NOW);
  const { errors } = await createGitKnowledgeSource({
    log,
    state: createSyncStateRepository(db),
    now: () => NOW,
  }).sync({ repos: [{ id: 'repo-northwind', name: 'northwind', path: dir }] });
  expect(errors).toEqual([]);
  items = log.projectedItems();
  createKnowledgeIndexer({
    repository: log,
    extractors: await loadExtractors(),
    now: () => NOW,
  }).run();
  queries = createKnowledgeQueries({ repository: log });
}, 60_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('product knowledge over the demo, end to end', () => {
  it('links an issue to the commits naming it, their files and the release that shipped them', () => {
    const code = queries.knowledgeIssueCode({ key: 'NW-112' }).data!;
    expect(code.commits.map((one) => [one.subject, one.release?.name])).toEqual(
      [['NW-112 Price list import and the order page', '4.1.0']],
    );
    expect(code.files.map((one) => one.path)).toEqual(
      expect.arrayContaining([
        'src/suppliers/PriceListImport.ts',
        'src/orders/DelayBanner.tsx',
      ]),
    );
    expect(code.files.every((one) => one.current)).toBe(true);
    expect(code.repos).toEqual(['northwind']);
  });

  it('relates issues by the files their commits share and by naming each other', () => {
    const related = queries
      .knowledgeIssueCode({ key: 'NW-112' })
      .data!.related.map((one) => [one.issue.key, one.why]);
    expect(related).toEqual(
      expect.arrayContaining([
        ['NW-245', ['named-by']],
        ['NW-118', ['files']],
      ]),
    );
    const pending = queries.knowledgeIssueCode({ key: 'NW-118' }).data!;
    expect(pending.commits.map((one) => one.release)).toEqual([null]);
  });

  it('finds what changed a file, and its issues', () => {
    const data = queries.knowledgeCodeIssues({
      repo: 'northwind',
      path: 'src/suppliers/PriceListImport.ts',
    }).data;
    expect(data.issues.map((one) => one.issue.key)).toEqual([
      'NW-112',
      'NW-118',
    ]);
  });

  it('groups issues into topics, with a timeline', () => {
    const topics = queries.knowledgeTopics({}).data.map((one) => one.id);
    expect(topics).toEqual(
      expect.arrayContaining([
        'component:NW/Suppliers',
        'component:NW/Orders',
        'label:price-list',
      ]),
    );
    const suppliers = queries.knowledgeTopic({
      id: 'component:NW/Suppliers',
    }).data!;
    expect(suppliers.timeline.map((one) => one.text)).toContain(
      'NW-118 planned for 4.2.0 (was 4.1.0)',
    );
  });

  it('searches issues, comments, commits and docs', () => {
    const { hits } = queries.knowledgeSearch({
      text: 'price list import',
    }).data;
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.map((one) => one.source.label)).toContain('NW-112 · Summary');
  });

  it('indexes the same passages whatever order the items come in', async () => {
    const extractors = await loadExtractors();
    expect(knowledgeHash(project([...items].reverse(), extractors))).toBe(
      knowledgeHash(project(items, extractors)),
    );
  });

  it('reads the demo’s evidence: a possible regression, closed work, no tests', () => {
    const dismissed = new Set<string>();
    const evidence = createKnowledgeQueries({
      repository: log,
      evidence: {
        // As the demo's issues are stored (src/main/demo/seed.ts).
        createdAt: (keys) =>
          new Map(
            keys
              .filter((key) => key === 'NW-250')
              .map((key) => [key, NOW - 2 * DAY]),
          ),
        dismissed: () => dismissed,
      },
    });
    const data = evidence.knowledgeIssueEvidence({ key: 'NW-250' }).data!;
    expect(data.regressions.map((one) => one.cause.key)).toEqual(['NW-247']);
    expect(data.regressions[0].evidence.text).toBe(
      `Same component (Suppliers) and files: NW-247 changed src/emails/send.ts, src/suppliers/emails.ts. Shipped in 4.1.1 on ${new Date(NOW - 8 * DAY).toISOString().slice(0, 10)}; NW-250 was created 6 days later.`,
    );
    expect(data.closedWork?.issues.map((one) => one.issue.key)).toEqual([
      'NW-247',
      'NW-248',
    ]);
    expect(data.tests).toEqual({ commits: 1, files: 2, testFiles: [] });
    expect(
      evidence.knowledgeRegressions({ keys: ['NW-250', 'NW-245', 'NW-118'] })
        .data,
    ).toEqual({ 'NW-250': ['NW-247'] });

    dismissed.add('NW-247');
    expect(
      evidence.knowledgeIssueEvidence({ key: 'NW-250' }).data!.regressions,
    ).toEqual([]);
  });
});
