// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  epicList,
  projectDoneList,
  projectList,
  releaseList,
} from '../../../shared/data/queries';
import { topics } from '../../../shared/data/topics';
import { toIssueRow } from '../../jira/issues';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { PROJECT_DONE_FRESH_FOR } from '../topics/project-lists';
import {
  fakeStores,
  issueDto,
  issueHarness,
  refused,
} from './issue-data-harness';

// Any import of Electron on the way to the data fails the whole file.
const SYNC_EVERY = DEFAULT_PREFERENCES.syncEveryMinutes * 60_000;

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

const assigned = topics.list('assigned');

describe('list topics', () => {
  it('replaces a list on each sync, and prunes what left it', async () => {
    const { data, jira, keys } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1'), issueDto('NW-2')];
    await data.sync.refresh(assigned);
    expect(keys('assigned')).toEqual(['NW-1', 'NW-2']);

    jira.answers.search = () => [issueDto('NW-2')];
    await data.sync.refresh(assigned, { force: true });
    expect(keys('assigned')).toEqual(['NW-2']);
    expect(data.issues.row('NW-2')).not.toBeNull();
  });

  it('adds My work to the involved set and says so', async () => {
    const { data, jira, keys, announced } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1')];
    await data.sync.refresh(assigned);
    expect(keys('involved')).toEqual(['NW-1']);
    expect(announced.flat()).toContain('issue_lists');
  });

  it('asks Jira nothing while a topic is fresh, unless forced', async () => {
    const { data, jira } = issueHarness();
    await data.sync.refresh(assigned);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);

    await data.sync.refresh(assigned);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);

    await data.sync.refresh(assigned, { force: true });
    expect(jira.searchIssues).toHaveBeenCalledTimes(2);
  });

  it('reads a topic again once it has gone stale', async () => {
    const now = vi.spyOn(Date, 'now');
    const { data, jira } = issueHarness();
    now.mockReturnValue(1_000_000);
    await data.sync.refresh(assigned);
    now.mockReturnValue(1_000_000 + SYNC_EVERY + 1);
    await data.sync.refresh(assigned);
    expect(jira.searchIssues).toHaveBeenCalledTimes(2);
  });

  it('skips the request offline and reports it', async () => {
    const { data, jira, net, statuses } = issueHarness();
    net.online = false;
    await data.sync.refresh(assigned);
    expect(jira.searchIssues).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toMatchObject({
      topic: assigned,
      state: 'offline',
    });
  });

  it('writes nothing when a reset came while it was fetching', async () => {
    const { data, jira, keys } = issueHarness();
    jira.answers.search = () => {
      data.sync.reset();
      return [issueDto('NW-1')];
    };
    await data.sync.refresh(assigned);
    expect(keys('assigned')).toEqual([]);
  });

  it('asks nothing when signed out', async () => {
    const { data, jira, net } = issueHarness();
    net.connected = false;
    await data.sync.refresh(assigned);
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('reads Triage and the sidebar’s epics again when the projects change', async () => {
    const stores = fakeStores({ 'jira.projects': [] });
    const { data, jira, keys } = issueHarness({ stores });
    // The site's project list, when it's read, says the same.
    jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
    jira.answers.search = (jql) =>
      jql.includes('type = Epic') ? [issueDto('NW-9')] : [issueDto('NW-3')];
    stores.set('jira.projects', ['NW']);
    await Promise.all([
      data.sync.settled(topics.list('triage')),
      data.sync.settled(topics.list('epics')),
    ]);
    expect(keys('triage')).toEqual(['NW-3']);
    expect(keys('epics')).toEqual(['NW-9']);
  });
});

describe('the site’s setup', () => {
  it('reads the site’s fields once a run, however many lists sync', async () => {
    const { data, jira } = issueHarness();
    await Promise.all([
      data.sync.refresh(assigned),
      data.sync.refresh(topics.list('triage')),
    ]);
    await data.sync.refresh(assigned, { force: true });
    expect(jira.getFields).toHaveBeenCalledTimes(1);
  });

  it('fails the Settings topic while the fields can’t be read', async () => {
    const { data, jira } = issueHarness();
    jira.getFields.mockRejectedValue(new Error('no'));
    await data.sync.refresh(topics.settings());
    expect(data.sync.failed()).toEqual([topics.settings()]);
  });
});

