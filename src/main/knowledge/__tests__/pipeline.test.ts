// @vitest-environment node
// The whole pipeline on the demo's data, nothing faked: a real repository
// read by the git source, the demo's Jira items, and every extractor.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { knowledgeHash, project } from '../../../shared/knowledge/project';
import type { KnowledgeSet, SourceItem } from '../../../shared/knowledge/types';
import { testDatabase } from '../../../test/db';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createSyncStateRepository } from '../../db/sync-state';
import {
  demoKnowledgeItems,
  seedKnowledgeRepository,
} from '../../demo/knowledge';
import { loadExtractors } from '../extractors';
import { createGitKnowledgeSource } from '../sources/git';

const NOW = Date.parse('2026-11-04T09:00:00Z');
let dir: string;
let set: KnowledgeSet;
let items: SourceItem[];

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
  const log = createKnowledgeRepository(db);
  log.appendItems(demoKnowledgeItems(NOW), NOW);
  const { errors } = await createGitKnowledgeSource({
    log,
    state: createSyncStateRepository(db),
    now: () => NOW,
  }).sync({ repos: [{ id: 'repo-northwind', name: 'northwind', path: dir }] });
  expect(errors).toEqual([]);
  items = log.latestItems();
  set = project(items, await loadExtractors(), []);
}, 60_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const sentences = (concept: string) =>
  set.statements
    .filter((one) => one.concepts.some((c) => c.conceptId === concept))
    .map((one) => one.sentence);

describe('product knowledge over the demo, end to end', () => {
  it('finds the concepts Jira names and the code agrees on', () => {
    const ids = set.concepts.map((one) => one.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'concept:suppliers',
        'concept:orders',
        'concept:price-list',
      ]),
    );
  });

  it('keeps the specs as verbatim statements', () => {
    const all = set.statements.map((one) => one.sentence);
    expect(all).toEqual(
      expect.arrayContaining([
        'The price list import accepts CSV and XLSX files.',
        'The order page shows a delay banner when a shipment is more than 24 hours late.',
        'The order page shows the delay banner when a shipment is more than 12 hours late.',
      ]),
    );
    const decision = set.statements.find((one) => one.kind === 'decision');
    expect(decision?.sentence).toContain('12 hours');
    expect(decision?.quantities).toEqual([
      expect.objectContaining({ value: 12, unit: 'h' }),
    ]);
    expect(sentences('concept:price-list').length).toBeGreaterThan(0);
  });

  it('reads what the code does: values, guards and calls', () => {
    // At HEAD: the files are also read at the release tag (v4.1.0).
    const code = (kind: string, detail: string) =>
      set.code.find(
        (one) =>
          one.kind === kind && one.detail === detail && one.rev === 'HEAD',
      );
    expect(code('value', 'ACCEPTED_FORMATS')?.value).toBe('["csv","xlsx"]');
    expect(code('value', 'DELAY_BANNER_HOURS')?.value).toBe('24');
    expect(code('guard', 'orders.warehouseStatus')).toMatchObject({
      path: 'src/orders/OrderHeader.tsx',
      rev: 'HEAD',
    });
    expect(code('call', 'sendImportFailedEmail')).toBeDefined();
    // Tied to the concepts the labels name.
    expect(code('guard', 'orders.warehouseStatus')?.conceptIds).toContain(
      'concept:warehouse-status',
    );
    expect(code('value', 'DELAY_BANNER_HOURS')?.conceptIds).toContain(
      'concept:delay-banner',
    );
    expect(code('value', 'orders.delayBannerHours')?.value).toBe('24');
  });

  it('is the same set whatever order the items come in', async () => {
    expect(
      knowledgeHash(project([...items].reverse(), await loadExtractors(), [])),
    ).toBe(knowledgeHash(set));
  });
});
