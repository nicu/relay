// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { day, logBuilder } from '../../../test/knowledge/log';
import { MockIssue } from '../../../test/mocks/models.mock';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createBugQueries, knowledgeLogStamp } from '../bug-queries';

const NOW = day('2026-11-04');
const DONE = { name: 'Done', category: 'done' as const };
const PROGRESS = { name: 'In Progress', category: 'indeterminate' as const };

/** Northwind's bugs, their fixes and a reopened one, on the real schema. */
function setup() {
  const k = logBuilder();
  k.version('NW', '4.1.0', '2026-10-01', true);
  k.version('NW', '4.2.0', '2026-12-01', false);
  k.issue({
    key: 'NW-1',
    summary: 'Rounding',
    issueType: 'Bug',
    status: DONE,
    components: ['Ledger'],
  });
  k.issue({
    key: 'NW-2',
    summary: 'Ledger lock',
    issueType: 'Bug',
    status: PROGRESS,
    components: ['Ledger'],
  });
  k.issue({
    key: 'NW-3',
    summary: 'Old bug',
    issueType: 'Bug',
    status: DONE,
    components: ['Search'],
  });
  k.issue({ key: 'NW-4', summary: 'A story', status: PROGRESS });
  k.issue({
    key: 'PAY-1',
    summary: 'Elsewhere',
    issueType: 'Bug',
    status: DONE,
  });
  const fix = (sha: string, at: string, subject: string, paths: string[]) =>
    k.commit(
      {
        repo: 'web',
        sha,
        subject,
        files: paths.map((path) => ({ path, change: 'M' as const })),
      },
      day(at),
    );
  fix('a1', '2026-10-20', 'NW-1 round once', ['src/round.ts', 'src/ledger.ts']);
  fix('a2', '2026-10-25', 'NW-2 release the lock', ['src/round.ts']);
  fix('a3', '2026-10-26', 'NW-4 the story', ['src/round.ts', 'src/story.ts']);
  fix('a4', '2026-06-01', 'NW-3 old', ['src/ledger.ts']);
  fix('a5', '2026-10-27', 'PAY-1 elsewhere', ['src/ledger.ts']);
  k.changelog('NW-2', [
    {
      id: '1',
      at: day('2026-10-21'),
      author: null,
      field: 'status',
      from: 'In Progress',
      to: 'Done',
    },
    {
      id: '2',
      at: day('2026-10-22'),
      author: null,
      field: 'status',
      from: 'Done',
      to: 'In Progress',
    },
  ]);
  k.changelog('NW-4', [
    {
      id: '3',
      at: day('2026-10-10'),
      author: null,
      field: 'status',
      from: 'In Progress',
      to: 'In Review',
    },
    {
      id: '4',
      at: day('2026-10-11'),
      author: null,
      field: 'status',
      from: 'In Review',
      to: 'In Progress',
    },
    {
      id: '5',
      at: day('2026-10-12'),
      author: null,
      field: 'status',
      from: 'In Progress',
      to: 'In Review',
    },
    {
      id: '6',
      at: day('2026-10-13'),
      author: null,
      field: 'status',
      from: 'In Review',
      to: 'In Progress',
    },
  ]);
  const db = testDatabase();
  const log = createKnowledgeRepository(db);
  log.appendItems(k.build(), NOW);
  const created = (key: string, at: string) =>
    [key, MockIssue({ key, createdAt: day(at) })] as const;
  const stored = new Map([
    created('NW-1', '2026-10-19'),
    created('NW-2', '2026-10-18'),
    created('NW-3', '2026-05-01'),
  ]);
  const queries = createBugQueries({
    log,
    stamp: knowledgeLogStamp(db),
    issues: {
      byKeys: (keys) =>
        new Map([...stored].filter(([key]) => keys.includes(key))),
    },
    now: () => NOW,
  });
  return { queries, log, k };
}

describe('a project’s bug reads', () => {
  it('count the files bug fixes changed, and bugs per component', () => {
    const { queries } = setup();
    const { data } = queries.bugHotspots({ projectKey: 'NW' });
    expect(data.range.label).toBe('last 90 days');
    expect(data.lastRelease).toBe('4.1.0');
    // ledger.ts: NW-1 only in range (NW-3 too old, PAY-1 another project's).
    expect(data.files.map((f) => [f.path, f.bugs])).toEqual([
      ['src/round.ts', ['NW-1', 'NW-2']],
    ]);
    expect(data.components.map((c) => [c.name, c.created, c.reopened])).toEqual(
      [['Ledger', 2, 1]],
    );
  });

  it('count since the last release', () => {
    const { queries } = setup();
    const { data } = queries.bugHotspots({
      projectKey: 'NW',
      range: 'release',
    });
    expect(data.range.label).toBe('since 4.1.0');
    expect(data.files).toHaveLength(1);
  });

  it('list issues reopened or moved back and forth, the latest first', () => {
    const { queries } = setup();
    const { data } = queries.bounceBacks({ projectKey: 'NW' });
    expect(data.issues.map((i) => [i.key, i.evidence.text, i.summary])).toEqual(
      [
        ['NW-2', 'Reopened 1×', 'Ledger lock'],
        ['NW-4', 'In Progress ↔ In Review 4×', 'A story'],
      ],
    );
    expect(
      queries.bounceBacks({ projectKey: 'NW', range: '30d' }).data.issues,
    ).toHaveLength(2);
  });

  it('read the log again once it changes', () => {
    const { queries, log } = setup();
    expect(queries.bounceBacks({ projectKey: 'NW' }).data.issues).toHaveLength(
      2,
    );
    const k = logBuilder();
    k.changelog('NW-1', [
      {
        id: '9',
        at: day('2026-11-01'),
        author: null,
        field: 'status',
        from: 'Done',
        to: 'To Do',
      },
    ]);
    log.appendItems(k.build(), NOW);
    expect(
      queries.bounceBacks({ projectKey: 'NW' }).data.issues.map((i) => i.key),
    ).toEqual(['NW-1', 'NW-2', 'NW-4']);
  });
});
