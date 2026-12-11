// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { MockIssueRow } from '../../../test/rows';
import { createIssueRepository, type IssueRow } from '../issues';

const row = (key: string, fields: Partial<IssueRow> = {}) =>
  MockIssueRow({ key, ...fields });

describe('issues on a real schema', () => {
  it('keeps a list as replaced, and the issues it left stored', () => {
    const issues = createIssueRepository(testDatabase());
    issues.upsertRows([row('NW-1'), row('NW-2')]);
    issues.replaceList('assigned', [row('NW-1'), row('NW-2')]);
    expect(
      issues
        .list('assigned')
        .map((one) => one.key)
        .sort(),
    ).toEqual(['NW-1', 'NW-2']);

    issues.replaceList('assigned', [row('NW-2')]);
    expect(issues.list('assigned').map((one) => one.key)).toEqual(['NW-2']);
    // Stored issues are never deleted: NW-1 is still found by key.
    expect(issues.row('NW-1')?.key).toBe('NW-1');
  });
});

describe('reading several lists', () => {
  const seeded = () => {
    const issues = createIssueRepository(testDatabase());
    issues.replaceList('involved', [
      row('NW-2', { epic_key: 'NW-9', epic_summary: 'Epic' }),
      row('NW-1'),
    ]);
    issues.replaceList('mentioned', [row('NW-3', { project_key: 'AP' })]);
    issues.replaceList('needs-me', [row('NW-1'), row('NW-4')]);
    issues.replaceList('assigned', [
      row('NW-5', { epic_key: 'NW-8', epic_summary: 'Other epic' }),
      row('NW-6', { epic_key: 'NW-9', epic_summary: 'Epic' }),
      row('NW-7'),
    ]);
    issues.replaceList('epics', [row('NW-9'), row('NW-10')]);
    return issues;
  };
  const views = ['involved', 'mentioned', 'needs-me'] as const;

  it('reads the issues of the lists each once, in list order', () => {
    const issues = seeded();
    expect(issues.listKeys([...views])).toEqual([
      'NW-2',
      'NW-1',
      'NW-3',
      'NW-4',
    ]);
    const rows = issues.listsWithRaw([...views]);
    expect(rows.map((one) => one.issue.key)).toEqual([
      'NW-2',
      'NW-1',
      'NW-3',
      'NW-4',
    ]);
    expect(rows[0]).toEqual({
      issue: issues.byKeys(['NW-2']).get('NW-2'),
      raw: {},
    });
    expect(issues.listKeys(['drafts'])).toEqual([]);
  });

  it("reads the lists' projects", () => {
    expect(
      seeded()
        .listProjects([...views])
        .sort(),
    ).toEqual(['AP', 'NW']);
  });

  it("reads the epics of a list's issues, then a list of epics", () => {
    expect(seeded().epicKeys('assigned', 'epics')).toEqual([
      'NW-8',
      'NW-9',
      'NW-10',
    ]);
  });

  it('tells which issues are stored', () => {
    const issues = seeded();
    expect(issues.has('NW-1')).toBe(true);
    expect(issues.has('NW-99')).toBe(false);
    expect(issues.storedKeys(['NW-1', 'NW-99', 'NW-3'])).toEqual(
      new Set(['NW-1', 'NW-3']),
    );
  });
});

