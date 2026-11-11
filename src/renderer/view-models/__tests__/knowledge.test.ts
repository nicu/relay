import { CODE_INDEX_IDLE } from '../../../shared/code/types';
import { describe, expect, it } from 'vitest';
import {
  commit,
  INDEXED,
  ISSUE_CODE,
  TIMEOUT_SEARCH,
} from '../../containers/__tests__/knowledgeViews';
import { paletteGroups, readPaletteQuery } from '../../../shared/palette';
import { commandPaletteRows } from '../commandPaletteRows';
import {
  commitView,
  issueCodeHint,
  issueCodeRows,
  knowledgeSyncStep,
  markedRuns,
  relatedReasons,
  releaseLabel,
} from '../knowledge';
import type { RelatedIssue } from '../../../shared/knowledge/api';

describe('an issue’s Code section', () => {
  it('lists its commits only: the issues they tie are Connections’', () => {
    const rows = issueCodeRows(ISSUE_CODE);
    expect(rows.map((row) => row.key)).toEqual(
      ISSUE_CODE.commits.map((one) => `commit:${one.repo}@${one.sha}`),
    );
  });

  it('says why an issue is related, each reason with its icon', () => {
    const reasons = (why: RelatedIssue['why'], files = 0) =>
      relatedReasons({ why, files }).map((one) => [one.icon, one.label]);
    expect(reasons(['names'])).toEqual([['arrow-up-right', 'Mentioned here']]);
    expect(reasons(['named-by', 'files'], 2)).toEqual([
      ['arrow-down-left', 'Mentions this'],
      ['file', '2 shared files'],
    ]);
    // Both ways is one reason, not two.
    expect(reasons(['names', 'named-by'])).toEqual([
      ['arrow-left-right', 'Mention each other'],
    ]);
  });

  it('marks an unmerged commit, and says the release a commit shipped in', () => {
    expect(commitView(commit({ merged: false })).pill?.label).toBe(
      'Not merged',
    );
    expect(commitView(commit()).meta).toContain('a1b2c3d · web · 2.3.0');
  });

  it('says where commits were looked for', () => {
    expect(issueCodeHint(ISSUE_CODE, 'PAY-4')).toBe(
      'Commits whose message names PAY-4, in web.',
    );
    expect(issueCodeHint({ ...ISSUE_CODE, children: 12 }, 'PAY-1')).toBe(
      'Commits whose message names PAY-1 or one of its 12 issues, in web.',
    );
  });
});

describe('markedRuns', () => {
  it('marks the matched words, whatever order they come in', () => {
    expect(
      markedRuns('the bank page times out', [
        [14, 19],
        [4, 8],
        [6, 10],
      ]),
    ).toEqual([
      { text: 'the ', hit: false },
      { text: 'bank', hit: true },
      { text: ' p', hit: true },
      { text: 'age ', hit: false },
      { text: 'times', hit: true },
      { text: ' out', hit: false },
    ]);
  });
});

describe('⌘K', () => {
  const rowsFor = (query: string) =>
    commandPaletteRows({
      query,
      read: readPaletteQuery(query),
      selection: null,
      undo: { canUndo: false, canRedo: false } as never,
      skills: [],
      hasRepositories: false,
      issues: [],
      done: false,
      found: TIMEOUT_SEARCH,
      lookup: null,
      offline: false,
      keysFor: () => [],
      canRun: () => true,
      hasSuggestion: () => false,
    });

  it('lists the files, then the commits found, each opening its own way', () => {
    const found = rowsFor('bank page').filter((row) => row.section === 'found');
    expect(found).toMatchObject([
      {
        label: 'src/3ds/redirect.ts',
        meta: 'web · 2 issues',
        action: {
          kind: 'run',
          calls: [
            {
              id: 'knowledge.openFile',
              params: { repo: 'web', path: 'src/3ds/redirect.ts' },
            },
          ],
        },
      },
      {
        label: 'a1b2c3d · web',
        excerpt: { label: 'Commit message' },
        action: {
          kind: 'run',
          calls: [
            {
              id: 'activity.openCommit',
              params: { repo: 'web', sha: 'a1b2c3d4e5' },
            },
          ],
        },
      },
    ]);
  });

  it('puts what it found after the issues, whatever its words', () => {
    const sections = paletteGroups(rowsFor('zzz'), {
      needle: 'zzz',
      words: 'zzz',
      recent: [],
      selectionTitle: '',
    });
    expect(sections.map((one) => one.id)).toEqual(['found']);
    expect(sections[0].title).toBe('Commits, docs and files');
  });
});

describe('indexing', () => {
  it('words releases and its progress in the sync list', () => {
    expect(releaseLabel({ name: '2.4.0', date: null, released: false })).toBe(
      '2.4.0 · planned',
    );
    const running = {
      ...INDEXED,
      phase: 'indexing' as const,
      label: 'Splitting passages',
      done: 1500,
      total: 9000,
    };
    expect(knowledgeSyncStep(running)).toEqual({
      label: 'Splitting passages',
      state: 'running',
      count: '1,500 of 9,000',
    });
    expect(knowledgeSyncStep(INDEXED)).toBeNull();
  });

  it('words the code index’s run as a row of the same list', () => {
    const code = { ...CODE_INDEX_IDLE, phase: 'indexing' as const };
    expect(knowledgeSyncStep(code, 'Code index')).toEqual({
      label: 'Code index',
      state: 'running',
      count: '',
    });
    expect(
      knowledgeSyncStep(
        { ...code, label: 'Parsing shop', done: 120, total: 900 },
        'Code index',
      ),
    ).toEqual({ label: 'Parsing shop', state: 'running', count: '120 of 900' });
    expect(knowledgeSyncStep(CODE_INDEX_IDLE, 'Code index')).toBeNull();
  });
});
