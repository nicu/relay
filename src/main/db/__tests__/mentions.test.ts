// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createMentionQueries } from '../../data/mention-queries';
import { toIssueRow } from '../../jira/issues';
import {
  issueDto,
  issueHarness,
} from '../../sync/__tests__/issue-data-harness';
import type { IssueCommentRow } from '../issue-details';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

const T0 = Date.UTC(2026, 10, 1);

const comment = (
  issueKey: string,
  id: string,
  body: string,
): IssueCommentRow => ({
  id,
  issue_key: issueKey,
  author_id: 'ana',
  author_name: 'Ana Pop',
  author_avatar: null,
  body_md: body,
  created_at: T0,
  updated_at: T0,
});

const linkTo = (key: string) => ({
  issuelinks: [
    {
      id: '10',
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      outwardIssue: { key },
    },
  ],
});

/** NW-1 to NW-4 stored; NW-3 links to NW-1, NW-4 is NW-1's subtask. */
function stored() {
  const h = issueHarness();
  h.data.issues.upsertRows(
    [
      issueDto('NW-1'),
      issueDto('NW-2'),
      issueDto('NW-3', linkTo('NW-1')),
      issueDto('NW-4', { parent: { key: 'NW-1', fields: { summary: 'One' } } }),
    ].flatMap((dto) => toIssueRow(dto) ?? []),
  );
  /** What the indexing job does after a change (features/indexing.ts). */
  const indexed = () => {
    h.data.mentions.catchUp();
    h.data.search.catchUp();
  };
  const details = (
    key: string,
    description: string,
    comments: IssueCommentRow[] = [],
    fields?: Record<string, { md: string }>,
  ) => {
    h.data.issueDetails.replace(
      {
        key,
        description_md: description,
        comments,
        attachments: [],
        ...(fields && { rich_fields: JSON.stringify(fields) }),
      },
      T0,
    );
    indexed();
  };
  indexed();
  return { ...h, details, indexed };
}

describe('mentions', () => {
  it('finds every stored place that names a key, but the issue itself', () => {
    const { data, details } = stored();
    details(
      'NW-2',
      'Prices come from the NW-1 import. NW-1 again, and NW-2 itself.',
      [comment('NW-2', '100', 'Blocked until NW-1 ships.')],
      { customfield_1: { md: 'Test after NW-1.' } },
    );
    details('NW-1', 'Names NW-2 back.');

    const places = data.mentions.of('NW-1');
    expect(
      places.map((place) => [place.issue.key, place.kind, place.sourceId]),
    ).toEqual([
      ['NW-2', 'description', ''],
      ['NW-2', 'field', 'customfield_1'],
      ['NW-2', 'comment', '100'],
    ]);
    // Where the key first is, and the place's text for its excerpt.
    expect(places[0].offset).toBe('Prices come from the '.length);
    expect(places[2]).toMatchObject({
      text: 'Blocked until NW-1 ships.',
      author: 'Ana Pop',
    });
    expect(data.mentions.of('NW-2').map((place) => place.issue.key)).toEqual([
      'NW-1',
    ]);
  });

  it('follows the text: an edit, a new comment, a deleted issue', () => {
    const { data, details, indexed } = stored();
    details('NW-2', 'Nothing yet.');
    expect(data.mentions.of('NW-1')).toEqual([]);

    details('NW-2', 'Now it names NW-1.', [
      comment('NW-2', '101', 'And NW-1 here.'),
    ]);
    expect(data.mentions.of('NW-1').map((place) => place.kind)).toEqual([
      'description',
      'comment',
    ]);

    details('NW-2', 'Not any more.');
    expect(data.mentions.of('NW-1')).toEqual([]);

    details('NW-2', 'NW-1 again.');
    expect(data.mentions.of('NW-1')).toHaveLength(1);
    data.issues.forget('NW-2');
    indexed();
    expect(data.mentions.of('NW-1')).toEqual([]);
  });

  it('says whether the mentioning issue is linked to it either way', () => {
    const { data, details } = stored();
    details('NW-2', 'See NW-1.');
    details('NW-3', 'See NW-1.');
    details('NW-4', 'See NW-1.');
    details('NW-1', 'See NW-3.');
    const linked = (key: string) =>
      Object.fromEntries(
        data.mentions.of(key).map((place) => [place.issue.key, place.linked]),
      );
    // NW-3 holds the link; NW-4 is a subtask of NW-1.
    expect(linked('NW-1')).toEqual({
      'NW-2': false,
      'NW-3': true,
      'NW-4': true,
    });
    // Seen from NW-3: the link NW-3 holds still counts.
    expect(linked('NW-3')).toEqual({ 'NW-1': true });
  });

  it('reads the backlinks as indexed: a change shows once caught up', () => {
    const { data, details } = stored();
    details('NW-2', 'Nothing yet.');
    data.issueDetails.replace(
      {
        key: 'NW-2',
        description_md: 'Names NW-1.',
        comments: [],
        attachments: [],
      },
      T0,
    );
    // Reads never index (they may run on a read-only connection).
    expect(data.mentions.of('NW-1')).toEqual([]);
    expect(data.mentions.catchUp(1)).toBe(1);
    expect(data.mentions.catchUp(1)).toBe(0);
    expect(data.mentions.of('NW-1').map((place) => place.issue.key)).toEqual([
      'NW-2',
    ]);
  });

  it('answers `mentioned:` searches', () => {
    const { data, details } = stored();
    details('NW-2', 'See NW-1.');
    details('NW-3', 'Nothing.');
    expect(data.search.search('mentioned:NW-1', 10).map((i) => i.key)).toEqual([
      'NW-2',
    ]);
    expect(
      data.search
        .search('mentioned:nw-1 -has:link', 10)
        .map((issue) => issue.key),
    ).toEqual(['NW-2']);
    expect(
      data.search.search('-mentioned:NW-1', 10).map((issue) => issue.key),
    ).not.toContain('NW-2');
  });
});

