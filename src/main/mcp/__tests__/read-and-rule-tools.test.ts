// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Rule } from '../../../shared/rules/model';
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
    const answer = data(await call('get_comments', { key: 'nw-1', limit: 2 }));
    expect(answer).toMatchObject({
      key: 'NW-1',
      total: 3,
      comments: [{ body: '2' }, { body: '3' }],
    });
    expect(JSON.stringify(answer)).not.toContain('adf');
  });
});

describe('jql_search', () => {
  const answer = (fields: Record<string, unknown> = {}) => ({
    issues: [{ key: 'NW-1' }],
    more: false,
    partial: false,
    unsupported: [],
    error: null,
    source: 'local',
    ...fields,
  });

  it('answers from the stored copy, and says so', async () => {
    const { call, ran } = toolHarness({
      allowJql: true,
      commands: { 'issues.jqlSearch': answer() },
    });
    const result = data(await call('jql_search', { jql: 'project = NW' }));
    expect(result).toMatchObject({
      count: 1,
      issues: [{ key: 'NW-1' }],
      source: 'local',
      syncedAt: NOW,
    });
    expect(result.note).toMatch(/fromJira: true/);
    expect(ran.at(-1)).toMatchObject({
      id: 'issues.jqlSearch',
      params: { jql: 'project = NW', source: 'auto' },
    });
  });

  it('says a partial answer is what may match, and why', async () => {
    const { call } = toolHarness({
      allowJql: true,
      online: false,
      commands: {
        'issues.jqlSearch': answer({
          partial: true,
          unsupported: [
            {
              clause: 'status WAS Done',
              reason: 'Relay keeps no history',
              start: 17,
              end: 32,
            },
          ],
        }),
      },
    });
    const result = data(
      await call('jql_search', { jql: 'project = NW AND status WAS Done' }),
    );
    expect(result).toMatchObject({
      partial: true,
      unsupported: [
        { clause: 'status WAS Done', reason: 'Relay keeps no history' },
      ],
    });
    expect(result.note).toMatch(/can't be reached/);
  });

  it('keeps to the stored copy until the user allows Jira searches', async () => {
    const { call, ran } = toolHarness({
      commands: { 'issues.jqlSearch': answer() },
    });
    await call('jql_search', { jql: 'project = NW' });
    expect(ran.at(-1)).toMatchObject({ params: { source: 'local' } });
    const refused = await call('jql_search', {
      jql: 'project = NW',
      fromJira: true,
    });
    expect(!refused.ok && refused.error).toMatch(/Jira searches are off/);
  });

  it('asks Jira when told to, online only', async () => {
    const { call } = toolHarness({ allowJql: true, online: false });
    const result = await call('jql_search', {
      jql: 'project = NW',
      fromJira: true,
    });
    expect(!result.ok && result.error).toMatch(/Use search_issues/);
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
    const answer = data(await call('rules_list', {}, READER));
    expect(answer.rules).toMatchObject([
      { id: 'r1', name: 'Blocked', enabled: true },
      { id: 'r2', name: 'Mine', enabled: false },
    ]);
  });

  it('names an id that is no rule', async () => {
    const { call } = withRules();
    expect(await call('rules_toggle', { ids: ['r9'], enabled: true })).toEqual({
      ok: false,
      error:
        'No rule with id r9. Use rules_list to see the rules and their ids.',
    });
  });

  it('turns only what changes, and says when nothing does', async () => {
    const { call, rules } = withRules();
    expect(
      data(await call('rules_toggle', { ids: ['r1'], enabled: true })),
    ).toEqual({
      status: 'done',
      message: 'Nothing to change: rule “Blocked” is already on.',
    });
    expect(
      data(await call('rules_toggle', { ids: ['r1', 'r2'], enabled: false })),
    ).toMatchObject({ message: 'Done: Turn off rule “Blocked”.' });
    expect(rules.list().map((rule) => rule.enabled)).toEqual([false, false]);
  });

  it('waits for approval, naming the rule', async () => {
    const { call, requests, rules } = withRules(true);
    const answer = data(await call('rules_delete', { ids: ['r2'] }));
    expect(answer).toMatchObject({ status: 'pending' });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Delete rule “Mine”',
      call: { mutation: 'ruleDelete', params: { ids: ['r2'] } },
    });
    expect(rules.list()).toHaveLength(2);
  });

  it('refuses a read-only client', async () => {
    const { call } = withRules();
    const result = await call('rules_resort', {}, READER);
    expect(!result.ok && result.error).toMatch(/read-only in Relay/);
  });

  it('refuses to delete a built-in', async () => {
    const { call, rules } = withRules();
    rules.replaceAll([MockRule({ id: 'b1', name: 'Core', builtIn: 'core' })]);
    const result = await call('rules_delete', { ids: ['b1'] });
    expect(!result.ok && result.error).toMatch(
      /“Core” is a built-in rule and can't be deleted/,
    );
  });

  it('says when the order is the same', async () => {
    const { call } = withRules();
    expect(data(await call('rules_reorder', { ids: ['r1'] }))).toEqual({
      status: 'done',
      message: 'Nothing to change: the rules are already in that order.',
    });
  });

  it('turns away what is no rule', async () => {
    const { call } = withRules();
    const result = await call('rules_save', { rule: { id: ' ' } });
    expect(!result.ok && result.error).toMatch(/^That isn't a rule/);
  });

  it('adds a rule with a new id', async () => {
    const { call, requests } = withRules(true);
    const rule = MockRule({ id: 'r3', name: 'New one' });
    await call('rules_save', { rule: { ...rule } });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Add rule “New one”',
      call: { mutation: 'ruleCreate', params: { rule: { id: 'r3' } } },
    });
  });

  it('imports over a rule with the same id', async () => {
    const { call, requests } = withRules(true);
    const rule = MockRule({ id: 'r1', name: 'Renamed' });
    await call('rules_save', { rule: { ...rule } });
    expect(requests.get('request-1')).toMatchObject({
      summary: 'Update rule “Blocked”',
      call: { mutation: 'rulesImport' },
    });
  });

  it('keeps a built-in’s flag when it re-decides stored changes', async () => {
    const { call, requests, rules } = withRules(true);
    rules.replaceAll([MockRule({ id: 'b1', name: 'Core', builtIn: 'core' })]);
    await call('rules_save', {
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
    const result = await call('rules_find_status', { query: 'done' });
    expect(result).toEqual({
      ok: false,
      error: 'Connect Relay to Jira to run rules.',
    });
  });

  it('sends a drafted rule’s Inbox as the engine’s level', async () => {
    const harness = toolHarness({
      commands: { 'rules.draft': { rule: null, unresolved: [] } },
    });
    await harness.call('rules_draft', {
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
