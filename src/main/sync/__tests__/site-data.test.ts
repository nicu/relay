// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { toIssueRow } from '../../jira/issues';
import { issueDto, issueHarness, refused } from './issue-data-harness';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

const POINTS = { id: 'customfield_1', name: 'Story Points', custom: true };
const SPRINT = { id: 'customfield_2', name: 'Sprint', custom: true };

describe('the site’s fields', () => {
  it('are found by name once read, and shown to the menus', async () => {
    const { site, jira, stores } = issueHarness();
    jira.answers.fields = [POINTS, SPRINT];
    expect(site.storyPointFields()).toEqual([]);

    await site.loadFields(jira.client);
    expect(site.storyPointFields()).toEqual([POINTS.id]);
    expect(site.sprintField()).toBe(SPRINT.id);
    expect(site.fieldName(POINTS.id)).toBe('Points');
    expect(site.extraIssueFields()).toEqual(
      expect.arrayContaining([POINTS.id, SPRINT.id]),
    );
    expect(stores.get('jira.siteFields').points).toBe(true);
  });

  it('keep the field chosen in Settings over the site’s', () => {
    const { site, stores } = issueHarness();
    stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      testField: 'customfield_9',
    });
    expect(site.testStepsField()).toBe('customfield_9');
  });

  it('are taken up from the cache when an expired sign-in is renewed', async () => {
    const { site, jira, stores } = issueHarness();
    jira.answers.fields = [POINTS];
    await site.loadFields(jira.client);
    stores.set('jira.connection', { status: 'start' } as never);

    await site.loadFields(jira.client);
    expect(site.fieldsKnown()).toBe(true);
    expect(stores.get('jira.siteFields').points).toBe(true);
    expect(jira.getFields).toHaveBeenCalledTimes(1);
  });

  it('are forgotten on disconnect, and read again', async () => {
    const { site, jira, stores, settings, data } = issueHarness();
    jira.answers.fields = [POINTS];
    await site.loadFields(jira.client);
    // As Disconnect does (features/jira-connection.ts).
    settings.delete('jira.fields');
    data.cache.clear();
    stores.set('jira.connection', { status: 'start' } as never);
    expect(site.fieldsKnown()).toBe(false);
    expect(stores.get('jira.siteFields').points).toBe(false);

    await site.loadFields(jira.client);
    expect(jira.getFields).toHaveBeenCalledTimes(2);
  });

  it('use the field an issue’s payload has, else the site’s first', async () => {
    const { site, data, jira } = issueHarness();
    jira.answers.fields = [
      POINTS,
      { id: 'customfield_3', name: 'Story point estimate', custom: true },
    ];
    await site.loadFields(jira.client);
    data.issues.upsertRows([toIssueRow(issueDto('NW-1', { [POINTS.id]: 5 }))!]);
    expect(site.pointsField('NW-1')).toBe(POINTS.id);
    expect(site.pointsField('NW-2')).toBe('customfield_3');
  });
});

describe('the project list', () => {
  it('is read when old or forced, and not while it’s a week fresh', async () => {
    const { site, jira, stores, settings } = issueHarness();
    jira.answers.projects = [{ key: 'NW', name: 'Network' }];
    await site.loadProjects(jira.client);
    expect(stores.get('jira.projects')).toEqual(['NW']);

    await site.loadProjects(jira.client);
    expect(jira.searchProjects).toHaveBeenCalledTimes(1);

    await site.loadProjects(jira.client, { force: true });
    expect(jira.searchProjects).toHaveBeenCalledTimes(2);

    settings.set('jira.projects', {
      keys: ['NW'],
      projects: jira.answers.projects,
      readAt: 0,
    });
    await site.loadProjects(jira.client);
    expect(jira.searchProjects).toHaveBeenCalledTimes(3);
  });

  it('keeps the stored list when a read fails', async () => {
    const { site, jira, stores } = issueHarness();
    jira.answers.projects = [{ key: 'NW', name: 'Network' }];
    await site.loadProjects(jira.client);
    jira.searchProjects.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await site.loadProjects(jira.client, { force: true });
    expect(stores.get('jira.projects')).toEqual(['NW']);
  });

  it('decides which key-shaped words reach Jira', () => {
    const { site, stores, data } = issueHarness();
    expect(site.knownKey('UVX-1')).toBe(true);
    stores.set('jira.projects', ['NW']);
    expect(site.knownKey('NW-1')).toBe(true);
    expect(site.knownKey('UVX-1')).toBe(false);
    data.issues.upsertRows([toIssueRow(issueDto('UVX-1'))!]);
    expect(site.knownKey('UVX-1')).toBe(true);
  });
});

describe('the menus’ choices', () => {
  it('answers priorities from what’s kept, with no request', async () => {
    const { site, jira, settings } = issueHarness();
    settings.set('jira.priorities', [{ id: '9', name: 'Kept' }]);
    expect(await site.priorityChoices()).toEqual([{ id: '9', name: 'Kept' }]);
    expect(jira.searchPriorities).not.toHaveBeenCalled();
  });

  it('reads priorities when none are kept, and keeps them', async () => {
    const { site, settings } = issueHarness();
    expect(await site.priorityChoices()).toEqual([{ id: '1', name: 'High' }]);
    expect(settings.get('jira.priorities')).toEqual([
      { id: '1', name: 'High' },
    ]);
  });

  it('asks nothing offline', async () => {
    const { site, jira, net } = issueHarness();
    net.online = false;
    expect(await site.priorityChoices()).toEqual([]);
    expect(jira.searchPriorities).not.toHaveBeenCalled();
  });

  it('keeps what’s kept when the read fails', async () => {
    const { site, jira } = issueHarness();
    jira.searchPriorities.mockRejectedValue(new Error('down'));
    jira.client.sendRequest = (async () => {
      throw new Error('down');
    }) as never;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await site.priorityChoices()).toEqual([]);
  });

  it('offers no project when there are none', async () => {
    const { site } = issueHarness();
    expect(await site.createOptions()).toEqual({
      projects: [],
      projectKey: null,
      types: [],
      epics: [],
      versions: [],
      defaultAssignee: null,
    });
  });

  it('offers a project asked for, stored or not', async () => {
    const { site, net } = issueHarness();
    net.online = false;
    const options = await site.createOptions('NW');
    expect(options.projects).toEqual(['NW']);
    expect(options.projectKey).toBe('NW');
  });

  it('has no sprints or versions for an issue it doesn’t hold', async () => {
    const { site } = issueHarness();
    expect(await site.sprintChoices('NW-1')).toEqual({ sprints: [] });
    expect(await site.versionChoices('NW-1')).toEqual({ versions: [] });
  });

  it('lists kept versions first, then those on stored issues', () => {
    const { site, data, settings } = issueHarness();
    settings.set('jira.versions', {
      NW: [{ versionId: '1', name: 'Kept' }],
    });
    data.issues.upsertRows([
      toIssueRow(
        issueDto('NW-1', {
          fixVersions: [
            { id: '1', name: 'Kept' },
            { id: '2', name: 'Stored' },
          ],
        }),
      )!,
    ]);
    expect(site.versions('NW')).toEqual([
      { versionId: '1', name: 'Kept' },
      { versionId: '2', name: 'Stored' },
    ]);
  });
});

describe('a refused read', () => {
  it('is a failed sync, in Jira’s own words', async () => {
    const { data, jira } = issueHarness();
    jira.answers.search = () => {
      throw refused(403, 'You may not.');
    };
    await data.sync.refresh('list:assigned');
    expect(data.sync.status()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ state: 'error', error: 'You may not.' }),
      ]),
    );
  });
});
