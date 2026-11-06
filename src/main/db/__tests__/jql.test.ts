// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import type { AppContext } from '../../core/context';
import { seedDemo } from '../../demo/seed';
import { toIssueRow } from '../../jira/issues';
import {
  issueDto,
  issueHarness,
} from '../../sync/__tests__/issue-data-harness';
import { createSettings } from '../settings';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

// Wednesday 4 November 2026, 15:30 local: the demo is seeded relative to it.
const NOW = new Date(2026, 10, 4, 15, 30);

const ALL = [
  'NW-100',
  'NW-112',
  'NW-118',
  'NW-121',
  'NW-124',
  'NW-127',
  'NW-200',
  'NW-204',
  'NW-209',
  'NW-212',
  'NW-215',
  'NW-220',
  'NW-221',
];
const MINE = [
  'NW-112',
  'NW-118',
  'NW-121',
  'NW-204',
  'NW-209',
  'NW-215',
  'NW-220',
  'NW-221',
];
const except = (...keys: string[]) => ALL.filter((key) => !keys.includes(key));

/**
 * The demo's team (Northwind, src/main/demo/seed.ts) and what Jira would
 * answer for each query on it: keys sorted, or in order (`ordered`) where
 * the query orders them.
 */
const CORPUS: { jql: string; keys: string[]; ordered?: boolean }[] = [
  { jql: 'project = NW', keys: ALL },
  { jql: 'project = Northwind', keys: ALL },
  { jql: 'project = NW AND status != Done', keys: except('NW-124', 'NW-215') },
  {
    jql: 'assignee = currentUser() AND statusCategory != Done ORDER BY key',
    keys: [
      'NW-112',
      'NW-118',
      'NW-121',
      'NW-204',
      'NW-209',
      'NW-220',
      'NW-221',
    ],
    ordered: true,
  },
  // APP-16: OR, which the filter bar's fields can't say.
  { jql: 'assignee = currentUser() OR reporter = currentUser()', keys: MINE },
  {
    jql: 'assignee in (currentUser(), "Tom Becker")',
    keys: [...MINE, 'NW-200', 'NW-212'].sort(),
  },
  { jql: 'assignee = demo-sam', keys: ['NW-127'] },
  { jql: 'assignee is EMPTY', keys: [] },
  { jql: 'reporter = "Priya Nair" AND type = Epic', keys: ['NW-100'] },
  { jql: 'type = Bug', keys: ['NW-215', 'NW-221'] },
  {
    jql: 'issuetype in (Task, Bug) AND status = "In Progress"',
    keys: ['NW-127', 'NW-220'],
  },
  {
    jql: 'status in ("In Review", "to do")',
    keys: ['NW-112', 'NW-121', 'NW-209', 'NW-212', 'NW-221'],
  },
  { jql: 'status = 10001', keys: ['NW-112', 'NW-212'] },
  // A name is the whole name, not its start.
  { jql: 'status = "In"', keys: [] },
  {
    jql: 'statusCategory = "In Progress" AND type != Epic',
    keys: ['NW-112', 'NW-118', 'NW-127', 'NW-204', 'NW-212', 'NW-220'],
  },
  {
    jql: '"Epic Link" = NW-100',
    keys: ['NW-112', 'NW-118', 'NW-121', 'NW-124', 'NW-127', 'NW-221'],
  },
  {
    jql: '"Epic Link" = "Supplier portal"',
    keys: ['NW-112', 'NW-118', 'NW-121', 'NW-124', 'NW-127', 'NW-221'],
  },
  {
    jql: 'parent = NW-200',
    keys: ['NW-204', 'NW-209', 'NW-212', 'NW-215'],
  },
  { jql: 'parent is EMPTY', keys: ['NW-100', 'NW-200', 'NW-220'] },
  { jql: 'labels = customer-reported', keys: ['NW-215', 'NW-221'] },
  // Like Jira, != never matches an empty field.
  { jql: 'labels != customer-reported', keys: [] },
  {
    jql: 'labels is EMPTY AND type != Epic',
    keys: except('NW-100', 'NW-200', 'NW-215', 'NW-221'),
  },
  {
    jql: 'priority = High',
    keys: ['NW-112', 'NW-124', 'NW-204', 'NW-212'],
  },
  { jql: 'priority > Medium', keys: ['NW-112', 'NW-124', 'NW-204', 'NW-212'] },
  { jql: 'priority is EMPTY', keys: ['NW-100', 'NW-200'] },
  {
    jql: 'summary ~ supplier',
    keys: ['NW-100', 'NW-112', 'NW-121', 'NW-124', 'NW-127', 'NW-221'],
  },
  { jql: 'summary ~ "price list"', keys: ['NW-112', 'NW-118'] },
  {
    jql: 'summary ~ "supp*"',
    keys: ['NW-100', 'NW-112', 'NW-121', 'NW-124', 'NW-127', 'NW-221'],
  },
  { jql: 'comment ~ backoff', keys: ['NW-204'] },
  { jql: 'text ~ backoff', keys: ['NW-204'] },
  { jql: 'description ~ cent', keys: ['NW-221'] },
  {
    jql: 'summary !~ supplier AND type != Epic',
    keys: except(
      'NW-100',
      'NW-200',
      'NW-112',
      'NW-121',
      'NW-124',
      'NW-127',
      'NW-221',
    ),
  },
  {
    jql: 'created >= -15d',
    keys: ['NW-209', 'NW-212', 'NW-220', 'NW-221'],
  },
  {
    jql: 'created < startOfDay(-30)',
    keys: ['NW-100', 'NW-112', 'NW-124', 'NW-200'],
  },
  { jql: 'resolved >= startOfWeek()', keys: ['NW-124', 'NW-215'] },
  { jql: 'resolution = Unresolved', keys: except('NW-124', 'NW-215') },
  { jql: 'due <= endOfMonth(+1)', keys: ['NW-100', 'NW-200'] },
  { jql: 'due < "2026-12-01"', keys: ['NW-100'] },
  {
    jql: 'key in (NW-112, nw-204, NW-999)',
    keys: ['NW-112', 'NW-204'],
  },
  { jql: 'key > NW-215', keys: ['NW-220', 'NW-221'] },
  {
    jql: 'NOT (status = Done OR type = Epic)',
    keys: except('NW-124', 'NW-215', 'NW-100', 'NW-200'),
  },
  {
    jql: 'updated >= -150m ORDER BY updated ASC',
    keys: ['NW-121', 'NW-118', 'NW-112'],
    ordered: true,
  },
  {
    jql: 'project = NW AND type != Epic ORDER BY priority DESC, key ASC',
    keys: [
      'NW-112',
      'NW-124',
      'NW-204',
      'NW-212',
      'NW-118',
      'NW-121',
      'NW-127',
      'NW-209',
      'NW-215',
      'NW-220',
      'NW-221',
    ],
    ordered: true,
  },
  { jql: 'issue in watchedIssues()', keys: [] },
  { jql: 'attachments is not EMPTY', keys: [] },
  { jql: 'ORDER BY created', keys: ALL },
];

