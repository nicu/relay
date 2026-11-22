// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectList } from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { toIssueRow } from '../../jira/issues';
import {
  fakeJira,
  issueDto,
  issueHarness,
  refused,
} from './issue-data-harness';

// No exceptions (docs/data-layer.md › The cache rule): an answer, none or a
// failure alike, is kept for its window, restarts included.
const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;
const TOPIC = 'test:kept' as Topic;

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T }));
afterEach(() => void vi.useRealTimers());

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const fail = () => {
  throw refused(500, 'Jira fell over');
};

function setup(db = testDatabase()) {
  const jira = fakeJira();
  const versions = vi.fn(async (): Promise<unknown> => []);
  const types = vi.fn(async (): Promise<unknown> => ({ issueTypes: [] }));
  const users = vi.fn(async (): Promise<unknown> => []);
  Object.assign(jira.client, {
    projectVersions: { getProjectVersions: versions },
    userSearch: { findUsers: users },
  });
  const harness = issueHarness({ db, jira });
  harness.data.issues.replaceList('assigned', [toIssueRow(issueDto('NW-1'))!]);
  return { ...harness, versions, types, users };
}

describe('the engine', () => {
  it('holds a failure across a restart', async () => {
    const first = setup();
    first.data.sync.register(TOPIC, async () => fail());
    await first.data.sync.refresh(TOPIC);
    const again = setup(first.db);
    const work = vi.fn(async () => undefined);
    again.data.sync.register(TOPIC, work);
    await again.data.sync.refresh(TOPIC);
    expect(work).not.toHaveBeenCalled();
  });

  it('runs a manual refresh after the read under way', async () => {
    const { data } = setup();
    const seen: boolean[] = [];
    data.sync.register(TOPIC, async (_stale, forced) => {
      seen.push(forced);
      await settle();
    });
    await Promise.all([
      data.sync.refresh(TOPIC),
      data.sync.refresh(TOPIC, { force: true }),
    ]);
    expect(seen).toEqual([false, true]);
  });

  it('counts nothing read signed out as fresh', async () => {
    const { data, net } = setup();
    net.connected = false;
    await data.sync.refresh(topics.list('assigned'));
    expect(data.syncState.get(topics.list('assigned')).lastSyncedAt).toBeNull();
  });

  it('holds nothing read in a future the clock went back from', async () => {
    const { data } = setup();
    const work = vi.fn(async () => undefined);
    data.sync.register(TOPIC, work);
    await data.sync.refresh(TOPIC);
    vi.setSystemTime(T - 60 * MINUTE);
    await data.sync.refresh(TOPIC);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('keeps menus cached when one topic is refreshed by hand', async () => {
    const { data, site, versions } = setup();
    await site.versionChoices('NW-1');
    vi.setSystemTime(T + MINUTE);
    await data.sync.refresh(topics.settings(), { force: true });
    await site.versionChoices('NW-1');
    await settle();
    expect(versions).toHaveBeenCalledTimes(1);
  });
});

describe('the site’s setup', () => {
  it('holds a failed read of the fields, restarts included', async () => {
    const first = setup();
    first.jira.getFields.mockImplementation(async () => fail());
    for (let i = 0; i < 3; i++) await first.site.loadFields(first.jira.client);
    expect(first.jira.getFields).toHaveBeenCalledTimes(1);
    const again = setup(first.db);
    await again.site.loadFields(again.jira.client);
    expect(again.jira.getFields).not.toHaveBeenCalled();
  });

  it('holds no priorities', async () => {
    const { site, jira } = setup();
    for (let i = 0; i < 3; i++) await site.priorityChoices();
    expect(jira.searchPriorities).toHaveBeenCalledTimes(1);
  });

  it('holds failed priorities', async () => {
    const { site, jira } = setup();
    jira.searchPriorities.mockImplementation(async () => fail());
    for (let i = 0; i < 3; i++) await site.priorityChoices();
    expect(jira.searchPriorities).toHaveBeenCalledTimes(1);
  });

  it('holds a failed read of the projects', async () => {
    const { site, jira } = setup();
    jira.searchProjects.mockImplementation(async () => fail());
    for (let i = 0; i < 3; i++) await site.loadProjects(jira.client);
    expect(jira.searchProjects).toHaveBeenCalledTimes(1);
  });

  it('holds failed versions', async () => {
    const { site, versions } = setup();
    versions.mockImplementation(async () => fail());
    for (let i = 0; i < 3; i++) await site.versionChoices('NW-1');
    expect(versions).toHaveBeenCalledTimes(1);
  });

  it('asks once for menus opened together', async () => {
    const { site, versions } = setup();
    await Promise.all([
      site.versionChoices('NW-1'),
      site.versionChoices('NW-1'),
      site.versionChoices('NW-1'),
    ]);
    expect(versions).toHaveBeenCalledTimes(1);
  });

  it('never holds offline or a rate limit as a failure', async () => {
    const { site, versions } = setup();
    versions.mockImplementation(async () => {
      throw refused(429, 'Slow down');
    });
    await site.versionChoices('NW-1');
    await site.versionChoices('NW-1');
    expect(versions).toHaveBeenCalledTimes(2);
  });

  it('reads only a new project’s versions', async () => {
    const { data, stores, versions } = setup();
    stores.set('jira.projects', ['NW']);
    await settle();
    await data.sync.refresh(topics.releases());
    expect(versions).toHaveBeenCalledTimes(1);
    stores.set('jira.projects', ['NW', 'PAY']);
    await settle();
    expect(versions).toHaveBeenCalledTimes(2);
  });

  it('reads no list again for the same or fewer projects', async () => {
    const { data, stores, jira } = setup();
    jira.answers.projects = [
      { key: 'NW', name: 'Northwind' },
      { key: 'PAY', name: 'Payments' },
    ];
    stores.set('jira.projects', ['NW', 'PAY']);
    await settle();
    await data.sync.refresh(topics.list('triage'));
    jira.searchIssues.mockClear();
    stores.set('jira.projects', ['NW']);
    await settle();
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('keeps a project’s done issues across a restart', async () => {
    const first = setup();
    first.jira.answers.search = () => [issueDto('NW-1')];
    const topic = topics.list(projectList('NW'));
    await first.data.sync.refresh(topic);
    expect(first.jira.searchIssues).toHaveBeenCalledTimes(2);
    vi.setSystemTime(T + 10 * MINUTE);
    const again = setup(first.db);
    again.jira.answers.search = () => [issueDto('NW-1')];
    await again.data.sync.refresh(topic);
    expect(again.jira.searchIssues).toHaveBeenCalledTimes(1);
  });
});

describe('searches', () => {
  const SEARCHES = [
    ['typed', 'textSearch', 'refund'],
    ['JQL', 'jqlSearch', 'project = NW'],
    ['Search Jira', 'searchJira', 'refund'],
    ['by key', 'lookup', 'NW-9'],
  ] as const;

  it.each(SEARCHES)('%s survives a restart', async (_name, read, asked) => {
    const first = setup();
    first.jira.answers.search = () => [issueDto('NW-9')];
    const found = await first.reads[read](asked);
    const again = setup(first.db);
    expect(await again.reads[read](asked)).toEqual(found);
    expect(again.jira.searchIssues).not.toHaveBeenCalled();
  });

  it.each(SEARCHES)('%s holds a failure', async (_name, read, asked) => {
    const { reads, jira } = setup();
    jira.answers.search = fail;
    for (let i = 0; i < 3; i++) await reads[read](asked).catch(() => null);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
  });

  it('holds a key Jira doesn’t have', async () => {
    const { reads, jira } = setup();
    for (let i = 0; i < 3; i++) await reads.lookup('NW-404');
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
  });

  it('holds text Jira refuses', async () => {
    const { reads, jira } = setup();
    jira.answers.search = () => {
      throw refused(400, 'Reserved word');
    };
    for (let i = 0; i < 3; i++)
      expect(await reads.textSearch('AND')).toEqual([]);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
  });

  it('holds a failed search for people', async () => {
    const { reads, users } = setup();
    users.mockImplementation(async () => fail());
    for (let i = 0; i < 3; i++) await reads.searchPeople('zo');
    expect(users).toHaveBeenCalledTimes(1);
  });
});

describe('an issue’s details', () => {
  it('stored in bulk are fresh when it’s opened', async () => {
    const { data, stores, jira } = setup();
    stores.set('jira.projects', ['NW']);
    await data.storeDetails(
      ['NW-1'],
      () => undefined,
      () => false,
    );
    await data.storeExtras('NW-1');
    jira.bulkFetchIssues.mockClear();
    vi.setSystemTime(T + 4 * MINUTE);
    await data.sync.read(topics.issue('NW-1'));
    expect(jira.bulkFetchIssues).not.toHaveBeenCalled();
    // And no fresher than when they were read.
    expect(data.syncState.get(topics.issue('NW-1')).lastSyncedAt).toBe(T);
  });

  it('holds links read without a development panel', async () => {
    const { data, settings, jira } = setup();
    settings.set('jira.auth', 'oauth');
    await data.storeExtras('NW-1');
    await data.storeExtras('NW-1');
    expect(jira.getIssue).toHaveBeenCalledTimes(1);
  });
});
