import { describe, expect, it } from 'vitest';
import {
  bounceBack,
  bugHotspots,
  bugRange,
  bugsByComponent,
  isBugType,
  isDoneName,
  NO_COMPONENT,
  type FixCommit,
} from '../bug-evidence';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-14T12:00:00Z');
const ago = (days: number) => NOW - days * DAY;
/** Midnight (UTC) `days` before today. */
const daysBack = (days: number) => Math.floor(NOW / DAY) * DAY - days * DAY;

const commit = (
  sha: string,
  days: number,
  keys: string[],
  files: string[],
  repo = 'web',
): FixCommit => ({ repo, sha, at: ago(days), keys, files });

const bugs = new Set(['NW-1', 'NW-2', 'NW-3']);
const isBug = (key: string) => bugs.has(key);

describe('bugRange', () => {
  it('counts the last 30 or 90 days', () => {
    expect(bugRange('30d', NOW, null)).toMatchObject({
      from: daysBack(30),
      label: 'last 30 days',
    });
    expect(bugRange('90d', NOW, null).from).toBe(daysBack(90));
  });

  it('counts since the last release, or 90 days without one', () => {
    expect(
      bugRange('release', NOW, { name: '4.1.0', at: ago(40) }),
    ).toMatchObject({ from: ago(40), label: 'since 4.1.0', release: '4.1.0' });
    expect(bugRange('release', NOW, null)).toMatchObject({
      from: daysBack(90),
      label: 'last 90 days, no release yet',
    });
  });
});

describe('bugHotspots', () => {
  it('counts the bugs whose fixes changed each file, most first', () => {
    const files = bugHotspots(
      [
        commit('a', 1, ['NW-1'], ['src/round.ts', 'src/ledger.ts']),
        commit('b', 2, ['NW-2'], ['src/round.ts']),
        commit('c', 3, ['NW-3'], ['src/round.ts', 'src/ledger.ts']),
        commit('d', 4, ['NW-1'], ['src/round.ts']),
      ],
      isBug,
      ago(30),
    );
    expect(files.map((f) => [f.path, f.bugs, f.commits])).toEqual([
      ['src/round.ts', ['NW-1', 'NW-2', 'NW-3'], ['a', 'b', 'c', 'd']],
      ['src/ledger.ts', ['NW-1', 'NW-3'], ['a', 'c']],
    ]);
    expect(files[0].evidence).toEqual({
      text: '3 bugs, 4 commits',
      keys: ['NW-1', 'NW-2', 'NW-3'],
      commits: ['a', 'b', 'c', 'd'],
      files: ['src/round.ts'],
    });
  });

  it('leaves out commits naming no bug, before the range, and one-bug files', () => {
    const files = bugHotspots(
      [
        commit('a', 1, ['NW-9'], ['src/story.ts']),
        commit('b', 1, ['NW-9'], ['src/story.ts']),
        commit('c', 60, ['NW-1'], ['src/old.ts']),
        commit('d', 61, ['NW-2'], ['src/old.ts']),
        commit('e', 1, ['NW-1'], ['src/once.ts']),
        commit('f', 2, ['NW-1'], ['src/once.ts']),
      ],
      isBug,
      ago(30),
    );
    expect(files).toEqual([]);
  });

  it('keeps the same path in two repositories apart', () => {
    const files = bugHotspots(
      [
        commit('a', 1, ['NW-1'], ['index.ts'], 'web'),
        commit('b', 1, ['NW-2'], ['index.ts'], 'api'),
      ],
      isBug,
      0,
    );
    expect(files).toEqual([]);
  });
});

describe('bugsByComponent', () => {
  it('counts bugs created in range per component, and the reopened ones', () => {
    const rows = bugsByComponent(
      [
        { key: 'NW-1', components: ['Ledger'], createdAt: ago(1), reopened: 2 },
        { key: 'NW-2', components: ['Ledger'], createdAt: ago(2), reopened: 0 },
        {
          key: 'NW-3',
          components: ['Ledger', 'Checkout'],
          createdAt: ago(3),
          reopened: 0,
        },
        { key: 'NW-4', components: [], createdAt: ago(3), reopened: 1 },
        {
          key: 'NW-5',
          components: ['Ledger'],
          createdAt: ago(99),
          reopened: 1,
        },
      ],
      ago(30),
    );
    expect(rows.map((r) => [r.name, r.created, r.reopened])).toEqual([
      ['Ledger', 3, 1],
      ['Checkout', 1, 0],
      [NO_COMPONENT, 1, 1],
    ]);
    expect(rows[0].evidence).toEqual({
      text: '3 bugs, 1 reopened',
      keys: ['NW-1', 'NW-2', 'NW-3'],
    });
  });
});

describe('bounceBack', () => {
  const categories = new Map([
    ['done', 'done'],
    ['qa', 'indeterminate'],
    ['in progress', 'indeterminate'],
  ]);
  const isDone = (name: string | null) => isDoneName(name, categories);
  const move = (days: number, from: string, to: string) => ({
    at: ago(days),
    from,
    to,
  });

  it('counts reopenings and moves between the same two statuses', () => {
    const found = bounceBack(
      'NW-174',
      [
        move(9, 'In Progress', 'QA'),
        move(8, 'QA', 'In Progress'),
        move(7, 'In Progress', 'QA'),
        move(6, 'QA', 'Done'),
        move(5, 'Done', 'In Progress'),
        move(4, 'In Progress', 'Done'),
        move(3, 'Done', 'QA'),
      ],
      isDone,
    );
    expect(found).toMatchObject({
      reopened: 2,
      pairs: [{ from: 'In Progress', to: 'QA', times: 3 }],
      lastAt: ago(3),
      evidence: { text: 'Reopened 2× · In Progress ↔ QA 3×', keys: ['NW-174'] },
    });
  });

  it('is null for an issue that moved forward, or bounced twice', () => {
    expect(
      bounceBack(
        'NW-1',
        [
          move(3, 'In Progress', 'QA'),
          move(2, 'QA', 'In Progress'),
          move(1, 'In Progress', 'Done'),
        ],
        isDone,
      ),
    ).toBeNull();
  });

  it('counts only moves since the range starts', () => {
    expect(
      bounceBack('NW-1', [move(40, 'Done', 'QA')], isDone, ago(30)),
    ).toBeNull();
  });

  it('reads a status name with no stored category by its words', () => {
    expect(isDoneName('Closed', new Map())).toBe(true);
    expect(isDoneName('Closed', new Map([['closed', 'indeterminate']]))).toBe(
      false,
    );
    expect(isDoneName(null, categories)).toBe(false);
  });
});

it('knows Jira’s bug types', () => {
  expect(['Bug', 'bug', 'Defect'].every(isBugType)).toBe(true);
  expect(isBugType('Story')).toBe(false);
});
