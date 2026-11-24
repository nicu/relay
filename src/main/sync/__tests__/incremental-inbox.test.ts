// @vitest-environment node
import { createErrorLog } from '../../errors/log';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { createScope } from '../../account/scope';
import { createCaptureHub } from '../../browser/capture-hub';
import { CommandBus } from '../../core/commands';
import { createInboxData } from '../../data/inbox-data';
import { registerActivity } from '../../features/activity';
import { clockedJira } from './clocked-jira';
import { issueHarness, refused } from './issue-data-harness';

// docs/plans/incremental-sync.md › phase 1: Inbox and Activity ask Jira for
// what changed, and once an hour for the last day, as a check.
const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: T });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(options: Parameters<typeof clockedJira>[0] = {}) {
  const jira = clockedJira(options);
  const harness = issueHarness({ jira });
  const { db, settings, stores, data } = harness;
  settings.set('jira.account', { id: 'me', name: 'Me' } as never);
  const inbox = createInboxData({
    db,
    settings,
    stores,
    captures: createCaptureHub(join(tmpdir(), 'relay-no-captures')),
    errors: createErrorLog(db),
    commands: {} as never,
    client: () => jira.client,
    data,
    outbox: {} as never,
    files: {} as never,
    preferences: () => DEFAULT_PREFERENCES,
    onItems: () => undefined,
  });
  // The weeks' worklogs aren't what's counted here.
  vi.spyOn(inbox.rulesService, 'checkedWeeks').mockReturnValue([]);
  const decided = vi.spyOn(inbox.rulesService, 'afterSync');
  const topic = topics.inbox();
  return {
    ...harness,
    jira,
    inbox,
    /** Inbox synced, `minutes` from now. */
    async sync(minutes = 0, { force = false } = {}) {
      vi.setSystemTime(Date.now() + minutes * MINUTE);
      await data.sync.refresh(topic, { force });
    },
    /** What rules were given as new, every time they were. */
    decided: () =>
      decided.mock.calls.flatMap(([events]) => events.map((event) => event.id)),
    events: () => inbox.inbox.events().map((event) => event.id),
    /** The involved searches: what each asked by, and what it found. */
    read: () =>
      jira.searches.filter(
        (search) =>
          search.jql.startsWith('(assignee = currentUser() OR reporter') &&
          search.jql.includes(' ORDER BY updated DESC'),
      ),
  };
}

const exact = (jql: string) => /updated >= \d{13}/.test(jql);

describe('between full passes', () => {
  it('reads only what changed, not the last day again', async () => {
    const { jira, sync, read } = setup();
    jira.add('NW-1', { assignee: 'me' });
    jira.add('NW-2', { assignee: 'me' });
    jira.comment('NW-1', { at: T - 3 * HOUR });
    jira.comment('NW-2', { at: T - 5 * HOUR });
    await sync();
    await sync(6);
    expect(read().at(-1)?.keys).toEqual([]);

    jira.comment('NW-2');
    await sync(6);
    expect(read().at(-1)?.keys).toEqual(['NW-2']);
  });

  it('reads a long thread again only when it changed', async () => {
    const { jira, sync } = setup();
    jira.add('NW-1', { assignee: 'me' });
    jira.comment('NW-1', { at: T - 3 * HOUR });
    const search = jira.answers.search;
    jira.answers.search = (jql) =>
      (
        search(jql) as unknown as { fields: { comment: { total: number } } }[]
      ).map((issue) => {
        issue.fields.comment.total = 40;
        return issue;
      }) as never;
    await sync();
    jira.getComments.mockClear();
    await sync(6);
    await sync(6);
    expect(jira.getComments).not.toHaveBeenCalled();
  });

  it('brings a comment, a move and an assignment, once each', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1', { reporter: 'me' });
    jira.add('NW-2');
    await sync();
    vi.setSystemTime(T + 2 * MINUTE);
    const expected = [
      jira.comment('NW-1'),
      jira.move('NW-1', '2'),
      jira.assign('NW-2', 'me'),
    ];
    await sync(4);
    expect(decided()).toEqual(expect.arrayContaining(expected));
    for (let i = 0; i < 12; i++) await sync(6);
    for (const id of expected)
      expect(decided().filter((event) => event === id)).toEqual([id]);
  });

  it('brings a mention on an issue that isn’t the user’s', async () => {
    const { jira, sync, decided } = setup();
    jira.add('PA-1');
    await sync();
    const id = jira.comment('PA-1', { mentions: true });
    await sync(6);
    expect(decided()).toContain(id);
  });

  it('tells a mention written into a description once', async () => {
    const { jira, sync, events } = setup();
    jira.add('PA-1');
    await sync();
    const id = jira.describe('PA-1');
    for (let i = 0; i < 12; i++) await sync(6);
    expect(events()).toEqual([id]);
  });

  it.each([-12, 0, 14])(
    'reads the same with the profile %i h from this machine',
    async (zone) => {
      const { jira, sync, decided, read } = setup({ zone });
      jira.add('NW-1', { assignee: 'me' });
      await sync();
      const id = jira.comment('NW-1');
      await sync(6);
      expect(decided()).toContain(id);
      await sync(16);
      await sync(6);
      expect(read().at(-1)?.keys).toEqual([]);
    },
  );
});