describe("an issue's payload facts", () => {
  const blocks = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
  const linked = (key: string, category: string) => ({
    key,
    fields: { status: { statusCategory: { key: category } } },
  });
  const raw = JSON.stringify({
    fields: {
      priority: { name: 'High' },
      reporter: {
        accountId: 'acc-1',
        displayName: 'Ana',
        avatarUrls: { '48x48': 'https://a/48.png', '24x24': 'x' },
      },
      duedate: '2026-11-05T10:00:00',
      issuelinks: [
        { type: blocks, inwardIssue: linked('NW-10', 'indeterminate') },
        { type: blocks, inwardIssue: linked('NW-11', 'done') },
        { type: blocks, outwardIssue: linked('NW-12', 'new') },
        { type: { name: 'Relates' }, outwardIssue: linked('NW-13', 'new') },
      ],
    },
  });

  it('reads priority, reporter, due date and links from the payload', () => {
    const issues = createIssueRepository(testDatabase());
    issues.replaceList('assigned', [
      row('NW-1', { raw }),
      row('NW-2', {
        raw: JSON.stringify({
          fields: {
            priority: { name: 3 },
            reporter: { accountId: 'acc-2' },
            duedate: '',
            issuelinks: 'none',
          },
        }),
      }),
    ]);
    issues.replaceList('mentioned', [row('NW-3', { raw: 'not json' })]);
    const [first, second] = issues.list('assigned');
    const [third] = issues.list('mentioned');
    expect(first).toMatchObject({
      key: 'NW-1',
      priority: 'High',
      reporter: { id: 'acc-1', name: 'Ana', avatarUrl: 'https://a/48.png' },
      dueDate: '2026-11-05',
      links: 4,
      blockedBy: ['NW-10'],
      blocks: ['NW-12'],
    });
    expect(second.reporter).toEqual({ id: 'acc-2', name: 'acc-2' });
    for (const fact of ['priority', 'dueDate', 'links', 'blockedBy', 'blocks'])
      expect(second).not.toHaveProperty(fact);
    expect(third).toEqual(
      expect.not.objectContaining({ priority: expect.anything() }),
    );
    expect(third.reporter).toBeUndefined();

    // Every read of an issue shows it the same.
    expect(issues.byKeys(['NW-1']).get('NW-1')).toEqual(first);
    expect(issues.withRaw('NW-1')).toMatchObject({
      issue: first,
      raw: JSON.parse(raw),
    });
    expect(issues.listWithRaw('assigned')[0]).toEqual({
      issue: first,
      raw: JSON.parse(raw),
    });
  });
});

describe("an issue's payload fields", () => {
  it('finds the first of the fields the payload has, even empty', () => {
    const issues = createIssueRepository(testDatabase());
    issues.upsertRows([
      row('NW-1', {
        raw: JSON.stringify({ fields: { cf_2: null, cf_3: 5 } }),
      }),
    ]);
    expect(issues.firstField('NW-1', ['cf_1', 'cf_3', 'cf_2'])).toBe('cf_3');
    expect(issues.firstField('NW-1', ['cf_2', 'cf_3'])).toBe('cf_2');
    expect(issues.firstField('NW-1', ['cf_1'])).toBeNull();
    expect(issues.firstField('NW-9', ['cf_3'])).toBeNull();
    expect(issues.firstField('NW-1', [])).toBeNull();
  });
});

describe('a text field of several issues', () => {
  it('reads the values that are text, by key', () => {
    const issues = createIssueRepository(testDatabase());
    issues.replaceList('assigned', [
      row('NW-1', {
        raw: JSON.stringify({ fields: { customfield_1: '2026-11-03' } }),
      }),
      row('NW-2', { raw: JSON.stringify({ fields: { customfield_1: null } }) }),
      row('NW-3', { raw: JSON.stringify({ fields: { customfield_1: 4 } }) }),
      row('NW-4', { raw: 'not json' }),
    ]);
    expect(
      issues.textField(
        ['NW-1', 'NW-2', 'NW-3', 'NW-4', 'NW-9'],
        'customfield_1',
      ),
    ).toEqual(new Map([['NW-1', '2026-11-03']]));
    expect(issues.textField([], 'customfield_1')).toEqual(new Map());
  });
});

