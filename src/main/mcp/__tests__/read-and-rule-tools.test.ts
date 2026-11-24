// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Rule } from '../../../shared/rules/model';
import { isoDate } from '../../../shared/calendar';
import { blankRule } from '../../../shared/rules/factory';
import { MockInboxItem } from '../../../test/mocks/inbox.mock';
import { data, NOW, READER, toolHarness } from './harness';

describe('reading issues', () => {
  it('lists the assigned, and finds an issue by key', async () => {
    const { addIssue, call, issues } = toolHarness();
    addIssue('NW-1');
    issues.replaceList('assigned', [issues.row('NW-1')!]);
    expect(data(await call('list_issues'))).toMatchObject({
      view: 'assigned',
      count: 1,
      issues: [{ key: 'NW-1' }],
    });
  });

  it('lists only the issues worked on in a window, as the filter bar does', async () => {
    const { addIssue, call, issues } = toolHarness({
      workedOn: { week: ['NW-2'], month: ['NW-1', 'NW-2'], lastMonth: [] },
    });
    addIssue('NW-1');
    addIssue('NW-2');
    issues.replaceList('assigned', [issues.row('NW-1')!, issues.row('NW-2')!]);
    expect(
      data(await call('list_issues', { worked_on: 'week' })),
    ).toMatchObject({ worked_on: 'week', count: 1, issues: [{ key: 'NW-2' }] });
  });

  it('gives the newest comments, oldest of them first, with no ADF', async () => {
    const { addIssue, call } = toolHarness();
    const row = (id: string) => ({
      id,
      issue_key: 'NW-1',
      author_id: null,
      author_name: null,
      author_avatar: null,
      body_md: id,
      body_adf: '{"type":"doc"}',
      created_at: Number(id),
      updated_at: Number(id),
    });
    addIssue('NW-1', {}, { comments: [row('1'), row('2'), row('3')] });
    const answer = data(
      await call('get_issue_comments', { key: 'nw-1', limit: 2 }),
    );
    expect(answer).toMatchObject({
      key: 'NW-1',
      total: 3,
      comments: [{ body: '2' }, { body: '3' }],
    });
    expect(JSON.stringify(answer)).not.toContain('adf');
  });
});

describe('search_all', () => {
  it('finds every kind at once, the words in bold', async () => {
    const { addIssue, call, catchUpSearch, decisions } = toolHarness();
    addIssue(
      'NW-1',
      { summary: 'Sync diagram for the docs' },
      {
        comments: [
          {
            id: '7',
            issue_key: 'NW-1',
            author_id: 'priya',
            author_name: 'Priya Nair',
            author_avatar: null,
            body_md: 'The diagram is out of date.',
            body_adf: null,
            created_at: NOW - 1000,
            updated_at: NOW - 1000,
          },
        ],
      },
    );
    decisions.put({
      id: 'decision-1',
      epicKey: 'NW-9',
      text: 'Keep one diagram per doc.',
      decidedAt: NOW,
      decidedBy: null,
      source: null,
      createdAt: NOW,
    });
    catchUpSearch();
    const answer = data(await call('search_all', { text: 'diagram' }, READER));
    expect(answer).toMatchObject({
      issues: [{ key: 'NW-1' }],
      comments: [
        {
          issue: { key: 'NW-1' },
          place: 'comment',
          author: 'Priya Nair',
          line: 'The **diagram** is out of date.',
        },
      ],
      decisions: [{ id: 'decision-1', line: 'Keep one **diagram** per doc.' }],
    });
  });

  it('gives only the kinds asked', async () => {
    const { call } = toolHarness();
    const answer = data(
      await call('search_all', { text: 'diagram', kinds: ['issues'] }, READER),
    );
    expect(Object.keys(answer)).toEqual(['issues']);
  });
});