describe('linked issues', () => {
  it('a blocker closing is seen, the blocked issue unchanged', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1', { assignee: 'me', links: ['PA-9'] });
    jira.add('PA-9');
    jira.comment('NW-1', { at: T - 3 * HOUR });
    await sync();
    await sync(6);
    const moved = jira.move('PA-9', '3');
    await sync(6);
    expect(decided()).toContain(`l:${moved.split(':')[1]}:NW-1`);
  });

  it('and the blocked issue’s own copy of it follows', async () => {
    const { jira, sync, data } = setup();
    // Reported, not assigned: My work's sync doesn't read it whole.
    jira.add('NW-1', { reporter: 'me', links: ['PA-9'] });
    jira.add('PA-9');
    jira.comment('NW-1', { at: T - 3 * HOUR });
    await sync();
    await sync(6);
    expect(data.issues.byKeys(['NW-1']).get('NW-1')?.blockedBy).toEqual([
      'PA-9',
    ]);
    jira.move('PA-9', '3');
    jira.searches.length = 0;
    await sync(6);
    expect(data.issues.byKeys(['NW-1']).get('NW-1')?.blockedBy).toBeUndefined();
    // From the linked search's answer: not read again for it.
    expect(
      jira.searches.filter(({ jql }) => jql.startsWith('key in (NW-1')),
    ).toEqual([]);
  });

  it('as far back as the day’s search reaches in the profile’s zone', async () => {
    const { jira, sync, decided } = setup({ zone: 11 });
    jira.add('NW-1', { assignee: 'me', links: ['PA-9'] });
    jira.add('PA-9');
    // 30 hours: inside the quoted day, 11 hours ahead.
    jira.comment('NW-1', { at: T - 30 * HOUR });
    await sync();
    await sync(6);
    const moved = jira.move('PA-9', '3');
    await sync(6);
    expect(decided()).toContain(`l:${moved.split(':')[1]}:NW-1`);
  });

  it('one deleted since doesn’t fail Inbox, or hide the others', async () => {
    const { jira, sync, data, decided } = setup();
    jira.add('NW-1', { assignee: 'me', links: ['PA-8', 'PA-9'] });
    jira.add('PA-8');
    jira.add('PA-9');
    jira.comment('NW-1', { at: T - 3 * HOUR });
    await sync();
    jira.remove('PA-8');
    const moved = jira.move('PA-9', '3');
    await sync(6);
    expect(data.syncState.get(topics.inbox()).error).toBeNull();
    expect(decided()).toContain(`l:${moved.split(':')[1]}:NW-1`);
  });
});