describe('epic topics', () => {
  const epic = topics.list(epicList('NW-1'));
  /** An issue in epic `parent`, as `parent in (…)` returns it. */
  const child = (key: string, parent = 'NW-1') =>
    issueDto(key, { parent: { key: parent, fields: { summary: parent } } });

  it('replaces the epic’s issues, once its project is known', async () => {
    const { data, jira, keys, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    jira.answers.search = () => [child('NW-2')];
    await data.sync.refresh(epic);
    expect(keys(epicList('NW-1'))).toEqual(['NW-2']);
  });

  it('never asks Jira about a key whose project doesn’t exist', async () => {
    const { data, jira } = issueHarness();
    jira.answers.projects = [{ key: 'NW', name: 'Network' }];
    await data.sync.refresh(topics.list(epicList('UVX-1')));
    await data.sync.refresh(topics.issue('UVX-1'));
    // NW's own reads (Triage, the sidebar's epics) may run; UVX's never.
    expect(JSON.stringify(jira.searchIssues.mock.calls)).not.toContain('UVX');
    expect(jira.bulkFetchIssues).not.toHaveBeenCalled();
  });

  it('drops epics no longer kept, counted stale when opened again', async () => {
    const { data, jira, keys, stores, announced } = issueHarness();
    stores.set('jira.projects', ['NW']);
    jira.answers.search = () => [child('NW-2')];
    await data.sync.refresh(epic);
    expect(data.syncState.get(epic).lastSyncedAt).not.toBeNull();

    // Once stale: while fresh it's kept (cache.test.ts).
    data.syncState.markSynced(epic, Date.now() - SYNC_EVERY - 1);
    const before = announced.length;
    data.keepEpicLists([]);
    expect(keys(epicList('NW-1'))).toEqual([]);
    expect(data.syncState.get(epic).lastSyncedAt).toBeNull();
    // The epic's page reads its list again.
    expect(announced.slice(before).flat()).toContain('issue_lists');
  });

  it('keeps the epics asked for', async () => {
    const { data, jira, keys, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    jira.answers.search = () => [child('NW-2')];
    await data.sync.refresh(epic);
    data.keepEpicLists(['NW-1']);
    expect(keys(epicList('NW-1'))).toEqual(['NW-2']);
  });

  it('asks for epics read together in one search, each its own issues', async () => {
    const { data, jira, keys, stores } = issueHarness();
    stores.set('jira.projects', ['NW']);
    jira.answers.search = () => [child('NW-2'), child('NW-4', 'NW-3')];
    await Promise.all([
      data.sync.refresh(epic),
      data.sync.refresh(topics.list(epicList('NW-3'))),
      data.sync.refresh(topics.list(epicList('NW-5'))),
    ]);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
    expect(jira.searchIssues.mock.calls[0][0].jql).toBe(
      'parent in ("NW-1", "NW-3", "NW-5") ORDER BY created ASC',
    );
    expect(keys(epicList('NW-1'))).toEqual(['NW-2']);
    expect(keys(epicList('NW-3'))).toEqual(['NW-4']);
    expect(keys(epicList('NW-5'))).toEqual([]);
  });
});

describe('project topics', () => {
  const project = topics.list(projectList('NW'));
  const done = (jql: string) => jql.includes('statusCategory = Done');
  const closed = {
    status: { id: '9', name: 'Done', statusCategory: { key: 'done' } },
  };

  it('fetches the project’s done issues with it, older ones too', async () => {
    const { data, jira, keys } = issueHarness();
    jira.answers.search = (jql) =>
      done(jql) ? [issueDto('NW-1', closed)] : [issueDto('NW-2')];
    await data.sync.refresh(project);
    expect(keys(projectList('NW'))).toEqual(['NW-2']);
    expect(keys(projectDoneList('NW'))).toEqual(['NW-1']);
  });

  it('asks for the done issues again only once they’ve stood a while', async () => {
    const now = vi.spyOn(Date, 'now');
    const { data, jira } = issueHarness();
    const doneSearches = () =>
      jira.searchIssues.mock.calls.filter(([{ jql }]) => done(jql)).length;
    now.mockReturnValue(1_000_000);
    await data.sync.refresh(project);
    now.mockReturnValue(1_000_000 + SYNC_EVERY + 1);
    await data.sync.refresh(project);
    expect(jira.searchIssues).toHaveBeenCalledTimes(3);
    expect(doneSearches()).toBe(1);
    now.mockReturnValue(1_000_000 + PROJECT_DONE_FRESH_FOR);
    await data.sync.refresh(project);
    expect(doneSearches()).toBe(2);
    now.mockRestore();
  });

  it('drops the done issues with the project', async () => {
    const { data, jira, keys, stores } = issueHarness();
    jira.answers.search = (jql) =>
      done(jql) ? [issueDto('NW-1', closed)] : [issueDto('NW-2')];
    await data.sync.refresh(project);
    stores.set('jira.projects', ['NW']);
    expect(keys(projectDoneList('NW'))).toEqual(['NW-1']);
    // Once stale: while fresh they're kept (cache.test.ts).
    data.syncState.markSynced(project, Date.now() - SYNC_EVERY - 1);
    stores.set('jira.projects', []);
    expect(keys(projectDoneList('NW'))).toEqual([]);
    expect(keys(projectList('NW'))).toEqual([]);
  });
});

describe('release topics', () => {
  const release = topics.list(releaseList('#4.2'));

  it('asks Jira for the release by every name it knows, across projects', async () => {
    const { data, jira, keys, settings } = issueHarness();
    settings.set('jira.versions', {
      NW: [{ versionId: '1', name: '4.2' }],
      PAY: [
        { versionId: '2', name: 'v4.2.0' },
        { versionId: '3', name: '4.3' },
      ],
    });
    jira.answers.search = () => [issueDto('NW-1'), issueDto('PAY-2')];
    await data.sync.refresh(release);
    expect(jira.searchIssues).toHaveBeenCalledWith(
      expect.objectContaining({
        jql: 'fixVersion in ("4.2", "v4.2.0") ORDER BY updated DESC',
      }),
    );
    expect(keys(releaseList('#4.2'))).toEqual(['NW-1', 'PAY-2']);
  });

  it('asks nothing for a release no version or issue names', async () => {
    const { data, jira } = issueHarness();
    await data.sync.refresh(release);
    expect(JSON.stringify(jira.searchIssues.mock.calls)).not.toContain(
      'fixVersion',
    );
  });
});

describe('issue topics', () => {
  it('shares one bulk fetch between issues due together', async () => {
    const { data, jira } = issueHarness();
    await Promise.all([
      data.sync.refresh(topics.issue('NW-1')),
      data.sync.refresh(topics.issue('NW-2')),
    ]);
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(1);
    expect(data.issueDetails.details('NW-1')).not.toBeNull();
    expect(data.issues.row('NW-2')).not.toBeNull();
  });

  it('reads the details once while they’re fresh', async () => {
    const { data, jira } = issueHarness();
    await data.sync.refresh(topics.issue('NW-1'));
    // Known stale, not a manual refresh: what was just stored still holds.
    await data.sync.refresh(topics.issue('NW-1'), { stale: true });
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(1);
  });

  it('leaves a local key alone', async () => {
    const { data, jira } = issueHarness();
    await data.sync.refresh(topics.issue('NEW-ABCD1234'));
    await data.sync.refresh(topics.issue('D-1'));
    expect(jira.bulkFetchIssues).not.toHaveBeenCalled();
  });

  it('says so when a looked-up issue has gone from Jira', async () => {
    const { data, jira, stores } = issueHarness();
    data.issues.addAt('searched', toIssueRow(issueDto('NW-1'))!, 1);
    jira.bulkFetchIssues.mockRejectedValue(refused(404, 'Gone'));
    await data.sync.refresh(topics.issue('NW-1'));
    expect(stores.get('app.toast')?.message).toContain('NW-1 isn’t in Jira');
    expect(data.sync.failed()).toEqual([topics.issue('NW-1')]);
  });

  it('stores details in bulk, marking what Jira wouldn’t give', async () => {
    const { data, jira } = issueHarness();
    jira.answers.bulk = (keys) =>
      keys.filter((key) => key !== 'NW-2').map((key) => issueDto(key));
    jira.getIssue.mockRejectedValue(refused(404, 'Gone'));
    const progress: number[] = [];
    const stored = await data.storeDetails(
      ['NW-1', 'NW-2'],
      (done) => progress.push(done),
      () => false,
    );
    expect(stored).toBe(1);
    expect(progress).toEqual([2]);
    expect(data.sync.failed()).toEqual([topics.issue('NW-2')]);
  });

  it('stops before the next batch, and writes nothing after sign-out', async () => {
    const { data, jira, net } = issueHarness();
    expect(
      await data.storeDetails(
        ['NW-1'],
        () => undefined,
        () => true,
      ),
    ).toBe(0);
    expect(jira.bulkFetchIssues).not.toHaveBeenCalled();

    jira.answers.bulk = (keys) => {
      net.connected = false;
      return keys.map((key) => issueDto(key));
    };
    expect(
      await data.storeDetails(
        ['NW-1'],
        () => undefined,
        () => false,
      ),
    ).toBe(0);
    expect(data.issueDetails.details('NW-1')).toBeNull();
  });
});

describe('at startup', () => {
  it('forgets failed reads of keys Jira never had', () => {
    const first = issueHarness();
    first.data.sync.recordFailure(topics.issue('D-1'), new Error('no'));
    first.data.sync.recordFailure(topics.issue('NW-1'), new Error('no'));
    const again = issueHarness({ db: first.db });
    expect(again.data.sync.failed()).toEqual([topics.issue('NW-1')]);
  });
});