describe('search_jira', () => {
  it('stays off until the user allows it', async () => {
    const { call } = toolHarness();
    const result = await call('search_jira', { jql: 'project = NW' });
    expect(!result.ok && result.error).toMatch(/Jira searches are off/);
  });

  it('points at search_issues offline', async () => {
    const { call } = toolHarness({ allowJql: true, online: false });
    const result = await call('search_jira', { jql: 'project = NW' });
    expect(!result.ok && result.error).toMatch(/Use search_issues/);
  });

  it('answers from the command online', async () => {
    const { call } = toolHarness({
      allowJql: true,
      commands: { 'issues.jqlSearch': [{ key: 'NW-1' }] },
    });
    expect(data(await call('search_jira', { jql: 'project = NW' }))).toEqual({
      count: 1,
      issues: [{ key: 'NW-1' }],
      syncedAt: NOW,
    });
  });
});

describe('the app', () => {
  it('refuses a refresh offline', async () => {
    const { call } = toolHarness({ online: false });
    const result = await call('refresh');
    expect(!result.ok && result.error).toMatch(/Jira can't be reached/);
  });

  it('counts what Inbox holds unread', async () => {
    const { call } = toolHarness({
      inboxItems: [
        MockInboxItem({ unread: true }),
        MockInboxItem({ unread: false }),
      ],
    });
    expect(data(await call('get_inbox'))).toMatchObject({ unread: 1 });
  });

  it('shows a week of worklogs', async () => {
    const { call } = toolHarness();
    expect(
      data(await call('get_worklogs', { week: '2026-10-14' })),
    ).toMatchObject({ week: '2026-10-12', totalSeconds: 0, worklogs: [] });
  });

  it('gives the standup with its Markdown, from up-to-date activity, to a reader', async () => {
    const asked: string[] = [];
    const { call, ran } = toolHarness({
      standup: (date) => {
        asked.push(date);
        return {
          date,
          previous: '2026-10-13',
          yesterday: [
            {
              issueKey: 'NW-1',
              activity: 'finished',
              summary: 'Fix login',
              said: '2 commits',
              done: true,
              seconds: 3600,
              evidence: [],
            },
          ],
          today: [],
          blockers: [],
        };
      },
    });
    const answer = data(await call('get_standup', {}, READER));
    expect(asked).toEqual([isoDate(new Date(NOW))]);
    expect(ran.map((r) => r.id)).toEqual(['activity.refresh']);
    expect(answer).toMatchObject({
      previous: '2026-10-13',
      yesterday: [
        {
          key: 'NW-1',
          summary: 'Fix login',
          activity: 'Finished',
          said: '2 commits',
          done: true,
          seconds: 3600,
        },
      ],
      today: [],
      blockers: [],
    });
    expect(answer.markdown).toContain('- Finished: NW-1 Fix login · 1h');

    await call('get_standup', { date: '2026-10-02' }, READER);
    expect(asked.at(-1)).toBe('2026-10-02');
  });

  it('never knows a request it did not make', async () => {
    const { call } = toolHarness();
    const result = await call('get_request', { id: 'nope' });
    expect(!result.ok && result.error).toMatch(/No request with id nope/);
  });
});

const MockRule = (fields: Partial<Rule>): Rule => ({
  ...blankRule(),
  ...fields,
});

describe('rules', () => {
  const withRules = (askFirst = false) => {
    const harness = toolHarness({ askFirst });
    harness.rules.replaceAll([
      MockRule({ id: 'r1', name: 'Blocked', enabled: true }),
      MockRule({ id: 'r2', name: 'Mine', enabled: false }),
    ]);
    return harness;
  };

  it('lists them with their ids', async () => {
    const { call } = withRules();
    const answer = data(await call('list_rules', {}, READER));
    expect(answer.rules).toMatchObject([
      { id: 'r1', name: 'Blocked', enabled: true },
      { id: 'r2', name: 'Mine', enabled: false },
    ]);
  });

  it('names an id that is no rule', async () => {
    const { call } = withRules();
    expect(
      await call('set_rules_enabled', { ids: ['r9'], enabled: true }),
    ).toEqual({
      ok: false,
      error:
        'No rule with id r9. Use list_rules to see the rules and their ids.',
    });
  });

  it('turns only what changes, and says when nothing does', async () => {
    const { call, rules } = withRules();
    expect(
      data(await call('set_rules_enabled', { ids: ['r1'], enabled: true })),
    ).toEqual({
      status: 'done',
      message: 'Nothing to change: rule “Blocked” is already on.',
    });
    expect(
      data(
        await call('set_rules_enabled', { ids: ['r1', 'r2'], enabled: false }),
      ),
    ).toMatchObject({ message: 'Done: Turn off rule “Blocked”.' });
    expect(rules.list().map((rule) => rule.enabled)).toEqual([false, false]);
  });

  it('waits for approval, naming the rule', async () => {
    const { call, requests, rules } = withRules(true);
    const answer = data(await call('delete_rules', { ids: ['r2'] }));
    expect(answer).toMatchObject({ status: 'pending' });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Delete rule “Mine”',
      call: { mutation: 'ruleDelete', params: { ids: ['r2'] } },
    });
    expect(rules.list()).toHaveLength(2);
  });

  it('refuses a read-only client', async () => {
    const { call } = withRules();
    const result = await call('apply_rules', {}, READER);
    expect(!result.ok && result.error).toMatch(/may only read in Relay/);
  });

  it('refuses to delete a built-in', async () => {
    const { call, rules } = withRules();
    rules.replaceAll([MockRule({ id: 'b1', name: 'Core', builtIn: 'core' })]);
    const result = await call('delete_rules', { ids: ['b1'] });
    expect(!result.ok && result.error).toMatch(
      /“Core” is a built-in rule and can't be deleted/,
    );
  });

  it('says when the order is the same', async () => {
    const { call } = withRules();
    expect(data(await call('reorder_rules', { ids: ['r1'] }))).toEqual({
      status: 'done',
      message: 'Nothing to change: the rules are already in that order.',
    });
  });

  it('turns away what is no rule', async () => {
    const { call } = withRules();
    const result = await call('save_rule', { rule: { id: ' ' } });
    expect(!result.ok && result.error).toMatch(/^That isn't a rule/);
  });

  it('adds a rule with a new id', async () => {
    const { call, requests } = withRules(true);
    const rule = MockRule({ id: 'r3', name: 'New one' });
    await call('save_rule', { rule: { ...rule } });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Add rule “New one”',
      call: { mutation: 'ruleCreate', params: { rule: { id: 'r3' } } },
    });
  });

  it('imports over a rule with the same id', async () => {
    const { call, requests } = withRules(true);
    const rule = MockRule({ id: 'r1', name: 'Renamed' });
    await call('save_rule', { rule: { ...rule } });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Update rule “Blocked”',
      call: { mutation: 'rulesImport' },
    });
  });

  it('keeps a built-in’s flag when it re-decides stored changes', async () => {
    const { call, requests, rules } = withRules(true);
    rules.replaceAll([MockRule({ id: 'b1', name: 'Core', builtIn: 'core' })]);
    await call('save_rule', {
      rule: { ...MockRule({ id: 'b1', name: 'Core' }) },
      apply: true,
    });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Update rule “Core” (built-in), applied to stored changes',
      call: {
        mutation: 'ruleSave',
        params: { apply: true, rule: { id: 'b1', builtIn: 'core' } },
      },
    });
  });

  it('needs Jira for what runs the engine', async () => {
    const { call } = withRules();
    const result = await call('find_status', { query: 'done' });
    expect(result).toEqual({
      ok: false,
      error: 'Connect Relay to Jira to run rules.',
    });
  });

  it('checks a rule for any reader: each warning in words, examples without every rule’s outcome', async () => {
    const { call } = toolHarness({
      commands: {
        'rules.check': {
          warnings: [
            { kind: 'duplicate', rule: { id: 'r1', name: 'Blocked' } },
          ],
          examples: [
            {
              text: 'Ana moved it to Done',
              issueKey: 'NW-1',
              matched: true,
              notifies: false,
              notes: [],
              outcomes: [{ ruleId: 'r1' }],
              madeUp: false,
              kind: 'match',
            },
          ],
          impact: { comesIn: 2, leaves: 0, comesInKeys: [], leavesKeys: [] },
        },
      },
    });
    const answer = data(
      await call('check_rule', { rule: MockRule({ id: 'x' }) }, READER),
    );
    expect(answer).toEqual({
      warnings: [
        {
          kind: 'duplicate',
          rule: { id: 'r1', name: 'Blocked' },
          text: expect.stringContaining('Blocked'),
        },
      ],
      examples: [
        {
          text: 'Ana moved it to Done',
          issue: 'NW-1',
          kind: 'match',
          matched: true,
          notifies: false,
        },
      ],
      impact: { comesIn: 2, leaves: 0, comesInKeys: [], leavesKeys: [] },
    });
  });

  it('sends a drafted rule’s Inbox as the engine’s level', async () => {
    const harness = toolHarness({
      commands: { 'rules.draft': { rule: null, unresolved: [] } },
    });
    await harness.call('draft_rule', {
      change: 'status',
      then: { level: 'inbox', notify: true },
    });
    expect(harness.ran).toEqual([
      {
        id: 'rules.draft',
        params: {
          spec: {
            change: 'status',
            then: { level: 'needs_me', notify: true },
          },
        },
      },
    ]);
  });
});