describe('the issueMentions query', () => {
  it('labels each place, marks the key, and adds the commits naming it', async () => {
    const { data, details } = stored();
    details(
      'NW-2',
      'Prices come from the NW-1 import.',
      [comment('NW-2', '100', 'Blocked until NW-1 ships.')],
      { customfield_1: { md: 'Test after NW-1.' } },
    );
    const queries = createMentionQueries({
      mentions: data.mentions,
      richTextFields: () => [{ id: 'customfield_1', name: 'Testing' }],
      issueCode: async () => ({
        data: {
          commits: [
            {
              repo: 'northwind',
              sha: 'abc1234',
              subject: 'NW-1 Parse columns',
              at: T0,
            },
          ],
        } as never,
        syncedAt: T0,
      }),
    });
    const { data: mentions } = await queries.issueMentions({ key: 'NW-1' });
    expect(
      mentions.map(({ source, label, linked }) => [source, label, linked]),
    ).toEqual([
      ['description', 'Description', false],
      ['field', 'Testing', false],
      ['comment', 'Comment by Ana Pop', false],
      ['commit', 'NW-1 Parse columns', true],
    ]);
    expect(mentions[0].excerpt).toEqual([
      { text: 'Prices come from the ' },
      { text: 'NW-1', hit: true },
      { text: ' import.' },
    ]);
    expect(mentions[0].issue).toMatchObject({ key: 'NW-2', type: 'Task' });
    expect(mentions[3].commit).toEqual({ repo: 'northwind', sha: 'abc1234' });
  });

  it('answers without commits when product knowledge can’t', async () => {
    const { data, details } = stored();
    details('NW-2', 'See NW-1.');
    const queries = createMentionQueries({
      mentions: data.mentions,
      richTextFields: () => [],
      issueCode: () => Promise.reject(new Error('Not running')),
    });
    const { data: mentions } = await queries.issueMentions({ key: 'NW-1' });
    expect(mentions.map((mention) => mention.source)).toEqual(['description']);
  });
});