describe('the fix versions of several issues', () => {
  it('reads their names in Jira’s order, by key, those with any only', () => {
    const issues = createIssueRepository(testDatabase());
    const versions = (fixVersions: unknown) =>
      JSON.stringify({ fields: { fixVersions } });
    issues.replaceList('assigned', [
      row('NW-1', {
        raw: versions([{ name: '4.12' }, { name: '4.9' }, { name: '4.12' }]),
      }),
      row('NW-2', { raw: versions([]) }),
      row('NW-3', { raw: versions(null) }),
      row('NW-4', { raw: versions([{ id: '7' }, 'loose', 3]) }),
      row('NW-6', { raw: versions('4.9') }),
      row('NW-5', { raw: 'not json' }),
    ]);
    expect(
      issues.fixVersions([
        'NW-1',
        'NW-2',
        'NW-3',
        'NW-4',
        'NW-5',
        'NW-6',
        'NW-9',
      ]),
    ).toEqual(new Map([['NW-1', ['4.12', '4.9']]]));
    expect(issues.fixVersions([])).toEqual(new Map());
  });
});

describe("a list's entries and size", () => {
  it('reads the entries of the keys asked, and counts the list', () => {
    const issues = createIssueRepository(testDatabase());
    issues.replaceList('involved', [row('NW-1'), row('NW-2'), row('NW-3')]);
    issues.replaceList('assigned', [row('NW-4')]);
    expect(
      issues
        .entries('involved', ['NW-3', 'NW-1', 'NW-4'])
        .sort((a, b) => a.position - b.position),
    ).toEqual([
      { key: 'NW-1', position: 0, at: null },
      { key: 'NW-3', position: 2, at: null },
    ]);
    expect(issues.entries('involved')).toHaveLength(3);
    expect(issues.count('involved')).toBe(3);
    expect(issues.count('drafts')).toBe(0);
  });
});

describe('what changed since it was opened', () => {
  it('is what someone else did after the last look, never an unopened issue', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    issues.replaceList('assigned', [row('NW-1'), row('NW-2'), row('NW-3')]);
    const event = (id: string, key: string, actor: string, at: number) =>
      db
        .prepare(
          `INSERT INTO inbox_events (id, issue_key, type, actor_id, at, payload)
           VALUES (?, ?, 'comment', ?, ?, '{}')`,
        )
        .run(id, key, actor, at);
    issues.markSeen('NW-1', 100);
    issues.markSeen('NW-2', 100);
    event('a', 'NW-1', 'ana', 150);
    // Only the user's own change since the look.
    event('b', 'NW-2', 'me', 150);
    event('c', 'NW-2', 'ana', 50);
    // Never opened: nothing to compare with.
    event('d', 'NW-3', 'ana', 150);
    expect([
      ...issues.changedSinceSeen(['NW-1', 'NW-2', 'NW-3'], 'me'),
    ]).toEqual(['NW-1']);
    expect(issues.changedSinceSeen([], 'me').size).toBe(0);
  });
});

describe('renaming a created issue to its Jira key', () => {
  it('settles even when a sync already stored the Jira key', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    issues.replaceList('assigned', [row('NEW-1')]);
    issues.markSeen('NEW-1', 1);
    // A sync read the created issue before its create settled.
    issues.replaceList('assigned', [row('NEW-1'), row('NW-5')]);
    issues.markSeen('NW-5', 2);

    issues.rename('NEW-1', 'NW-5', '10005');

    expect(issues.has('NEW-1')).toBe(false);
    expect(issues.row('NW-5')?.id).toBe('10005');
    expect(issues.list('assigned').map((one) => one.key)).toEqual(['NW-5']);
    expect(db.prepare('SELECT key FROM issue_seen ORDER BY key').all()).toEqual(
      [{ key: 'NW-5' }],
    );
  });
});

describe('a row from Jira older than the one stored', () => {
  it('leaves the later copy, and takes the same or a later one', () => {
    const issues = createIssueRepository(testDatabase());
    issues.upsertRows([row('NW-1', { summary: 'Pushed', updated_at: 20 })]);
    // A list read begun before the push lands after it.
    issues.replaceList('assigned', [
      row('NW-1', { summary: 'Before', updated_at: 10 }),
    ]);
    expect(issues.row('NW-1')?.summary).toBe('Pushed');
    expect(issues.list('assigned').map((one) => one.key)).toEqual(['NW-1']);

    issues.upsertRows([row('NW-1', { summary: 'Later', updated_at: 30 })]);
    expect(issues.row('NW-1')?.summary).toBe('Later');
  });
});