describe('reading the error log', () => {
  it('lists errors newest first, by source or issue, for any reader', async () => {
    const { call, errors } = toolHarness();
    errors.record({
      source: 'sync',
      command: 'inbox',
      message: 'Jira is down',
    });
    errors.record({
      source: 'outbox',
      key: 'NW-3',
      message: 'Please select valid parent issue',
      ref: 'outbox:1',
    });
    errors.resolve('outbox:1', 'succeeded');
    expect(data(await call('get_errors', {}, READER))).toMatchObject({
      total: 2,
      more: false,
      entries: [
        { source: 'outbox', key: 'NW-3', resolution: 'succeeded' },
        { source: 'sync', message: 'Jira is down', resolution: null },
      ],
    });
    expect(
      data(await call('get_errors', { key: 'nw-3' })).entries,
    ).toHaveLength(1);
    expect(
      data(await call('get_errors', { source: 'sync' })).entries,
    ).toHaveLength(1);
  });
});

describe('get_release_readiness', () => {
  it('answers the shipped, current and next releases without a release', async () => {
    const { addIssue, call, issues } = toolHarness({
      versions: {
        open: {
          NW: [
            { name: '4.2', releaseDate: '2026-11-24' },
            { name: '4.3', releaseDate: '2026-12-24' },
          ],
        },
        released: { NW: [{ name: '4.1', releaseDate: '2026-11-13' }] },
      },
    });
    const inRelease = (name: string) =>
      JSON.stringify({ fields: { fixVersions: [{ name }] } });
    addIssue('NW-1', {
      raw: inRelease('4.1'),
      status_category: 'done',
      status_name: 'Done',
    });
    addIssue('NW-2', { raw: inRelease('4.2') });
    issues.joinList('release:#4.1', 'NW-1');
    issues.joinList('release:#4.2', 'NW-2');
    const answer = data(await call('get_release_readiness', {}));
    expect(
      (
        answer.releases as {
          release: string;
          role: string;
          done: number;
          total: number;
        }[]
      ).map(({ release, role, done, total }) => [release, role, done, total]),
    ).toEqual([
      ['4.1', 'recent', 1, 1],
      ['4.2', 'current', 0, 1],
      ['4.3', 'next', 0, 0],
    ]);
  });

  it('answers one release across its projects without a project', async () => {
    const { addIssue, call, issues } = toolHarness();
    const inRelease = (name: string) =>
      JSON.stringify({ fields: { fixVersions: [{ name }] } });
    addIssue('NW-1', { raw: inRelease('4.2') });
    addIssue('PAY-2', {
      raw: inRelease('v4.2.0'),
      status_category: 'done',
      status_name: 'Done',
    });
    for (const key of ['NW-1', 'PAY-2']) issues.joinList('release:#4.2', key);
    const answer = data(
      await call('get_release_readiness', { release: 'v4.2' }),
    );
    expect(answer).toMatchObject({ key: '#4.2', open: 1, done: 1, total: 2 });
    expect(
      (answer.projects as { project: string; release: string }[]).map(
        ({ project, release }) => [project, release],
      ),
    ).toEqual([
      ['NW', '4.2'],
      ['PAY', 'v4.2.0'],
    ]);
  });
});