describe('the hourly full pass', () => {
  it('reads the last day, the first sync an hour after the last', async () => {
    const { jira, sync, read } = setup();
    jira.add('NW-1', { assignee: 'me' });
    for (let at = 0; at <= 120; at += 6) await sync(at ? 6 : 0);
    const full = read().flatMap(({ jql }, i) => (exact(jql) ? [] : [i * 6]));
    expect(full).toEqual([0, 60, 120]);
  });

  it('is every sync when Sync every is an hour', async () => {
    const { sync, read, stores } = setup();
    stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      syncEveryMinutes: 60,
    });
    await sync();
    await sync(61);
    await sync(61);
    expect(read().some(({ jql }) => exact(jql))).toBe(false);
  });

  it('is what a manual refresh does', async () => {
    const { sync, read } = setup();
    await sync();
    await sync(6);
    expect(exact(read().at(-1)!.jql)).toBe(true);
    await sync(1, { force: true });
    expect(exact(read().at(-1)!.jql)).toBe(false);
  });

  it('brings what search showed late', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1', { assignee: 'me' });
    await sync();
    vi.setSystemTime(T + 8 * MINUTE);
    const id = jira.comment('NW-1', { lag: 40 * MINUTE });
    for (let i = 0; i < 12; i++) await sync(6);
    expect(decided().filter((event) => event === id)).toEqual([id]);
  });

  it('and a linked issue’s move it showed late', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1', { assignee: 'me', links: ['PA-9'] });
    jira.add('PA-9');
    jira.comment('NW-1', { at: T - 3 * HOUR });
    await sync();
    vi.setSystemTime(T + 8 * MINUTE);
    const moved = jira.move('PA-9', '3', { lag: 40 * MINUTE });
    for (let i = 0; i < 12; i++) await sync(6);
    expect(decided()).toContain(`l:${moved.split(':')[1]}:NW-1`);
  });

  it('doesn’t bring what came before the issue was the user’s', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1');
    jira.add('NW-2');
    await sync();
    vi.setSystemTime(T + 8 * MINUTE);
    const before = [jira.comment('NW-1'), jira.comment('NW-2')];
    for (let i = 0; i < 5; i++) await sync(6);
    jira.assign('NW-1', 'me');
    jira.watch('NW-2');
    for (let i = 0; i < 10; i++) await sync(6);
    for (const id of before) expect(decided()).not.toContain(id);
  });

  it('nor what came before a mention a full pass found', async () => {
    const { jira, sync, decided } = setup();
    jira.add('PA-1');
    await sync();
    for (let i = 0; i < 9; i++) await sync(6);
    const before = jira.move('PA-1', '2');
    vi.setSystemTime(Date.now() + 3 * MINUTE);
    jira.comment('PA-1', { mentions: true });
    // This one's the hour's full pass.
    await sync(3);
    for (let i = 0; i < 10; i++) await sync(6);
    expect(decided()).not.toContain(before);
  });

  it('nor what came before the first mention', async () => {
    const { jira, sync, decided } = setup();
    jira.add('PA-1');
    await sync();
    vi.setSystemTime(T + 8 * MINUTE);
    const before = jira.comment('PA-1');
    for (let i = 0; i < 5; i++) await sync(6);
    jira.comment('PA-1', { mentions: true });
    for (let i = 0; i < 10; i++) await sync(6);
    expect(decided()).not.toContain(before);
  });
});

