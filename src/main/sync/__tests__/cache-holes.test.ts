// @vitest-environment node
import { NetworkError, RateLimitError } from 'jira.js/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectList, releaseList } from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import { toIssueRow } from '../../jira/issues';
import { createRequestPause } from '../../jira/rate-limit';
import { transitionTo } from '../../jira/transitions';
import { registerActivity } from '../../features/activity';
import {
  fakeJira,
  issueDto,
  issueHarness,
  refused,
} from './issue-data-harness';

// The ways round the cache rule that looked cached (docs/data-layer.md).
const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;
const TOPIC = 'test:holes' as Topic;

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T }));
afterEach(() => void vi.useRealTimers());

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const unreachable = () =>
  new NetworkError('fetch failed', { cause: null, transient: true });
const limited = () => new RateLimitError('Slow down', 'Limited', {});
const row = (key: string) => toIssueRow(issueDto(key))!;

function setup(db = testDatabase()) {
  const jira = fakeJira();
  const versions = vi.fn(
    async (_: { projectIdOrKey: string }): Promise<unknown> => [],
  );
  Object.assign(jira.client, {
    projectVersions: { getProjectVersions: versions },
  });
  jira.answers.projects = [
    { key: 'A', name: 'A' },
    { key: 'B', name: 'B' },
  ];
  return { ...issueHarness({ db, jira }), versions };
}

describe('a status move', () => {
  it.each([401, 429])(
    'a %i is never Jira refusing the move',
    async (status) => {
      const error = status === 429 ? limited() : refused(status, 'No');
      const doTransition = vi.fn(async () => {
        throw error;
      });
      const getIssue = vi.fn(async () => ({
        fields: { status: { id: '1' } },
        transitions: [{ id: '31', to: { id: '3', name: 'Done' } }],
      }));
      const client = { issues: { doTransition, getIssue } } as never;
      const move = { id: '3', name: 'Done' };
      await expect(transitionTo(client, 'A-1', move)).rejects.toBe(error);
      getIssue.mockClear();
      await expect(transitionTo(client, 'A-1', move, '31')).rejects.toBe(error);
      expect(getIssue, 'asked again at once').not.toHaveBeenCalled();
    },
  );

  it('offers only moves read for the status it’s in', () => {
    const { data } = setup();
    data.issues.replaceList('assigned', [row('A-1')]);
    const moves = [{ transitionId: '31', to: { id: '3', name: 'Done' } }];
    data.issueDetails.replaceExtras(
      'A-1',
      { transitions: { from: '9', moves } } as never,
      T,
    );
    expect(data.issueDetails.transitions('A-1')).toBeNull();
  });
});

