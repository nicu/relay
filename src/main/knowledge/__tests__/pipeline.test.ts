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
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import { loadExtractors } from '../extractors';
import { createKnowledgeIndexer } from '../indexer';
import { createGitKnowledgeSource } from '../sources/git';

const NOW = Date.parse('2026-11-04T09:00:00Z');
let dir: string;
let set: KnowledgeSet;
let items: SourceItem[];
let queries: ReturnType<typeof createKnowledgeQueries>;

const ask = (question: string) => queries.knowledgeAsk({ question }).data;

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
  createKnowledgeIndexer({
    repository: log,
    extractors: await loadExtractors(),
    now: () => NOW,
  }).run();
  queries = createKnowledgeQueries({ repository: log, now: () => NOW });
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

// The demo's questions (src/main/demo/knowledge.ts), answered by the real
// pipeline: the result and the lead, word for word.
describe('answers over the demo', () => {
  it.each([
    [
      'Which file formats does the price list import accept?',
      'answered',
      [
        'CSV and XLSX.',
        'Spec: “The price list import accepts CSV and XLSX files.” (NW-112, Done, in 4.1.0).',
      ],
    ],
    [
      'Do suppliers get an email when a price list import fails?',
      'answered',
      [
        'Today: “Suppliers receive an email when a price list import fails.” (NW-112, Done, in 4.1.0).',
        'Code: calls sendImportFailedEmail() (PriceListImport.ts:16).',
        'Planned: “Suppliers will receive a weekly price list reminder email.” (NW-240, To Do, in 4.3.0).',
      ],
    ],
    [
      'Do we accept PDF price lists?',
      'answered',
      [
        '“The import does not accept PDF price lists.” (NW-112, Done, in 4.1.0).',
      ],
    ],
    [
      'Is the warehouse status rolled out to all customers, or still behind a flag?',
      'conflicting',
      [
        'Spec: “Roll out the warehouse status to all customers” (NW-232, Done, in 4.1.0).',
        'Code: behind flag orders.warehouseStatus (OrderHeader.tsx:5).',
        'Rolled out according to Jira; still behind a flag in the code.',
        "The flag's live value isn't visible to Relay.",
      ],
    ],
    [
      'Does the order page show shipping insurance?',
      'answered',
      [
        "Rejected: “Every order will include shipping insurance by default.” (NW-236, Won't Do).",
      ],
    ],
    ['Why did we move the delay banner to 12 hours?', 'evidence-only', []],
  ] as const)('%s', (question, result, lead) => {
    const answer = ask(question);
    expect(answer.result).toBe(result);
    expect(answer.lead.map((one) => one.text)).toEqual(lead);
  });

  it('says a pending 12 hours disagrees with the code’s 24', () => {
    const answer = ask('Do we show the delay banner after 12 hours?');
    expect(answer.result).toBe('conflicting');
    expect(answer.lead.map((one) => one.text)).toEqual(
      expect.arrayContaining([
        'Spec: “The order page shows the delay banner when a shipment is more than 12 hours late.” (NW-230, Done, pending 4.2.0).',
        '12 hours vs 24.',
      ]),
    );
    // The decision is quoted, in its own group.
    expect(
      answer.groups.find((one) => one.group === 'decisions')?.items[0].quote,
    ).toMatch(/^Decision: show the delay banner/);
  });

  it('says what it searched when nothing is found', () => {
    const answer = ask('Do we support gift cards at checkout?');
    expect(answer.result).toBe('no-evidence');
    expect(answer.searched).toMatchObject({
      projects: ['NW'],
      repos: [{ name: 'northwind', rev: 'HEAD' }],
    });
    expect(answer.searched.passages).toBeGreaterThan(0);
  });

  it('gives the same answer, and id, every time', () => {
    const question = 'Do we show the delay banner after 12 hours?';
    expect(ask(question)).toEqual(ask(question));
  });
});
