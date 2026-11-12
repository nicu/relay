import { describe, expect, it } from 'vitest';
import { MockIssue, MockPerson } from '../../test/mocks/models.mock';
import type { Decision } from '../decisions';
import {
  commentHits,
  commentQueries,
  docHits,
  markWords,
  matchLine,
  nextChip,
  rankFound,
  searchCounts,
  searchPage,
  searchQueryOfPage,
  searchWords,
} from '../search-page';

const marked = (runs: { text: string; hit?: boolean }[]) =>
  runs.map((run) => (run.hit ? `[${run.text}]` : run.text)).join('');

describe('search page ids', () => {
  it('names a search by its query, and the empty page plainly', () => {
    expect(searchPage('diagram')).toBe('search:diagram');
    expect(searchPage('  ')).toBe('search');
    expect(searchQueryOfPage('search:sync diagram')).toBe('sync diagram');
    expect(searchQueryOfPage('search')).toBe('');
    expect(searchQueryOfPage('my-work')).toBeNull();
  });
});

describe('searchWords', () => {
  it('takes plain words and phrases, never operators or negations', () => {
    expect(
      searchWords('Sync "price list" project:NW -draft is:open sync'),
    ).toEqual(['sync', 'price list']);
  });
});

describe('markWords', () => {
  it('marks every place a word is, ignoring case', () => {
    expect(marked(markWords('Diagram the sync diagram', ['diagram']))).toBe(
      '[Diagram] the sync [diagram]',
    );
  });

  it('finds a plural by its stem and prefers the longest needle', () => {
    expect(marked(markWords('Two diagrams', ['diagrams']))).toBe(
      'Two [diagram]s',
    );
    expect(
      marked(markWords('the price list import', ['price', 'price list'])),
    ).toBe('the [price list] import');
  });

  it('leaves text whole with nothing to mark', () => {
    expect(markWords('plain', [])).toEqual([{ text: 'plain' }]);
  });
});

describe('matchLine', () => {
  it('picks the line holding the most words and cuts around it', () => {
    const text = [
      'Nothing here.',
      'The sync runs nightly.',
      'The sync diagram is out of date since the outbox change.',
    ].join('\n');
    const found = matchLine(text, ['sync', 'diagram']);
    expect(found?.score).toBe(2);
    expect(marked(found!.line)).toBe(
      'The [sync] [diagram] is out of date since the outbox change.',
    );
  });

  it('reads a list item as its words', () => {
    expect(marked(matchLine('- Keep the sync diagram', ['sync'])!.line)).toBe(
      'Keep the [sync] diagram',
    );
  });

  it('is null when no line holds a word', () => {
    expect(matchLine('Nothing here', ['diagram'])).toBeNull();
  });

  it('cuts a long line to the words around the match', () => {
    const long = `${'word '.repeat(30)}diagram ${'tail '.repeat(30)}`;
    const line = marked(matchLine(long, ['diagram'])!.line);
    expect(line.startsWith('…')).toBe(true);
    expect(line.endsWith('…')).toBe(true);
    expect(line).toContain('[diagram]');
  });
});

describe('rankFound', () => {
  it('ranks more words first, then the newest, then as found', () => {
    const found = [
      { id: 'a', score: 1, at: 5 },
      { id: 'b', score: 2, at: 1 },
      { id: 'c', score: 1, at: 9 },
      { id: 'd', score: 1, at: 9 },
    ];
    expect(rankFound(found).map((f) => f.id)).toEqual(['b', 'c', 'd', 'a']);
  });
});

describe('commentQueries', () => {
  it('scopes the plain words and keeps the operators', () => {
    expect(commentQueries('sync project:NW')).toEqual({
      comments: 'comment:sync project:NW',
      descriptions: 'description:sync project:NW',
    });
  });

  it('is null for operators alone', () => {
    expect(commentQueries('project:NW is:open')).toBeNull();
  });
});

describe('commentHits', () => {
  const issue = MockIssue({ key: 'NW-1', summary: 'Import' });
  const issues = new Map([[issue.key, issue]]);
  const priya = MockPerson({ name: 'Priya Nair' });

  it('gives each matching comment and description its line, best first', () => {
    const hits = commentHits(
      'price list',
      {
        issues,
        comments: [
          {
            id: 'c1',
            issueKey: 'NW-1',
            author: priya,
            body: 'The price moved.',
            createdAt: 9,
          },
          {
            id: 'c2',
            issueKey: 'NW-1',
            body: 'Unrelated.',
            createdAt: 8,
          },
        ],
        descriptions: [
          { key: 'NW-1', text: 'Upload the price list as CSV.', at: 1 },
        ],
      },
      10,
    );
    expect(hits.map((hit) => hit.id)).toEqual([
      'description:NW-1',
      'comment:c1',
    ]);
    expect(marked(hits[0].line)).toBe('Upload the [price] [list] as CSV.');
    expect(hits[1].author?.name).toBe('Priya Nair');
  });
});

describe('docHits', () => {
  const decision: Decision = {
    id: 'd1',
    epicKey: 'NW-100',
    text: 'Keep one diagram per doc, Mermaid only.',
    decidedAt: 3,
    decidedBy: null,
    source: null,
    createdAt: 3,
  };

  it('finds a doc once, at its best section, and decisions by their text', () => {
    const found = docHits(
      'sync diagram',
      [
        {
          docId: 'https://docs/a',
          title: 'Data layer',
          text: '# Intro\nThe sync engine.\n## Sync\nThe sync diagram shows it.',
          fetchedAt: 1,
        },
        {
          docId: 'https://docs/b',
          title: 'Other',
          text: 'Nothing.',
          fetchedAt: 2,
        },
      ],
      [decision],
      10,
    );
    expect(found.docs).toHaveLength(1);
    expect(found.docs[0]).toMatchObject({ section: 'Sync', score: 2 });
    expect(found.decisions.map((d) => d.decision.id)).toEqual(['d1']);
  });

  it('finds nothing for operators alone', () => {
    expect(docHits('is:open', [], [decision], 10)).toEqual({
      docs: [],
      decisions: [],
    });
  });
});

describe('chips', () => {
  it('counts each kind and steps round the chips', () => {
    expect(
      searchCounts({
        issues: [MockIssue()],
        comments: [],
        code: { hits: [], files: [] },
        docs: { docs: [], decisions: [] },
      }),
    ).toEqual({ issues: 1, comments: 0, code: 0, docs: 0 });
    expect(nextChip('all', 1)).toBe('issues');
    expect(nextChip('all', -1)).toBe('docs');
  });
});