describe('Jira out of reach, the network up', () => {
  it('holds a topic', async () => {
    const { data } = setup();
    const work = vi.fn(async () => {
      throw unreachable();
    });
    data.sync.register(TOPIC, work);
    for (let i = 0; i < 5; i++) await data.sync.read(TOPIC);
    expect(work).toHaveBeenCalledTimes(1);
    expect(data.sync.failed(), 'and is no error').toEqual([]);
  });

  it('holds a menu', async () => {
    const { data, site, versions } = setup();
    data.issues.replaceList('assigned', [row('A-1')]);
    versions.mockRejectedValue(unreachable());
    for (let i = 0; i < 5; i++) await site.versionChoices('A-1');
    expect(versions).toHaveBeenCalledTimes(1);
  });

  it('holds nothing when the machine is offline', async () => {
    const { data, net } = setup();
    const work = vi.fn(async () => {
      net.online = false;
      throw unreachable();
    });
    data.sync.register(TOPIC, work);
    await data.sync.read(TOPIC);
    net.online = true;
    await data.sync.read(TOPIC);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('announces no versions that came from the cache', async () => {
    const { data, site, stores, versions, announced } = setup();
    await site.readVersions('A');
    stores.set('jira.projects', ['A', 'B']);
    await settle();
    versions.mockRejectedValue(refused(500, 'Down'));
    await data.sync.refresh(topics.releases(), { force: true });
    announced.length = 0;
    data.cache.mark('versions:A');
    await data.sync.refresh(topics.releases(), { stale: true });
    expect(announced.flat()).not.toContain(topics.releases());
  });
});

describe('signing in again', () => {
  it('takes the site’s setup back from the cache', async () => {
    const { data, site, stores, jira } = setup();
    jira.answers.fields = [{ id: 'customfield_1', name: 'Story Points' }];
    await site.loadFields(jira.client);
    await data.sync.refreshAll();
    await settle();
    stores.set('jira.connection', { status: 'start' } as never);
    stores.set('jira.connection', { status: 'connected' } as never);
    await data.sync.signedIn();
    await settle();
    expect(stores.get('jira.projects')).toEqual(['A', 'B']);
    expect(site.fieldsKnown()).toBe(true);
    expect(jira.getFields).toHaveBeenCalledTimes(1);
  });
});

describe('what would be lost', () => {
  it('a project that appears during a read', async () => {
    const { data, stores, versions, jira } = setup();
    jira.answers.projects = [{ key: 'A', name: 'A' }];
    stores.set('jira.projects', ['A']);
    await settle();
    await data.sync.refresh(topics.releases());
    let done = () => undefined as void;
    versions.mockImplementationOnce(
      () => new Promise((resolve) => (done = () => resolve([]))),
    );
    const running = data.sync.refresh(topics.releases(), { force: true });
    await settle();
    stores.set('jira.projects', ['A', 'B']);
    done();
    await running;
    await settle();
    expect(versions.mock.calls.map(([p]) => p.projectIdOrKey)).toContain('B');
  });

  it('a Refresh during the rate-limit pause', async () => {
    const { data, jira } = setup();
    let until: number | null = null;
    Object.assign(jira.client, { pause: { until: () => until } });
    const work = vi.fn(async () => undefined);
    data.sync.register(TOPIC, work);
    await data.sync.refresh(TOPIC);
    until = T + MINUTE;
    await data.sync.refresh(TOPIC, { force: true });
    until = null;
    await data.sync.refreshAll();
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('the Releases page’s lists, read before the versions', async () => {
    const { data, settings, jira } = setup();
    const page = topics.list('releases');
    await data.sync.read(page);
    settings.set('jira.versions', {
      A: [{ versionId: '1', name: 'BE - 3.8.3' }],
    });
    data.sync.changed([topics.releases()]);
    jira.searchIssues.mockClear();
    await data.sync.read(page);
    expect(jira.searchIssues).toHaveBeenCalled();
  });

  it('a fresh issue pruned by a list', async () => {
    const { data, stores, jira } = setup();
    // (A key of two letters: Jira has no shorter project.)
    jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
    stores.set('jira.projects', ['NW']);
    await data.sync.read(topics.issue('NW-1'));
    data.issues.replaceList('assigned', [row('NW-2')]);
    expect(data.issues.has('NW-1')).toBe(true);
    expect(data.issueDetails.details('NW-1')).toBeTruthy();
    vi.setSystemTime(T + 6 * MINUTE);
    data.issues.replaceList('assigned', [row('NW-2')]);
    expect(data.issues.has('NW-1'), 'once stale').toBe(false);
  });

  it('Activity’s first weeks, when one failed', async () => {
    const { data, db, settings, stores, jira } = setup();
    settings.set('jira.account', { id: 'me', name: 'Me' } as never);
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
    data.sync.registerFamily('worklogs:', () => async () => {
      throw refused(500, 'Down');
    });
    await data.sync.read(topics.activity());
    expect(Number(data.syncState.cursor(topics.activity()))).toBe(0);
  });

  it('a pause, over a restart', () => {
    const first = createRequestPause({ now: () => T });
    first.restore({ until: T + 10 * MINUTE, repeats: 2, at: T });
    expect(first.until()).toBe(T + 10 * MINUTE);
  });
});

describe('asked again inside the window', () => {
  it('a failed list that was evicted', async () => {
    const { data, stores, jira } = setup();
    stores.set('jira.projects', ['A']);
    const list = topics.list(releaseList('#4.2'));
    data.issues.replaceList(releaseList('#4.2'), [row('A-1')]);
    data.syncState.markError(list, 'Down', T);
    data.keepReleaseLists([]);
    expect(data.syncState.get(list).failedAt).toBe(T);
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('a search whose rows a list evicted', async () => {
    const { data, reads, jira } = setup();
    jira.answers.search = () => [issueDto('A-9')];
    await reads.jqlSearch('project = A');
    await settle();
    // (Not what reading the site's setup set off.)
    jira.searchIssues.mockClear();
    data.issues.replaceList('jql', []);
    expect((await reads.jqlSearch('project = A'))[0].key).toBe('A-9');
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('a key its own topic just failed', async () => {
    const { data, reads, jira } = setup();
    data.syncState.markError(topics.issue('A-9'), 'No such issue', T);
    await reads.refreshIssue('A-9', { ifStale: true }).catch(() => null);
    expect(jira.bulkFetchIssues).not.toHaveBeenCalled();
  });

  it('a passing failure is never “not found”', async () => {
    const { reads, jira } = setup();
    jira.answers.bulk = () => [];
    jira.getIssue.mockRejectedValue(refused(500, 'Down'));
    await expect(
      reads.refreshIssue('A-9', { ifStale: true }),
    ).rejects.toBeTruthy();
  });

  it('a key that moved', async () => {
    const { reads, jira } = setup();
    jira.answers.bulk = () => [];
    jira.getIssue.mockResolvedValue(issueDto('B-9'));
    for (let i = 0; i < 4; i++)
      expect(await reads.refreshIssue('A-9', { ifStale: true })).toBe(false);
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(1);
  });

  it('links that met the rate limit don’t hold', async () => {
    const { data, settings, jira } = setup();
    settings.set('jira.auth', 'token');
    data.issues.replaceList('assigned', [row('A-1')]);
    data.issueDetails.replaceExtras('A-1', { development: {} } as never, T);
    jira.getIssue.mockRejectedValue(limited());
    await data.storeExtras('A-1');
    await data.storeExtras('A-1');
    expect(jira.getIssue).toHaveBeenCalledTimes(2);
  });

  it('two who want one issue’s links share the read', async () => {
    const { data, jira } = setup();
    data.issues.replaceList('assigned', [row('A-1')]);
    await Promise.all([data.storeExtras('A-1'), data.storeExtras('A-1')]);
    expect(jira.getIssue).toHaveBeenCalledTimes(1);
  });

  it('a project’s list, on an expired sign-in', async () => {
    const { data, stores, keys } = setup();
    stores.set('jira.projects', ['A']);
    data.issues.replaceList(projectList('A'), [row('A-1')]);
    stores.set('jira.connection', { status: 'start' } as never);
    expect(keys(projectList('A'))).toEqual(['A-1']);
  });

  it('the cache, grown while the app stays open', () => {
    const { data } = setup();
    data.cache.mark('text:8:refund', [row('A-1')]);
    vi.setSystemTime(T + 3 * 60 * MINUTE);
    data.cache.mark('other');
    expect(data.cache.asked('text:8:refund')).toBe(false);
  });
});

describe('from end to end', () => {
  it('an hour of Jira out of reach, every window reading', async () => {
    const { data, stores, versions } = setup();
    stores.set('jira.projects', ['A', 'B']);
    await settle();
    versions.mockImplementation(async ({ projectIdOrKey }) => {
      if (projectIdOrKey === 'B') throw unreachable();
      return [];
    });
    await data.sync.refresh(topics.releases(), { force: true });
    versions.mockClear();
    for (let second = 5; second <= 60 * 60; second += 5) {
      vi.setSystemTime(T + second * 1000);
      await data.sync.read(topics.releases());
    }
    // B once each five minutes, and A once its hour is up.
    expect(versions.mock.calls.length).toBeLessThanOrEqual(13);
  });

  it('Disconnect during a read writes nothing back', async () => {
    const { data, site, jira, settings, net } = setup();
    const reading = site.loadFields(jira.client);
    net.connected = false;
    data.cache.signedOut();
    await reading;
    expect(settings.get('jira.fields')).toBeUndefined();
    expect(data.cache.asked('fields')).toBe(false);
  });
});