describe('the involved set’s keys', () => {
  const asked = (jira: ReturnType<typeof clockedJira>) =>
    jira.searchIssues.mock.calls.filter(
      ([{ jql }]) =>
        jql.startsWith('(assignee = currentUser() OR reporter') &&
        !jql.includes('ORDER BY'),
    ).length;

  it('are read on the full pass alone', async () => {
    const { jira, sync } = setup();
    await sync();
    for (let at = 6; at <= 54; at += 6) await sync(6);
    expect(asked(jira), 'between').toBe(0);
    await sync(6);
    expect(asked(jira), 'on the hour').toBe(1);
    await sync(1, { force: true });
    expect(asked(jira), 'by hand').toBe(2);
  });

  it('drop nothing between full passes', async () => {
    const { jira, sync, keys } = setup();
    jira.add('NW-1', { assignee: 'me' });
    jira.add('NW-2', { watchers: new Set(['me']) });
    await sync();
    await sync(6);
    expect(keys('involved')).toEqual(['NW-1', 'NW-2']);

    jira.unwatch('NW-2');
    await sync(6);
    expect(keys('involved'), 'until the pass').toEqual(['NW-1', 'NW-2']);
    await sync(1, { force: true });
    expect(keys('involved'), 'by hand').toEqual(['NW-1']);
  });

  it('a comment brings an issue just watched', async () => {
    const { jira, sync, keys, decided } = setup();
    jira.add('NW-2');
    await sync();
    jira.watch('NW-2');
    await sync(6);
    expect(keys('involved'), 'watching alone waits').toEqual([]);
    const id = jira.comment('NW-2');
    await sync(6);
    expect(keys('involved')).toEqual(['NW-2']);
    expect(decided()).toContain(id);
  });

  it('a watch alone joins on the pass', async () => {
    const { jira, sync, keys } = setup();
    jira.add('NW-2');
    await sync();
    jira.watch('NW-2');
    for (let i = 0; i < 10; i++) await sync(6);
    expect(keys('involved')).toEqual(['NW-2']);
  });
});

describe('what a review of it found', () => {
  it('the cursor waits for the rules', async () => {
    const { jira, sync, data, inbox } = setup();
    jira.add('NW-1', { assignee: 'me' });
    await sync();
    const before = data.syncState.cursor(topics.inbox());
    vi.mocked(inbox.rulesService.afterSync).mockImplementationOnce(() => {
      throw new Error('A rule broke');
    });
    await sync(6);
    expect(data.syncState.cursor(topics.inbox())).toBe(before);
  });

  it('a shorter Keep history is a full pass', async () => {
    const { sync, stores, read } = setup();
    await sync();
    await sync(6);
    stores.set('app.preferences', { ...DEFAULT_PREFERENCES, keepDays: 7 });
    await sync(6);
    expect(exact(read().at(-1)!.jql)).toBe(false);
  });

  it('a link to an issue not yet in Jira isn’t searched for', async () => {
    const { jira, sync, data } = setup();
    jira.add('NW-1', { assignee: 'me' });
    jira.comment('NW-1', { at: T - 3 * HOUR });
    await sync();
    const row = data.issues.row('NW-1')!;
    const raw = JSON.parse(row.raw);
    raw.fields.issuelinks = [{ inwardIssue: { key: 'local:1234' } }];
    data.issues.putRow({ ...row, raw: JSON.stringify(raw) });
    await sync(6);
    expect(
      jira.searchIssues.mock.calls.some(([{ jql }]) => jql.includes('local:')),
    ).toBe(false);
  });
});

describe('an hour’s budget', () => {
  it('reads eight long threads at the two full passes alone', async () => {
    const { jira, sync } = setup();
    for (let i = 1; i <= 8; i++) {
      jira.add(`NW-${i}`, { assignee: 'me' });
      for (let j = 0; j < 2; j++)
        jira.comment(`NW-${i}`, { at: T - (3 + j) * HOUR });
    }
    const search = jira.answers.search;
    jira.answers.search = (jql) =>
      (
        search(jql) as unknown as { fields: { comment: { total: number } } }[]
      ).map((issue) => {
        issue.fields.comment.total = 40;
        return issue;
      }) as never;
    await sync();
    for (let at = 6; at <= 60; at += 6) await sync(6);
    // Every sync read them before: 88.
    expect(jira.getComments).toHaveBeenCalledTimes(16);
  });
});

