// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { epicList, projectList } from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { settle } from '../../../test/settle';
import { createStatusRepository } from '../../db/statuses';
import { toIssueRow } from '../../jira/issues';
import { registerStatusTopic } from '../topics/statuses';
import { fakeErrors } from '../../../test/errors';
import {
  fakeJira,
  issueDto,
  issueHarness,
  refused,
} from './issue-data-harness';

// What's in the cache is not asked of Jira again: each way it used to be.
const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const TOPIC = 'test:cache' as Topic;

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T }));
afterEach(() => void vi.useRealTimers());

/** Lets what a change set off run. */

describe('a failed read', () => {
  it('waits out the interval, however often it’s read', async () => {
    const { data } = issueHarness();
    const fails = vi.fn(async () => {
      throw new Error('Refused');
    });
    data.sync.register(TOPIC, fails);
    for (let i = 0; i < 10; i++) await data.sync.read(TOPIC);
    expect(fails).toHaveBeenCalledTimes(1);
    await data.sync.refresh(TOPIC, { force: true });
    expect(fails).toHaveBeenCalledTimes(2);
    vi.setSystemTime(T + 6 * MINUTE);
    await data.sync.read(TOPIC);
    expect(fails).toHaveBeenCalledTimes(3);
  });
});

describe('the projects’ statuses', () => {
  function setup(db = testDatabase()) {
    const jira = fakeJira();
    const refusedKeys = new Set<string>();
    const read = vi.fn(
      async ({ projectIdOrKey }: { projectIdOrKey: string }) => {
        if (refusedKeys.has(projectIdOrKey)) throw refused(404, 'No project');
        return [{ statuses: [{ id: '1', name: 'To Do' }] }];
      },
    );
    Object.assign(jira.client.projects, { getAllStatuses: read });
    const { data } = issueHarness({ db, jira });
    const statuses = createStatusRepository(db);
    registerStatusTopic({
      client: () => jira.client,
      db,
      sync: data.sync,
      cache: data.cache,
      issues: data.issues,
      statuses,
      errors: fakeErrors(),
    } as never);
    const hold = (...keys: string[]) =>
      data.issues.replaceList(
        'involved',
        keys.map((key) => toIssueRow(issueDto(key))!),
      );
    // A list written (a sync), outside what rules look at: the statuses
    // look again at what they do.
    let changes = 0;
    const change = async () => {
      data.issues.replaceList('triage', [
        toIssueRow(issueDto(`Z-${++changes}`))!,
      ]);
      await settle();
    };
    return { db, data, read, hold, change, statuses, refusedKeys };
  }

  it('aren’t read again as lists change', async () => {
    const { read, hold, change } = setup();
    hold('A-1', 'B-1', 'C-1');
    await change();
    expect(read).toHaveBeenCalledTimes(3);
    for (const minute of [1, 10, 70, 300]) {
      vi.setSystemTime(T + minute * MINUTE);
      await change();
    }
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('are read for a project that just appeared', async () => {
    const { read, hold, change } = setup();
    hold('A-1');
    await change();
    hold('A-1', 'B-1');
    await change();
    expect(read.mock.calls.map(([p]) => p.projectIdOrKey)).toEqual(['A', 'B']);
  });

  it('don’t retry a refused project on every change, nor lose the others', async () => {
    const { read, hold, change, statuses, refusedKeys } = setup();
    refusedKeys.add('A');
    hold('A-1', 'B-1');
    for (let i = 0; i < 5; i++) await change();
    expect(read).toHaveBeenCalledTimes(2);
    expect(statuses.ofProject('B')).toHaveLength(1);
  });

  it('survive a restart', async () => {
    const first = setup();
    first.hold('A-1', 'B-1');
    await first.change();
    const again = setup(first.db);
    await again.change();
    await again.data.sync.refresh(topics.statuses());
    expect(again.read).not.toHaveBeenCalled();
  });

  it('are read again by a Refresh, and once a day old', async () => {
    const { data, read, hold, change } = setup();
    hold('A-1');
    await change();
    await data.sync.refresh(topics.statuses(), { force: true });
    expect(read).toHaveBeenCalledTimes(2);
    vi.setSystemTime(T + DAY + MINUTE);
    await data.sync.refresh(topics.statuses());
    expect(read).toHaveBeenCalledTimes(3);
  });
});

describe('the site’s setup', () => {
  it('survives a restart, for a day', async () => {
    const first = issueHarness();
    first.jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
    await first.site.loadFields(first.jira.client);
    const again = issueHarness({ db: first.db });
    await again.site.loadFields(again.jira.client);
    expect(again.jira.getFields).not.toHaveBeenCalled();
    expect(again.jira.searchPriorities).not.toHaveBeenCalled();

    vi.setSystemTime(T + DAY + MINUTE);
    await again.site.loadFields(again.jira.client);
    expect(again.jira.getFields).toHaveBeenCalledTimes(1);
  });

  it('reads nothing again when the projects are the same', async () => {
    const { site, stores, jira } = issueHarness();
    jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
    await site.loadProjects(jira.client, { force: true });
    const set = vi.spyOn(stores, 'set');
    await site.loadProjects(jira.client, { force: true });
    expect(set.mock.calls.map(([id]) => id)).not.toContain('jira.projects');
  });
});

describe('leaving a page', () => {
  it('keeps an epic’s issues while they’re fresh', async () => {
    const { data, jira, keys, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    jira.answers.search = () => [issueDto('NW-2', { parent: { key: 'NW-1' } })];
    const epic = topics.list(epicList('NW-1'));
    await data.sync.refresh(epic);
    jira.searchIssues.mockClear();

    data.keepEpicLists([]);
    expect(keys(epicList('NW-1'))).toEqual(['NW-2']);
    await data.sync.read(epic);
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('keeps a project’s issues while they’re fresh', async () => {
    const { data, jira, keys, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    jira.answers.search = () => [issueDto('NW-2')];
    await data.sync.refresh(topics.list(projectList('NW')));
    // The site no longer lists it and no page shows it.
    stores.set('jira.projects', []);
    expect(keys(projectList('NW'))).toEqual(['NW-2']);
  });

  it('leaves an issue out of the background sync: it reads again when shown', async () => {
    const { data, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    const topic = topics.issue('NW-1');
    await data.sync.read(topic);
    vi.setSystemTime(T + 6 * MINUTE);
    vi.spyOn(data.sync, 'topics').mockReturnValue([]);
    const refresh = vi.spyOn(data.sync, 'refresh');
    await data.sync.refreshAll();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('opening a menu again', () => {
  function setup() {
    const jira = fakeJira();
    const versions = vi.fn(async () => []);
    const types = vi.fn(async () => ({ issueTypes: [] }));
    const users = vi.fn(async () => [{ accountId: 'ana', displayName: 'Ana' }]);
    Object.assign(jira.client, {
      projectVersions: { getProjectVersions: versions },
      userSearch: { findUsers: users },
    });
    const harness = issueHarness({ jira });
    harness.data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    return { ...harness, versions, types, users };
  }

  it('doesn’t read a project’s versions again within the hour', async () => {
    const { site, versions } = setup();
    for (let i = 0; i < 5; i++) await site.versionChoices('NW-1');
    await settle();
    expect(versions).toHaveBeenCalledTimes(1);
    vi.setSystemTime(T + 61 * MINUTE);
    await site.versionChoices('NW-1');
    await settle();
    expect(versions).toHaveBeenCalledTimes(2);
  });

  it('doesn’t search Jira for the same person again', async () => {
    const { reads, users } = setup();
    for (let i = 0; i < 5; i++) await reads.searchPeople('an');
    expect(users).toHaveBeenCalledTimes(1);
  });
});

describe('a manual refresh', () => {
  it('reads an issue’s details, however fresh', async () => {
    const { data, jira, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    await data.sync.read(topics.issue('NW-1'));
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(1);
    await data.sync.refresh(topics.issue('NW-1'), { force: true });
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(2);
  });

  it('reads a project’s done issues, within their six hours', async () => {
    const { data, jira, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    const project = topics.list(projectList('NW'));
    await data.sync.refresh(project);
    expect(jira.searchIssues).toHaveBeenCalledTimes(2);
    await data.sync.refresh(project, { force: true });
    expect(jira.searchIssues).toHaveBeenCalledTimes(4);
  });

  it('reads each of the Releases page’s lists', async () => {
    const { data, settings } = issueHarness();
    settings.set('jira.versions', {
      NW: [{ versionId: '1', name: 'BE - 3.8.3' }],
    });
    const refresh = vi.spyOn(data.sync, 'refresh');
    await data.sync.refresh(topics.list('releases'), { force: true });
    expect(refresh).toHaveBeenCalledWith(topics.list('release:BE - 3.8.3'), {
      force: true,
    });
  });

  it('reads the projects again with the site’s fields', async () => {
    const { data, jira } = issueHarness();
    jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
    await data.sync.refresh(topics.settings());
    await data.sync.refresh(topics.settings(), { force: true });
    expect(jira.searchProjects).toHaveBeenCalledTimes(2);
  });

  it('of everything makes the menus and searches ask again', async () => {
    const jira = fakeJira();
    const versions = vi.fn(async () => []);
    const users = vi.fn(async () => []);
    Object.assign(jira.client, {
      projectVersions: { getProjectVersions: versions },
      userSearch: { findUsers: users },
    });
    const { data, site, reads } = issueHarness({ jira });
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    await site.versionChoices('NW-1');
    await reads.searchPeople('an');
    vi.setSystemTime(T + MINUTE);
    await data.sync.refreshAll({ force: true });
    // (The lists' syncs pruned the one issue these read.)
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    vi.setSystemTime(T + 2 * MINUTE);
    await site.versionChoices('NW-1');
    await reads.searchPeople('an');
    await settle();
    expect(versions).toHaveBeenCalledTimes(2);
    expect(users).toHaveBeenCalledTimes(2);
  });
});

describe('a search typed again', () => {
  it('answers from the cache inside the window', async () => {
    const { reads, jira } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1')];
    const first = await reads.textSearch('refund');
    expect(await reads.textSearch('refund')).toEqual(first);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
    vi.setSystemTime(T + 6 * MINUTE);
    await reads.textSearch('refund');
    expect(jira.searchIssues).toHaveBeenCalledTimes(2);
  });
});

describe('the other searches, asked again', () => {
  it.each([
    ['JQL', 'jqlSearch', 'project = NW'],
    ['Search Jira', 'searchJira', 'refund'],
    ['a key lookup', 'lookup', 'NW-1'],
  ] as const)('%s answers from the cache', async (_name, read, asked) => {
    const { reads, data, jira } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1')];
    const first = await reads[read](asked);
    expect(await reads[read](asked)).toEqual(first);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);

    // Refresh Everything since: asked again.
    vi.setSystemTime(T + MINUTE);
    await data.sync.refreshAll({ force: true });
    jira.searchIssues.mockClear();
    await reads[read](asked);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
  });
});
