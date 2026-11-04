// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { canonicalJson } from '../../../../shared/knowledge/hash';
import {
  issueItems,
  toChangelogItem,
  toCommentItem,
  toComponentItem,
  toIssueItem,
  toVersionItem,
} from '../jira-items';

const SOFIA = {
  self: 'https://acme.atlassian.net/rest/api/3/user?accountId=acc-sofia',
  accountId: 'acc-sofia',
  displayName: 'Sofia Reyes',
  active: true,
  timeZone: 'Europe/Madrid',
  accountType: 'atlassian',
};
const LIAM = { ...SOFIA, accountId: 'acc-liam', displayName: 'Liam Chen' };

const description = {
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Acceptance criteria' }],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Amex cards must go through 3DS' },
              ],
            },
          ],
        },
      ],
    },
  ],
};

/** `GET /search/jql` with the knowledge fields and `expand=changelog`. */
const PAY_7 = {
  expand: 'renderedFields,names,schema,operations,changelog',
  id: '10007',
  self: 'https://acme.atlassian.net/rest/api/3/issue/10007',
  key: 'PAY-7',
  changelog: {
    startAt: 0,
    maxResults: 2,
    total: 2,
    histories: [
      {
        id: '20051',
        author: LIAM,
        created: '2026-07-02T14:10:00.000+0000',
        items: [
          {
            field: 'Fix Version',
            fieldtype: 'jira',
            fieldId: 'fixVersions',
            from: null,
            fromString: null,
            to: '10301',
            toString: '2.3.2',
          },
          {
            field: 'Rank',
            fieldtype: 'custom',
            fieldId: 'customfield_10019',
            from: '',
            fromString: '',
            to: '',
            toString: 'Ranked higher',
          },
        ],
      },
      {
        id: '20040',
        author: SOFIA,
        created: '2026-06-20T09:00:00.000+0000',
        items: [
          {
            field: 'status',
            fieldtype: 'jira',
            fieldId: 'status',
            from: '10000',
            fromString: 'To Do',
            to: '10001',
            toString: 'In Progress',
          },
          {
            field: 'labels',
            fieldtype: 'jira',
            fieldId: 'labels',
            from: null,
            fromString: '',
            to: null,
            toString: 'cards',
          },
        ],
      },
    ],
  },
  fields: {
    summary: 'Amex goes through 3DS',
    issuetype: { id: '10001', name: 'Story', subtask: false },
    status: {
      id: '10002',
      name: 'Done',
      statusCategory: { id: 3, key: 'done', name: 'Done' },
    },
    resolution: { id: '10000', name: 'Done' },
    fixVersions: [
      { id: '10301', name: '2.3.2', released: true, archived: false },
    ],
    components: [{ id: '10100', name: 'Payments' }, { name: 'Checkout' }],
    labels: ['cards', '3ds'],
    parent: {
      id: '10001',
      key: 'PAY-1',
      fields: { summary: 'Cards', issuetype: { name: 'Epic' } },
    },
    project: { id: '10000', key: 'PAY', name: 'Payments' },
    reporter: SOFIA,
    updated: '2026-07-02T14:10:00.000+0000',
    description,
    comment: {
      comments: [],
      self: '',
      maxResults: 0,
      total: 0,
      startAt: 0,
    },
  },
};

const comment = {
  self: 'https://acme.atlassian.net/rest/api/3/issue/10007/comment/10012',
  id: '10012',
  author: SOFIA,
  body: {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Mastercard too, please.' }],
      },
    ],
  },
  updateAuthor: SOFIA,
  created: '2026-06-21T10:00:00.000+0000',
  updated: '2026-06-22T08:30:00.000+0000',
  jsdPublic: true,
};