describe('the cursor', () => {
  it('stays after a failure', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1', { assignee: 'me' });
    await sync();
    const id = jira.comment('NW-1', { at: T + MINUTE });
    const search = jira.answers.search;
    jira.answers.search = () => {
      throw refused(500, 'Down');
    };
    await sync(20);
    jira.answers.search = search;
    await sync(6);
    expect(decided()).toContain(id);
  });

  it('is when the read began, not when it ended', async () => {
    const { jira, sync, decided } = setup();
    jira.add('NW-1', { assignee: 'me' });
    await sync();
    const search = jira.answers.search;
    let id = '';
    jira.answers.search = (jql) => {
      const found = search(jql);
      if (!id) {
        id = jira.comment('NW-1');
        // A slow read: it ends 20 minutes on.
        vi.setSystemTime(Date.now() + 20 * MINUTE);
      }
      return found;
    };
    await sync(6);
    jira.answers.search = search;
    await sync(6);
    expect(decided()).toContain(id);
  });

  it('from before this version makes a full pass', async () => {
    const { sync, data, read } = setup();
    await sync();
    data.syncState.setCursor(topics.inbox(), null);
    await sync(6);
    expect(exact(read().at(-1)!.jql)).toBe(false);
  });
});

describe('a site that refuses a time in milliseconds', () => {
  it('is read by the day, as before, and not asked again', async () => {
    const { jira, sync, data, decided } = setup({ quotedOnly: true });
    jira.add('NW-1', { assignee: 'me' });
    await sync();
    const id = jira.comment('NW-1');
    await sync(6);
    expect(decided()).toContain(id);
    expect(data.syncState.get(topics.inbox()).error).toBeNull();

    const asked = () =>
      jira.searchIssues.mock.calls.filter(([{ jql }]) => exact(jql)).length;
    const once = asked();
    await sync(6);
    expect(asked()).toBe(once);
  });
});

describe('Activity', () => {
  function withActivity(options: Parameters<typeof clockedJira>[0] = {}) {
    const all = setup(options);
    const { jira, data, db, settings, stores } = all;
    registerActivity(
      {
        commands: new CommandBus(),
        stores,
        settings,
        db,
        scope: createScope(),
      } as never,
      { client: () => jira.client } as never,
      data,
    );
    data.sync.registerFamily('worklogs:', () => async () => undefined);
    return {
      ...all,
      async activity(minutes = 0) {
        vi.setSystemTime(Date.now() + minutes * MINUTE);
        await data.sync.refresh(topics.activity());
      },
      stored: () =>
        (
          db.prepare('SELECT id FROM activity_events').all() as { id: string }[]
        ).map((row) => row.id),
    };
  }

  it('sends updatedBy a day, which is all it takes', async () => {
    const { jira, activity, stored } = withActivity();
    // Neither watched nor reported: only updatedBy finds it.
    jira.add('PA-1');
    const id = jira.comment('PA-1', { by: 'me', at: T - HOUR });
    await activity();
    expect(stored()).toContain(id);
  });

  it('reads only what changed between full passes', async () => {
    const { jira, activity, stored } = withActivity();
    jira.add('PA-1');
    jira.add('PA-2');
    jira.comment('PA-1', { by: 'me', at: T - 3 * HOUR });
    await activity();
    await activity(6);
    expect(jira.searches.at(-1)?.keys).toEqual([]);

    const id = jira.comment('PA-2', { by: 'me' });
    await activity(6);
    expect(stored()).toContain(id);
  });

  it('keeps updatedBy where milliseconds are refused', async () => {
    const { jira, activity, stored } = withActivity({ quotedOnly: true });
    jira.add('PA-1');
    await activity();
    const id = jira.comment('PA-1', { by: 'me' });
    await activity(6);
    expect(stored()).toContain(id);
  });
});
