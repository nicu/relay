// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dayStart, HOUR_MS } from '../../../shared/calendar';
import { testDatabase } from '../../../test/db';
import { createInboxRepository } from '../../db/inbox';
import { createIssueRepository, type IssueRow } from '../../db/issues';
import { createPeopleRepository } from '../../db/people';
import { createHandoverQueries, handoverCode } from '../handover-queries';

// Thu 19 Nov 2026; Fri 20 Nov off.
const THURSDAY = '2026-11-19';
const ME = { id: 'me-1', name: 'Alex Morgan' };
const TOM = { id: 'tom-1', name: 'Tom Reyes' };
const SAM = { id: 'sam-1', name: 'Sam Lee' };
const PRIYA = { id: 'priya-1', name: 'Priya Nair' };
const at = (hour: number) => dayStart(THURSDAY) + hour * HOUR_MS;

const status = {
  progress: { id: '3', name: 'In Progress', category: 'indeterminate' },
  review: { id: '4', name: 'In Review', category: 'indeterminate' },
} as const;

const row = (
  key: string,
  who: { id: string; name: string },
  extra: { review?: boolean; links?: object[] } = {},
): IssueRow => {
  const shown = extra.review ? status.review : status.progress;
  return {
    key,
    id: key.replace(/\D/g, ''),
    project_key: 'NW',
    summary: `${key} summary`,
    status_id: shown.id,
    status_name: shown.name,
    status_category: shown.category,
    issue_type: 'Task',
    parent_key: null,
    parent_summary: null,
    epic_key: null,
    epic_summary: null,
    assignee_id: who.id,
    created_at: 1,
    updated_at: 1,
    raw: JSON.stringify({
      key,
      fields: {
        assignee: { accountId: who.id, displayName: who.name },
        ...(extra.links ? { issuelinks: extra.links } : {}),
      },
    }),
  };
};

const blocks = (other: string) => ({
  id: '1',
  type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
  outwardIssue: {
    key: other,
    fields: { status: { statusCategory: { key: 'indeterminate' } } },
  },
});

function world() {
  const db = testDatabase();
  const issues = createIssueRepository(db);
  const people = createPeopleRepository(db);
  const queries = createHandoverQueries({
    issues,
    events: createInboxRepository(db),
    details: {
      comments: (key) =>
        key === 'NW-118'
          ? [
              {
                id: 'c1',
                author: ME,
                body: 'Done.',
                createdAt: at(-48),
                updatedAt: at(-48),
              },
            ]
          : [],
      developments: () =>
        new Map([
          [
            'NW-204',
            {
              branches: [{ name: 'nw-204-backoff' }],
              pullRequests: [],
              commits: { count: 2 },
              syncedAt: 1,
            },
          ],
        ]),
    },
    versions: (project) =>
      project === 'NW' ? [{ name: '2.4.0', releaseDate: '2026-11-20' }] : [],
    calendar: () => ({
      workingDays: [1, 2, 3, 4, 5],
      daysOff: [{ start: '2026-11-20', end: '2026-11-20' }],
    }),
    me: () => ME.id,
    person: (id) => people.byId(id),
  });
  return { db, issues, queries };
}

describe('the handover query on a real schema', () => {
  it('names who waits on which of the user’s issues, from what is stored', async () => {
    const { db, issues, queries } = world();
    // Tom's, kept by a list of its own (the project's page).
    issues.addToList('tabs', [row('NW-212', TOM)]);
    issues.replaceList('assigned', [
      row('NW-204', ME, { links: [blocks('NW-212')] }),
      row('NW-112', ME, { review: true }),
      row('NW-118', ME),
      row('NW-220', ME),
    ]);
    createInboxRepository(db).upsertEvents([
      {
        id: 'e1',
        issueKey: 'NW-112',
        type: 'assigned',
        actor: SAM,
        at: at(-72),
        fromId: SAM.id,
        toId: ME.id,
      },
      {
        id: 'e2',
        issueKey: 'NW-118',
        type: 'mention',
        actor: PRIYA,
        at: at(-1),
      },
    ]);

    const { data } = await queries.handover({ date: THURSDAY });
    expect(data.absence).toEqual({
      start: '2026-11-20',
      end: '2026-11-20',
      back: '2026-11-23',
    });
    expect(
      data.waiting.map((item) => [item.key, item.reasons[0].label]),
    ).toEqual([
      ['NW-204', 'Blocks NW-212 (Tom Reyes)'],
      ['NW-112', 'Sam Lee asked your review'],
      ['NW-118', 'Priya Nair mentioned you'],
    ]);
    expect(data.onlyYou.map((item) => item.key)).toEqual(['NW-220']);
    expect(data.waiting[0].code).toEqual({ branch: 'nw-204-backoff' });
    expect(data.waiting[0].draft).toContain('Branch `nw-204-backoff`.');
  });
});

describe('handoverCode', () => {
  it('is merged by its pull request, unknown without one', () => {
    const pr = (state: 'open' | 'merged') => ({
      branches: [{ name: 'b' }],
      pullRequests: [{ id: '1', title: 't', status: state }],
      commits: { count: 1 },
      syncedAt: 1,
    });
    expect(handoverCode(pr('merged'))).toEqual({ branch: 'b', merged: true });
    expect(handoverCode(pr('open'))).toEqual({ branch: 'b', merged: false });
    expect(handoverCode(undefined)).toBeUndefined();
  });

  it('carries the releases it’s in, with their dates', () => {
    const releases = [{ name: '2.4.0', date: '2026-11-20', released: false }];
    expect(handoverCode(undefined, releases)).toEqual({ releases });
  });
});
