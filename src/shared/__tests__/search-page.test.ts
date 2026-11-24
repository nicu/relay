import { describe, expect, it } from 'vitest';
import { MockIssue, MockPerson } from '../../test/mocks/models.mock';
import type { Decision } from '../decisions';
import {
  authoredHits,
  commentAuthors,
  commentHits,
  commentQueries,
  decisionHits,
  markWords,
  matchLine,
  nextChip,
  rankFound,
  searchCounts,
  keepOrder,
  commentScope,
  withTabFilter,
  stableFound,
  recentSearches,
  isSearchedPage,
  kindsOfChip,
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

describe('commentAuthors', () => {
  it('names who wrote them when the query has no words', () => {
    expect(commentAuthors('comment: by:sabau')).toEqual(['sabau']);
    expect(commentAuthors('from:"Ana Pop" project:NW')).toEqual(['Ana Pop']);
  });

  it('is empty with words to look for, or a negated person', () => {
    expect(commentAuthors('by:sabau deploy')).toEqual([]);
    expect(commentAuthors('-by:sabau')).toEqual([]);
    expect(commentAuthors('project:NW')).toEqual([]);
  });
});

describe('authoredHits', () => {
  const issue = MockIssue({ key: 'NW-1', summary: 'Import' });
  const issues = new Map([[issue.key, issue]]);
  const by = MockPerson({ id: 'u1', name: 'Daniel Sabau' });

  it('lists each comment once, newest first, with its first line', () => {
    const hits = authoredHits(
      issues,
      [
        { id: 'c1', issueKey: 'NW-1', author: by, body: 'Old', createdAt: 1 },
        {
          id: 'c2',
          issueKey: 'NW-1',
          author: by,
          body: '\n- Deploy both together.\nThen the rest',
          createdAt: 2,
        },
        { id: 'c2', issueKey: 'NW-1', author: by, body: 'x', createdAt: 2 },
        {
          id: 'c3',
          issueKey: 'NW-9',
          author: by,
          body: 'Elsewhere',
          createdAt: 3,
        },
      ],
      10,
    );
    expect(hits.map((hit) => hit.id)).toEqual(['comment:c2', 'comment:c1']);
    expect(marked(hits[0].line)).toBe('Deploy both together.');
    expect(hits[0].author).toEqual(by);
  });
});

describe('decisionHits', () => {
  const decision: Decision = {
    id: 'd1',
    epicKey: 'NW-100',
    text: 'Keep one diagram per doc, Mermaid only.',
    decidedAt: 3,
    decidedBy: null,
    source: null,
    createdAt: 3,
  };

  it('finds decisions by their text', () => {
    const found = decisionHits('sync diagram', [decision], 10);
    expect(found.map((d) => d.decision.id)).toEqual(['d1']);
    expect(marked(found[0].line)).toBe(
      'Keep one [diagram] per doc, Mermaid only.',
    );
  });

  it('finds nothing for operators alone', () => {
    expect(decisionHits('is:open', [decision], 10)).toEqual([]);
  });
});

describe('chips’ kinds', () => {
  it('shows every kind with All, else the chip’s own', () => {
    expect(kindsOfChip('all')).toEqual(['issues', 'comments', 'decisions']);
    expect(kindsOfChip('comments')).toEqual(['comments']);
  });
});

describe('recent searches', () => {
  it('are Recently viewed’s search pages, newest first, each once', () => {
    const recent = [
      { page: 'search:price list' },
      { page: 'my-work' },
      { page: 'search' },
      { page: 'search:sso' },
      { page: 'search:price list' },
    ];
    expect(recentSearches(recent)).toEqual(['price list', 'sso']);
    expect(recentSearches(recent, 1)).toEqual(['price list']);
    expect(isSearchedPage('search:sso')).toBe(true);
    expect(isSearchedPage('search')).toBe(false);
    expect(isSearchedPage('my-work')).toBe(false);
  });
});

describe('a refreshed answer', () => {
  it('keeps the rows where they were shown, new ones after, gone ones gone', () => {
    const key = (one: string) => one;
    expect(keepOrder(['a', 'b', 'c'], ['c', 'd', 'a'], key)).toEqual([
      'a',
      'c',
      'd',
    ]);
    expect(keepOrder([], ['b', 'a'], key)).toEqual(['b', 'a']);
  });

  it('holds every kind’s order for the same query, none for a new one', () => {
    const empty = { issues: [], comments: [], decisions: [] };
    const one = MockIssue({ key: 'NW-1' });
    const two = MockIssue({ key: 'NW-2' });
    const shown = { ...empty, issues: [one, two] };
    const next = { ...empty, issues: [two, one] };
    expect(stableFound(shown, next).issues.map((i) => i.key)).toEqual([
      'NW-1',
      'NW-2',
    ]);
    expect(stableFound(null, next)).toBe(next);
  });
});

describe('In tabs and Pinned', () => {
  it('keep the issues and comments with a tab', () => {
    const issue = (key: string) => MockIssue({ key });
    const found = {
      issues: [issue('NW-1'), issue('NW-2'), issue('NW-3')],
      comments: [],
      decisions: [],
    };
    const tabs = new Map([
      ['NW-1', { key: 'NW-1', id: 't1', pinned: true }],
      ['NW-3', { key: 'NW-3', id: 't3', pinned: false }],
    ]);
    const tabOf = (key: string) => tabs.get(key);
    const open = withTabFilter(found, 'open', tabOf);
    expect(open.issues.map((i) => i.key)).toEqual(['NW-1', 'NW-3']);
    const pinned = withTabFilter(found, 'pinned', tabOf);
    expect(pinned.issues.map((i) => i.key)).toEqual(['NW-1']);
    expect(withTabFilter(found, 'all', tabOf)).toBe(found);
  });
});

describe('a scope pill on Comments and descriptions', () => {
  it('picks where to look, the words plain again', () => {
    expect(commentScope('comment:idempotency')).toEqual({
      query: 'idempotency',
      places: ['comment'],
    });
    expect(commentScope('is:open description:retry')).toEqual({
      query: 'is:open retry',
      places: ['description'],
    });
    expect(commentScope('summary:retry').places).toEqual([]);
    expect(commentScope('retry')).toEqual({
      query: 'retry',
      places: ['comment', 'description'],
    });
  });
});

describe('chips', () => {
  it('counts each kind and steps round the chips', () => {
    expect(
      searchCounts({ issues: [MockIssue()], comments: [], decisions: [] }),
    ).toEqual({ issues: 1, comments: 0, decisions: 0 });
    expect(nextChip('all', 1)).toBe('issues');
    expect(nextChip('all', -1)).toBe('decisions');
  });
});