describe('JQL on the demo seed', () => {
  let harness: ReturnType<typeof issueHarness>;
  let dir: string;

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    dir = mkdtempSync(path.join(tmpdir(), 'relay-jql-'));
    const db = testDatabase();
    seedDemo({ db, settings: createSettings(db) } as AppContext, dir);
    harness = issueHarness({ db });
  });
  afterAll(() => {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  const run = (jql: string) => harness.data.search.jql(jql, { limit: 100 });

  it.each(CORPUS)('$jql', ({ jql, keys, ordered }) => {
    const result = run(jql);
    expect(result.error).toBeNull();
    expect(result.partial).toBe(false);
    const found = result.issues.map((issue) => issue.key);
    expect(ordered ? found : found.sort()).toEqual(keys);
  });

  it('says which clauses only Jira answers, and why', () => {
    const history = run('project = NW AND status WAS "In Progress"');
    expect(history.partial).toBe(true);
    expect(history.unsupported).toEqual([
      {
        clause: 'status WAS "In Progress"',
        reason: 'Relay keeps no history, so WAS is Jira’s to answer',
        start: 17,
        end: 41,
      },
    ]);
    // Everything that may match: every issue of the project.
    expect(history.issues).toHaveLength(ALL.length);

    const reasons = (jql: string) =>
      run(jql).unsupported.map((item) => [item.clause, item.reason]);
    expect(reasons('"Team size" > 3 AND type = Bug')).toEqual([
      ['"Team size" > 3', '“Team size” isn’t a field Relay keeps'],
    ]);
    expect(reasons('affectedVersion = 4.2')).toEqual([
      ['affectedVersion = 4.2', 'Relay doesn’t keep affectedVersion'],
    ]);
    expect(reasons('assignee in membersOf("devs")')[0][1]).toContain(
      'membersOf()',
    );
    expect(reasons('issue in issueHistory()')[0][1]).toContain(
      'issueHistory()',
    );
    expect(reasons('assignee changed AFTER -7d')[0][1]).toContain('CHANGED');
    expect(reasons('type = Bug ORDER BY rank')).toEqual([
      ['rank', 'Relay doesn’t keep the board’s rank'],
    ]);
  });

  it('keeps an unanswerable clause from narrowing, under NOT too', () => {
    const narrowed = run('type = Bug AND status was Done');
    expect(narrowed.issues.map((issue) => issue.key).sort()).toEqual([
      'NW-215',
      'NW-221',
    ]);
    const negated = run('type = Bug AND NOT status changed');
    expect(negated.issues.map((issue) => issue.key).sort()).toEqual([
      'NW-215',
      'NW-221',
    ]);
  });

  it('points at a value it can’t read', () => {
    expect(run('created > soon').error).toEqual({
      message: '“soon” isn’t a date: try "2026-10-21", -7d or startOfDay().',
      start: 10,
      end: 14,
    });
    expect(run('status =').error?.start).toBe(8);
    expect(run('priority > Urgent').error?.message).toContain('priorities');
  });

  it('keeps to a view’s issues, and leaves drafts out of Jira’s answer', () => {
    const within = harness.data.search.jql('type = Bug', {
      limit: 10,
      within: ['NW-215', 'NW-112'],
    });
    expect(within.issues.map((issue) => issue.key)).toEqual(['NW-215']);
    const limited = harness.data.search.jql('project = NW', { limit: 2 });
    expect(limited.issues).toHaveLength(2);
    expect(limited.more).toBe(true);
  });
});