describe('Jira JSON as knowledge items', () => {
  it('maps an issue with its fields, ADF description and reporter', () => {
    expect(toIssueItem(PAY_7)).toEqual({
      id: 'jira:PAY-7',
      source: 'jira',
      kind: 'jira.issue',
      occurredAt: Date.parse('2026-07-02T14:10:00Z'),
      author: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
      content: {
        key: 'PAY-7',
        project: 'PAY',
        summary: 'Amex goes through 3DS',
        issueType: 'Story',
        status: { name: 'Done', category: 'done' },
        resolution: 'Done',
        fixVersions: ['2.3.2'],
        components: ['Checkout', 'Payments'],
        labels: ['3ds', 'cards'],
        epicKey: 'PAY-1',
        description,
      },
    });
  });

  it('reads an open issue with nothing set', () => {
    const item = toIssueItem({
      id: '10040',
      key: 'PAY-40',
      fields: {
        summary: 'Remove the newFlow flag',
        issuetype: { name: 'Task' },
        status: {
          name: 'To Do',
          statusCategory: { key: 'new' },
        },
        resolution: null,
        fixVersions: [],
        components: [],
        labels: [],
        project: { key: 'PAY' },
        reporter: null,
        updated: '2026-10-01T08:00:00.000+0000',
        description: null,
      },
    });
    expect(item?.author).toBeNull();
    expect(item?.content).toMatchObject({
      status: { name: 'To Do', category: 'new' },
      resolution: null,
      epicKey: null,
      description: null,
    });
    expect(toIssueItem({ fields: {} })).toBeNull();
  });

  it('gives the same bytes whatever order Jira lists things in', () => {
    const shuffled = {
      ...PAY_7,
      fields: {
        ...PAY_7.fields,
        labels: ['3ds', 'cards'],
        components: [...PAY_7.fields.components].reverse(),
      },
      changelog: {
        ...PAY_7.changelog,
        histories: [...PAY_7.changelog.histories].reverse(),
      },
    };
    const of = (dto: typeof PAY_7) =>
      canonicalJson(
        issueItems({
          issue: dto,
          comments: [],
          histories: dto.changelog.histories,
        }),
      );
    expect(of(shuffled)).toBe(of(PAY_7));
  });

  it('maps a comment, as of its last edit', () => {
    expect(toCommentItem('PAY-7', comment)).toEqual({
      id: 'jira:PAY-7#comment/10012',
      source: 'jira',
      kind: 'jira.comment',
      occurredAt: Date.parse('2026-06-22T08:30:00Z'),
      author: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
      content: { issueKey: 'PAY-7', body: comment.body },
    });
    expect(toCommentItem('PAY-7', { body: comment.body })).toBeNull();
  });

  it('keeps the followed changelog fields, oldest first', () => {
    const item = toChangelogItem('PAY-7', PAY_7.changelog.histories);
    expect(item).toMatchObject({
      id: 'jira:PAY-7#changelog',
      kind: 'jira.changelog',
      occurredAt: Date.parse('2026-07-02T14:10:00Z'),
      author: null,
    });
    expect(item?.content.entries).toEqual([
      {
        id: '20040',
        at: Date.parse('2026-06-20T09:00:00Z'),
        author: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
        field: 'status',
        from: 'To Do',
        to: 'In Progress',
      },
      {
        id: '20040',
        at: Date.parse('2026-06-20T09:00:00Z'),
        author: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
        field: 'labels',
        from: '',
        to: 'cards',
      },
      {
        id: '20051',
        at: Date.parse('2026-07-02T14:10:00Z'),
        author: { kind: 'jira', value: 'acc-liam', name: 'Liam Chen' },
        field: 'Fix Version',
        from: null,
        to: '2.3.2',
      },
    ]);
    // Only a board's reordering: nothing knowledge follows.
    expect(
      toChangelogItem(
        'PAY-7',
        [PAY_7.changelog.histories[0]].map((h) => ({
          ...h,
          items: h.items.filter((one) => one.field === 'Rank'),
        })),
      ),
    ).toBeNull();
  });

  it('puts an issue, its comments and its changelog in one set', () => {
    expect(
      issueItems({
        issue: PAY_7,
        comments: [comment],
        histories: PAY_7.changelog.histories,
      }).map((item) => item.id),
    ).toEqual([
      'jira:PAY-7',
      'jira:PAY-7#comment/10012',
      'jira:PAY-7#changelog',
    ]);
  });

  it('maps versions, released, archived or unscheduled', () => {
    expect(
      toVersionItem('PAY', {
        self: 'https://acme.atlassian.net/rest/api/3/version/10301',
        id: '10301',
        description: '',
        name: '2.3.2',
        archived: false,
        released: true,
        releaseDate: '2026-07-15',
        userReleaseDate: '15/Jul/26',
        projectId: 10000,
      } as Parameters<typeof toVersionItem>[1]),
    ).toEqual({
      id: 'jira:version/PAY/2.3.2',
      source: 'jira',
      kind: 'jira.version',
      occurredAt: Date.parse('2026-07-15T00:00:00Z'),
      author: null,
      content: {
        project: 'PAY',
        name: '2.3.2',
        releaseDate: '2026-07-15',
        released: true,
      },
    });
    expect(
      toVersionItem('PAY', { id: '10400', name: '2.5.0', archived: true }),
    ).toMatchObject({
      occurredAt: 0,
      content: { releaseDate: null, released: false },
    });
  });

  it('maps components with their lead', () => {
    expect(
      toComponentItem('PAY', {
        id: '10100',
        name: 'Checkout',
        lead: SOFIA,
        assigneeType: 'PROJECT_LEAD',
        project: 'PAY',
      } as Parameters<typeof toComponentItem>[1]),
    ).toEqual({
      id: 'jira:component/PAY/Checkout',
      source: 'jira',
      kind: 'jira.component',
      occurredAt: 0,
      author: null,
      content: {
        project: 'PAY',
        name: 'Checkout',
        lead: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
      },
    });
    expect(
      toComponentItem('PAY', { name: 'Refunds' })?.content.lead,
    ).toBeNull();
  });
});
