// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { FIXTURE_EXTRACTORS } from '../../../test/knowledge/fixture';
import { adf, day, logBuilder, PEOPLE } from '../../../test/knowledge/log';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createKnowledgeQueries } from '../knowledge-queries';

const NOW = Date.parse('2026-11-04T10:00:00Z');

/** Refunds: an epic, two stories, their commits and a comment, indexed on the real schema. */
function setup() {
  const k = logBuilder();
  k.issue({ key: 'PAY-1', summary: 'Refunds', issueType: 'Epic' });
  k.issue({
    key: 'PAY-7',
    summary: 'Refund within 14 days',
    epicKey: 'PAY-1',
    components: ['Payments'],
    description: adf('Refunds are paid back to the original card.'),
  });
  k.issue({ key: 'PAY-9', summary: 'Longer window', epicKey: 'PAY-1' });
  k.comment('PAY-9', '1', 'Follows PAY-7.', PEOPLE.LIAM, day('2026-09-02'));
  const commit = (sha: string, subject: string, path: string) =>
    k.commit(
      {
        repo: 'web',
        sha,
        subject,
        files: [{ path, change: 'M' }],
      },
      day('2026-09-01'),
    );
  commit('a1', 'PAY-7: refund window', 'src/refunds/window.ts');
  commit('a2', 'PAY-9 longer refund window', 'src/refunds/window.ts');
  k.tree('web', ['src/refunds/window.ts']);
  const repository = createKnowledgeRepository(
    testDatabase(),
    testKnowledgeIndex(),
  );
  const indexer = createKnowledgeIndexer({
    repository,
    extractors: FIXTURE_EXTRACTORS,
    now: () => NOW,
  });
  repository.appendItems(k.build(), NOW);
  indexer.run();
  return {
    repository,
    indexer,
    queries: createKnowledgeQueries({ repository }),
  };
}

describe('product knowledge’s queries', () => {
  it('give an issue’s commits, files and related issues, as of the last index run', () => {
    const { queries } = setup();
    const { data, syncedAt } = queries.knowledgeIssueCode({ key: 'PAY-7' });
    expect(data?.commits.map((one) => one.sha)).toEqual(['a1']);
    expect(data?.files.map((one) => [one.path, one.current])).toEqual([
      ['src/refunds/window.ts', true],
    ]);
    expect(
      data?.related.map((one) => [one.issue.key, one.why, one.files]),
    ).toEqual([['PAY-9', ['named-by', 'files'], 1]]);
    expect(syncedAt).toBe(NOW);
    expect(queries.knowledgeIssueCode({ key: 'NOPE-1' }).data).toBeNull();
  });

  it('give what changed a file or folder, and the issues it names', () => {
    const { queries } = setup();
    const { data } = queries.knowledgeCodeIssues({
      repo: 'web',
      path: 'src/refunds/',
    });
    expect(data.issues.map((one) => one.issue.key)).toEqual(['PAY-7', 'PAY-9']);
  });

  it('give topics and one topic whole', () => {
    const { queries } = setup();
    expect(
      queries.knowledgeTopics({}).data.map((one) => [one.id, one.issues]),
    ).toEqual([
      ['epic:PAY-1', 2],
      ['component:PAY/Payments', 1],
    ]);
    const page = queries.knowledgeTopic({ id: 'epic:PAY-1' }).data;
    expect(page?.issues.map((one) => one.issue.key)).toEqual([
      'PAY-7',
      'PAY-9',
    ]);
    expect(queries.knowledgeTopic({ id: 'epic:NOPE' }).data).toBeNull();
  });

  it('search passages, each with its source and issue, and file paths', () => {
    const { queries } = setup();
    const { data } = queries.knowledgeSearch({ text: 'original card' });
    expect(data.hits.map((one) => [one.source.label, one.issue?.key])).toEqual([
      ['PAY-7 · Description', 'PAY-7'],
    ]);
    expect(data.hits[0].highlight.length).toBeGreaterThan(0);
    // Only commits and docs (⌘K's): the description is left out by kind.
    expect(
      queries.knowledgeSearch({
        text: 'original card',
        kinds: ['commit', 'doc'],
      }).data.hits,
    ).toEqual([]);
    expect(
      queries
        .knowledgeSearch({ text: 'window.ts' })
        .data.files.map((one) => one.path),
    ).toEqual(['src/refunds/window.ts']);
    expect(queries.knowledgeSearch({ text: '  ' }).data.hits).toEqual([]);
  });

  it('read the log again once a new index run is made', () => {
    const { repository, indexer, queries } = setup();
    expect(
      queries.knowledgeIssueCode({ key: 'PAY-9' }).data?.commits,
    ).toHaveLength(1);
    const k = logBuilder();
    k.commit(
      { repo: 'web', sha: 'a3', subject: 'PAY-9 tidy' },
      day('2026-09-05'),
    );
    repository.appendItems(k.build(), NOW + 1);
    expect(
      queries.knowledgeIssueCode({ key: 'PAY-9' }).data?.commits,
    ).toHaveLength(1);
    indexer.run();
    expect(
      queries.knowledgeIssueCode({ key: 'PAY-9' }).data?.commits,
    ).toHaveLength(2);
  });
});