describe('JQL on the site’s custom fields', () => {
  const SPRINT = 'customfield_10020';
  const POINTS = 'customfield_10016';
  const NOTES = 'customfield_10050';

  function seeded() {
    const db = testDatabase();
    createSettings(db).set('jira.fields', [
      { id: SPRINT, name: 'Sprint' },
      { id: POINTS, name: 'Story Points' },
      {
        id: NOTES,
        name: 'Release notes',
        custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea',
      },
      { id: 'customfield_10099', name: 'Team size' },
    ]);
    const harness = issueHarness({ db });
    const sprint = (id: number, state: string) => ({
      id,
      name: `NW Sprint ${id}`,
      state,
    });
    harness.data.issues.upsertRows(
      [
        issueDto('NW-1', {
          [SPRINT]: [sprint(3, 'closed'), sprint(4, 'active')],
          [POINTS]: 5,
        }),
        issueDto('NW-2', { [SPRINT]: [sprint(5, 'future')], [POINTS]: 2 }),
        issueDto('NW-3', { [SPRINT]: [sprint(3, 'closed')] }),
        issueDto('NW-4'),
      ].flatMap((dto) => toIssueRow(dto) ?? []),
    );
    return (jql: string) => {
      const result = harness.data.search.jql(jql, { limit: 10 });
      return {
        ...result,
        keys: result.issues.map((issue) => issue.key).sort(),
      };
    };
  }

  it('answers sprints, points and their functions', () => {
    const run = seeded();
    expect(run('sprint in openSprints()').keys).toEqual(['NW-1', 'NW-2']);
    expect(run('sprint in closedSprints()').keys).toEqual(['NW-1', 'NW-3']);
    expect(run('sprint in futureSprints()').keys).toEqual(['NW-2']);
    expect(run('sprint = "NW Sprint 4"').keys).toEqual(['NW-1']);
    expect(run('sprint = 5').keys).toEqual(['NW-2']);
    expect(run('sprint is EMPTY').keys).toEqual(['NW-4']);
    expect(run('"Story Points" >= 3').keys).toEqual(['NW-1']);
    expect(run('cf[10016] = 2').keys).toEqual(['NW-2']);
    expect(run('"Story Points" is EMPTY').keys).toEqual(['NW-3', 'NW-4']);
    expect(
      run('ORDER BY "Story Points" DESC').issues.map((i) => i.key),
    ).toEqual(['NW-1', 'NW-2', 'NW-3', 'NW-4']);
    expect(run('"Story Points" > lots').error?.message).toBe(
      '“lots” isn’t a number.',
    );
  });

  it('asks Jira about a custom field it doesn’t keep', () => {
    const run = seeded();
    expect(run('"Team size" > 3').unsupported[0].reason).toBe(
      'Relay doesn’t keep Team size',
    );
    expect(run('cf[10099] > 3').partial).toBe(true);
  });
});
